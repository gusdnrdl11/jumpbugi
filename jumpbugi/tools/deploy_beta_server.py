"""Stage the approved beta on the existing Oracle VM; never start/reload services.

Run as root with the existing app venv through SSH stdin. Prepend PAYLOAD_B64:
base64(UTF-8 JSON {repository_relative_path: base64(file_bytes)}). Supply the
fresh verified backup directory via --backup-dir or JUMPBUGI_BACKUP_DIR.
The original checkout, firewall, guard, existing database and paid resources
are not changed. Configuration becomes active only when the operator performs
the separate approved daemon-reload/restart/reload step (or a later reboot).
"""
import argparse
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import sys
import time
from uuid import uuid4


CHECKOUT = Path('/home/ubuntu/projects/jumpbugi/jumpbugi')
VERSIONS = Path('/opt/jumpbugi-beta')
BACKUPS = Path('/var/backups/jumpbugi')
LATCH = Path('/var/lib/dev-lab-guard/blocked')
ENVIRONMENT = Path('/etc/jumpbugi/backend.env')
DROP_IN = Path('/etc/systemd/system/jumpbugi.service.d/beta.conf')
LIMITS = Path('/etc/nginx/conf.d/jumpbugi-limits.conf')
SITE = Path('/etc/nginx/sites-available/jumpbugi')
PUBLIC_ORIGIN = 'https://gusdnrdl11.github.io'
REQUIRED = frozenset({
    'server/main.py', 'server/schema.sql', 'server/ops/nginx.conf.example',
    'web/index.html', 'web/style.css', 'web/src/app.js', 'web/src/api.js',
    'web/src/engine.js', 'web/src/storage.js',
})
OPTIONAL = frozenset({'server/requirements.txt', 'web/favicon.svg'})


def checked(arguments, *, timeout=30):
    return subprocess.run(arguments, check=True, capture_output=True,
                          text=True, timeout=timeout)


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def root_path(path, *, directory=False, private=False):
    info = path.lstat()
    expected = stat.S_ISDIR if directory else stat.S_ISREG
    if not expected(info.st_mode) or info.st_uid != 0:
        raise RuntimeError('Unexpected path type or owner.')
    if info.st_mode & (0o077 if private else 0o022):
        raise RuntimeError('Unexpected path permissions.')


def ensure_root_directory(path, *, mode=0o755):
    # All ancestors must already be ordinary root-owned directories. Only the
    # final project-specific directory may be created by this tool.
    for ancestor in reversed(path.parents):
        root_path(ancestor, directory=True)
    if not path.exists():
        path.mkdir(mode=mode)
        path.chmod(mode)
    root_path(path, directory=True)


def atomic_write(path, body, mode):
    root_path(path.parent, directory=True)
    if path.exists() or path.is_symlink():
        root_path(path, private=mode == 0o600)
    temporary = path.with_name('.' + path.name + '.beta-' + uuid4().hex)
    try:
        descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
        with os.fdopen(descriptor, 'wb') as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(mode)
        os.replace(temporary, path)
    finally:
        if temporary.exists():
            temporary.unlink()


def verify_backup(directory):
    if not directory.is_absolute() or directory.resolve(strict=True) != directory:
        raise RuntimeError('Select a canonical absolute backup directory.')
    if not directory.is_relative_to(BACKUPS) or directory == BACKUPS:
        raise RuntimeError('Backup must be under the approved backup parent.')
    root_path(BACKUPS, directory=True, private=True)
    root_path(directory, directory=True, private=True)
    evidence = directory / 'verification.json'
    root_path(evidence, private=True)
    if not 0 <= time.time() - evidence.stat().st_mtime <= 86400:
        raise RuntimeError('A backup verified within the last day is required.')
    report = json.loads(evidence.read_text(encoding='utf-8'))
    restore = report.get('restore', {})
    if (report.get('status') != 'ok'
            or report.get('backup_directory') != str(directory)
            or report.get('live_counts_before') != report.get('live_counts_after')
            or not report.get('service_identities_unchanged')
            or restore.get('status') != 'ok'
            or not restore.get('sha256_verified')
            or not restore.get('identity_checked_before_drop')
            or not restore.get('temporary_database_deleted')):
        raise RuntimeError('Backup and isolated restore verification are required.')
    for key in ('configuration_archive', 'database_archive'):
        entry = report[key]
        archive = Path(entry['path'])
        if archive.resolve(strict=True) != archive or not archive.is_relative_to(directory):
            raise RuntimeError('Archive escaped the verified directory.')
        root_path(archive, private=True)
        if sha256(archive) != entry['sha256']:
            raise RuntimeError('Verified archive checksum changed.')
    return sha256(evidence)


