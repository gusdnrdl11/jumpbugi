"""Read-only Oracle host audit. Run through SSH stdin with approved sudo.

Never prints environment values, private keys, DSNs, SQL rows or raw errors.
The report contains public configuration and aggregate counts only.
"""
import ast
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
from urllib.parse import urlsplit


def summarize_proxy(value):
    """Report routing structure without URL credentials, path or query values."""
    try:
        parsed = urlsplit(value.rstrip(";"))
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return "proxy_pass [upstream value omitted];"
        try:
            loopback = ipaddress.ip_address(parsed.hostname).is_loopback
        except ValueError:
            loopback = parsed.hostname == "localhost"
        return (f"proxy_pass [scheme={parsed.scheme}, loopback={loopback}, port={parsed.port}, "
                f"userinfo={parsed.username is not None}, uri={bool(parsed.path or parsed.query or parsed.fragment)}];")
    except ValueError:
        return "proxy_pass [upstream value omitted];"


def summarize_guard(source):
    """Summarize known guard structure; never emit arbitrary source literals."""
    result = {"sha256": hashlib.sha256(source.encode()).hexdigest(),
              "bytes": len(source.encode())}
    try:
        tree = ast.parse(source)
    except SyntaxError:
        result["parse_ok"] = False
        return result
    result["parse_ok"] = True

    def integer(node):
        if isinstance(node, ast.Constant) and type(node.value) is int and 0 <= node.value <= 10**15:
            return node.value
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Mult, ast.Pow)):
            left, right = integer(node.left), integer(node.right)
            if left is not None and right is not None and (not isinstance(node.op, ast.Pow) or right <= 12):
                number = left * right if isinstance(node.op, ast.Mult) else left ** right
                return number if number <= 10**15 else None
        return None

    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            if node.targets[0].id in {"WARNING_LIMIT", "BLOCK_LIMIT"}:
                result[node.targets[0].id.lower()] = integer(node.value)
    strings = {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and isinstance(node.value, str)}
    result.update(
        references_expected_interface="enp0s6" in strings,
        requires_interface_environment="DEV_LAB_INTERFACE" in strings,
        references_expected_latch=("/var/lib/dev-lab-guard/blocked" in strings or
                                   {"/var/lib/dev-lab-guard", "blocked"} <= strings),
        references_nginx=bool({"nginx", "nginx.service"} & strings),
        references_jumpbugi=bool({"jumpbugi", "jumpbugi.service"} & strings),
        exception_handlers=sum(isinstance(node, ast.ExceptHandler) for node in ast.walk(tree)),
        raise_statements=sum(isinstance(node, ast.Raise) for node in ast.walk(tree)),
    )
    return result


def run(args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=20)
        return result.returncode, result.stdout
    except (OSError, subprocess.SubprocessError):
        return -1, ""


report = {}
units = ["jumpbugi.service", "nginx.service", "postgresql.service",
         "dev-lab-monitor.service", "dev-lab-monitor.timer", "dev-lab-guard.service",
         "dev-lab-guard.timer", "snap.certbot.renew.timer", "netfilter-persistent.service"]
report["units"] = {}
for unit in units:
    _, value = run(["systemctl", "show", unit, "-p", "ActiveState", "-p", "SubState",
                    "-p", "UnitFileState", "-p", "User", "-p", "FragmentPath",
                    "-p", "DropInPaths", "-p", "Result", "-p", "ExecMainStatus"])
    fields = dict(line.split("=", 1) for line in value.splitlines() if "=" in line)
    _, content = run(["systemctl", "cat", unit])
    fields["safe_directives"] = [line for line in content.splitlines() if re.match(
        r"^(?:OnBootSec|OnUnitActiveSec|OnCalendar|Persistent|Restart|ConditionPathExists|"
        r"StartLimitIntervalSec|StartLimitBurst|Requires|After)=", line)]
    fields["exec_condition_count"] = sum(line.startswith("ExecCondition=") for line in content.splitlines())
    commands = [line.partition("=")[2] for line in content.splitlines()
                if line.startswith(("ExecStart=", "ExecStartPre="))]
    fields["executable_paths"] = [re.split(r"\s", command.lstrip("-+!:@"))[0]
                                  for command in commands if command]
    fields["script_paths"] = [part for command in commands for part in shlex.split(command)
                              if part.startswith("/") and part.endswith(".py")]
    report["units"][unit] = fields

_, report["listen"] = run(["ss", "-lnt"])
_, ssh = run(["/usr/sbin/sshd", "-T"])
report["ssh"] = [line for line in ssh.splitlines() if line.startswith((
    "permitrootlogin ", "passwordauthentication ", "pubkeyauthentication ",
    "kbdinteractiveauthentication ", "authenticationmethods "))]

nginx_rc, nginx = run(["/usr/sbin/nginx", "-T"])
report["nginx_config_valid"] = nginx_rc == 0
report["nginx_config_files"] = [line for line in nginx.splitlines()
                                if line.startswith("# configuration file ")]
safe_nginx = []
for line in nginx.splitlines():
    stripped = line.strip()
    if re.match(r"^return\s", stripped):
        status = re.match(r"^return\s+([1-5][0-9]{2})(?:\s|;)", stripped)
        safe_nginx.append("return " + (status.group(1) if status else "[status omitted]") + " [value omitted];")
    elif re.match(r"^proxy_pass\s", stripped):
        safe_nginx.append(summarize_proxy(stripped.split(None, 1)[1]))
    elif re.match(r"^(?:listen|server_name|location|allow|deny|limit_\w+|"
                r"ssl_certificate|ssl_certificate_key|client_max_body_size|access_log|"
                r"error_log|proxy_(?:connect|read|send)_timeout|include)\b", stripped):
        safe_nginx.append(re.sub(r"(https?://)[^/\s@]+@", r"\1[redacted]@", stripped))
    elif re.match(r"^proxy_set_header\s+(?:Host|X-Real-IP|X-Forwarded-For|X-Forwarded-Proto)\s", stripped):
        safe_nginx.append(stripped)
report["nginx_directives"] = safe_nginx

def canonical_rules(text):
    return "\n".join(re.sub(r"\[\d+:\d+\]", "[0:0]", line) for line in text.splitlines()
                      if line.startswith(("*", ":", "-A ", "COMMIT")))

report["firewall"] = {}
for version, command in (("v4", "iptables-save"), ("v6", "ip6tables-save")):
    rc, live = run([command])
    saved_path = Path("/etc/iptables/rules." + version)
    saved = saved_path.read_text() if saved_path.exists() else ""
    report["firewall"][version] = {
        "read_ok": rc == 0, "saved_exists": bool(saved),
        "live_matches_saved": canonical_rules(live) == canonical_rules(saved) if saved else False,
        "live_sha256": hashlib.sha256(canonical_rules(live).encode()).hexdigest(),
        "rules": canonical_rules(live).splitlines(),
    }

report["guard_sources"] = {}
report["guard_latch_exists"] = Path("/var/lib/dev-lab-guard/blocked").exists()
_, report["ipv6_global_addresses"] = run(["ip", "-6", "addr", "show", "scope", "global"])
_, report["clock"] = run(["timedatectl", "show", "-p", "Timezone", "-p", "NTPSynchronized"])
for path in (Path("/usr/local/sbin/dev-lab-guard.py"),):
    if path.exists():
        report["guard_sources"][str(path)] = summarize_guard(path.read_text())
_, report["vnstat"] = run(["vnstat", "--json", "m"])
_, report["vnstat_version"] = run(["vnstat", "--version"])
report["certificates"] = []
for renewal in Path("/etc/letsencrypt/renewal").glob("*.conf"):
    fields = {"file": str(renewal)}
    for line in renewal.read_text().splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip() in {"authenticator", "installer", "webroot_path", "server",
                                   "preferred_profile", "renew_before_expiry", "key_type"}:
            fields[key.strip()] = value.strip()
    cert = Path("/etc/letsencrypt/live") / renewal.stem / "cert.pem"
    rc, detail = run(["openssl", "x509", "-in", str(cert), "-noout", "-dates", "-issuer",
                      "-ext", "subjectAltName"])
    fields["certificate_read_ok"] = rc == 0
    fields["public_certificate"] = detail.strip()
    report["certificates"].append(fields)
report["renewal_hooks"] = {}
for path in Path("/etc/letsencrypt/renewal-hooks").rglob("*"):
    if path.is_file():
        text = path.read_text(errors="replace")
        report["renewal_hooks"][str(path)] = {
            "executable": os.access(path, os.X_OK),
            "mentions_nginx_reload": bool(re.search(r"(?:reload|restart).*nginx|nginx.*(?:reload|restart)", text)),
            "mentions_guard": bool(re.search(r"blocked|guard|block", text)),
        }
env_path = Path("/etc/jumpbugi/backend.env")
report["backend_env"] = {"exists": env_path.exists()}
if env_path.exists():
    info = env_path.stat()
    report["backend_env"].update(mode=oct(info.st_mode & 0o777), uid=info.st_uid, gid=info.st_gid)
    private_env = {}
    for line in env_path.read_text().splitlines():
        key, sep, value = line.partition("=")
        if sep and not key.lstrip().startswith("#"):
            pieces = shlex.split(value, comments=True)
            if len(pieces) == 1:
                private_env[key.strip()] = pieces[0]
    report["backend_env"]["keys"] = sorted(private_env)
    # DSN exists only in this process and the child's environment, never argv/output.
    if "DATABASE_URL" in private_env:
        script = '''import json, os, psycopg
try:
 with psycopg.connect(os.environ['DATABASE_URL'], connect_timeout=5) as c:
  c.execute('SET TRANSACTION READ ONLY')
  data = {'players': c.execute('SELECT count(*) FROM players').fetchone()[0],
          'runs': c.execute('SELECT count(*) FROM runs').fetchone()[0],
          'version': c.execute('SHOW server_version').fetchone()[0],
          'listen_addresses': c.execute('SHOW listen_addresses').fetchone()[0],
          'ssl': c.execute('SHOW ssl').fetchone()[0]}
  print(json.dumps(data))
except Exception as e: print(json.dumps({'error_type': type(e).__name__}))
'''
        try:
            result = subprocess.run([
                "/home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python", "-B", "-c", script],
                env={**os.environ, "DATABASE_URL": private_env["DATABASE_URL"]},
                capture_output=True, text=True, timeout=15)
            report["database"] = json.loads(result.stdout) if result.returncode == 0 else {"check_failed": True}
        except (OSError, ValueError, subprocess.SubprocessError):
            report["database"] = {"check_failed": True}
print(json.dumps(report, ensure_ascii=False, indent=2))