def payload_files():
    encoded = globals().get('PAYLOAD_B64') or os.environ.get('PAYLOAD_B64', '')
    if not isinstance(encoded, str) or len(encoded) > 100_000_000:
        raise ValueError('Invalid payload.')
    mapping = json.loads(base64.b64decode(encoded, validate=True))
    if not isinstance(mapping, dict) or not REQUIRED.issubset(mapping) or len(mapping) > 512:
        raise ValueError('Required project files are missing.')
    result = {}
    for name, content in mapping.items():
        if not isinstance(name, str) or not isinstance(content, str):
            raise ValueError('Payload entries must be strings.')
        relative = PurePosixPath(name)
        asset = (name.startswith('web/assets/') and relative.suffix in {'.png', '.json'})
        if (relative.is_absolute() or str(relative) != name
                or any(part in {'', '.', '..'} for part in relative.parts)
                or not (name in REQUIRED or name in OPTIONAL or asset)):
            raise ValueError('Unapproved payload path.')
        body = base64.b64decode(content, validate=True)
        if not body or len(body) > 8_000_000:
            raise ValueError('Invalid payload file size.')
        result[name] = body
    if sum(map(len, result.values())) > 64_000_000:
        raise ValueError('Payload is too large.')
    compile(result['server/main.py'], 'server/main.py', 'exec')
    return result


def merge_environment(original):
    text = original.decode('utf-8')
    database_lines = [line for line in text.splitlines()
                      if re.match(r'^\s*DATABASE_URL\s*=\s*\S', line)]
    if len(database_lines) != 1:
        raise RuntimeError('Exactly one existing database setting is required.')
    keep = [line for line in text.splitlines()
            if not re.match(r'^\s*(JUMPBUGI_PUBLIC|JUMPBUGI_ALLOWED_ORIGINS)\s*=', line)]
    keep.extend(('JUMPBUGI_PUBLIC=1', 'JUMPBUGI_ALLOWED_ORIGINS=' + PUBLIC_ORIGIN))
    merged = '\n'.join(keep) + '\n'
    if database_lines[0] not in merged.splitlines():
        raise RuntimeError('Database setting must be preserved verbatim.')
    return merged.encode('utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backup-dir', type=Path,
                        default=os.environ.get('JUMPBUGI_BACKUP_DIR'))
    args = parser.parse_args()
    if os.geteuid() != 0 or args.backup_dir is None:
        raise RuntimeError('Root and a verified backup are required.')
    os.umask(0o077)
    if LATCH.exists() or LATCH.is_symlink():
        raise RuntimeError('Existing blocked state must not be bypassed.')
    backup_sha = verify_backup(args.backup_dir)
    sources = payload_files()
    python = CHECKOUT / '.venv/bin/python'
    if not python.is_file() or not os.access(python, os.X_OK):
        raise RuntimeError('Existing application venv is required.')
    root_path(ENVIRONMENT, private=True)
    root_path(LIMITS)
    root_path(SITE)
    if Path('/etc/nginx/sites-enabled/jumpbugi').resolve(strict=True) != SITE:
        raise RuntimeError('Existing enabled site differs from the approved target.')
    identity = checked(['systemctl', 'show', 'jumpbugi.service', '-p', 'User', '-p', 'Group']).stdout
    identity = dict(line.split('=', 1) for line in identity.splitlines() if '=' in line)
    if identity.get('User') != 'ubuntu' or identity.get('Group') not in {'', 'ubuntu'}:
        raise RuntimeError('Unexpected existing service identity.')
    checked(['nginx', '-t'])
    ensure_root_directory(VERSIONS)
    ensure_root_directory(DROP_IN.parent)
    if shutil.disk_usage(VERSIONS).free < 1_000_000_000:
        raise RuntimeError('Insufficient disk headroom.')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    version = VERSIONS / (stamp + '_' + uuid4().hex)
    version.mkdir(mode=0o755)
    version.chmod(0o755)
    for name, body in sources.items():
        destination = version / name
        destination.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        for ancestor in destination.parents:
            if ancestor == version:
                break
            ancestor.chmod(0o755)
        atomic_write(destination, body, 0o644)
    nginx = sources['server/ops/nginx.conf.example'].decode('utf-8')
    split = nginx.find('\nserver {')
    if split < 0 or nginx.count('\nserver {') != 2:
        raise ValueError('Expected the reviewed two-server nginx template.')
    drop_in = ('[Unit]\nConditionPathExists=!/var/lib/dev-lab-guard/blocked\n'
               '[Service]\nWorkingDirectory=' + str(version) + '\n'
               'EnvironmentFile=\nEnvironmentFile=/etc/jumpbugi/backend.env\n'
               'ExecStart=\nExecStart=' + str(python)
               + ' -B -m uvicorn server.main:app --host 127.0.0.1 --port 8000'
               ' --workers 1 --proxy-headers --forwarded-allow-ips=127.0.0.1'
               ' --no-access-log --no-server-header\n')
    replacements = {
        ENVIRONMENT: (merge_environment(ENVIRONMENT.read_bytes()), 0o600),
        DROP_IN: (drop_in.encode('utf-8'), 0o644),
        LIMITS: ((nginx[:split].rstrip() + '\n').encode('utf-8'), 0o644),
        SITE: ((nginx[split:].lstrip() + '\n').encode('utf-8'), 0o644),
    }
    originals = {}
    for path in replacements:
        if path.exists() or path.is_symlink():
            root_path(path, private=path == ENVIRONMENT)
            originals[path] = (path.read_bytes(), stat.S_IMODE(path.stat().st_mode))
        else:
            originals[path] = None
    changed = []
    try:
        for path, (body, mode) in replacements.items():
            if LATCH.exists() or LATCH.is_symlink():
                raise RuntimeError('Guard blocked during staging.')
            atomic_write(path, body, mode)
            changed.append(path)
        checked(['nginx', '-t'])
    except Exception:
        # No service reload/restart was performed, so restoring these files
        # also restores the pre-stage configuration without touching services.
        for path in reversed(changed):
            original = originals[path]
            if original is None:
                path.unlink()
            else:
                atomic_write(path, original[0], original[1])
        raise
    report = {
        'status': 'staged', 'activated': False, 'version_directory': str(version),
        'backup_directory': str(args.backup_dir), 'backup_evidence_sha256': backup_sha,
        'source_sha256': {name: hashlib.sha256(body).hexdigest() for name, body in sources.items()},
        'configuration_targets': [str(path) for path in replacements],
        'nginx_configuration_valid': True, 'services_reloaded_or_restarted': False,
        'checkout_changed': False, 'firewall_or_guard_changed': False,
        'database_modified_by_staging': False, 'new_cloud_resources_created': False,
        'next_step': 'Review staged files before approved daemon-reload and service activation.',
    }
    atomic_write(version / 'deployment.json',
                 (json.dumps(report, indent=2) + '\n').encode('utf-8'), 0o644)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status': 'failed', 'error_type': type(error).__name__}))
        sys.exit(1)
