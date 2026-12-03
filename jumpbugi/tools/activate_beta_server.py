"""Activate a reviewed staged beta; check loopback boundaries before public reload.

Run as root with --version /opt/jumpbugi-beta/<staged-version>.
On failure restore only the known prior API/env/nginx configuration, never DB rows.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

LATCH = Path('/var/lib/dev-lab-guard/blocked')


def run(args):
    result = subprocess.run(args, capture_output=True, timeout=45)
    if result.returncode:
        raise RuntimeError('Activation command failed.')


def probe(path, method='GET', body=None, origin=None):
    headers = {'Origin': origin} if origin else {}
    if body is not None:
        body = json.dumps(body).encode()
        headers['Content-Type'] = 'application/json'
    try:
        response = urlopen(Request('http://127.0.0.1:8000' + path, method=method, data=body,
                                   headers=headers), timeout=10)
    except HTTPError as error:
        response = error
    with response:
        return response.status, response.read(8192)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--version', type=Path, required=True)
    args = parser.parse_args()
    version = args.version.resolve(strict=True)
    if os.geteuid() != 0 or version.parent != Path('/opt/jumpbugi-beta') or LATCH.exists():
        raise RuntimeError('Approved root version and unblocked telemetry are required.')
    evidence = json.loads((version / 'deployment.json').read_text())
    if evidence['status'] != 'staged' or evidence['version_directory'] != str(version):
        raise RuntimeError('A staged deployment is required.')
    checks = []
    try:
        run(['systemctl', 'daemon-reload'])
        run(['systemctl', 'restart', 'jumpbugi'])
        for attempt in range(20):
            try:
                code, data = probe('/api/health')
                if code == 200:
                    break
            except OSError:
                pass
            time.sleep(0.5)
        else:
            raise RuntimeError('Public candidate did not become healthy.')
        health = json.loads(data)
        if (any(health.get(key) != value for key, value in
                {'status': 'ok', 'database': 'ok', 'mode': 'public'}.items())
                or health.get('api_version') != '0.2.0'
                or 'offline_analysis_v1' not in health.get('capabilities', [])):
            raise RuntimeError('Wrong API mode.')
        checks.append('public-health-and-database')
        if probe('/api/players', 'POST', {'player_id': str(uuid4()), 'nickname': 'BetaQA'})[0] != 401:
            raise RuntimeError('Missing bearer was not rejected.')
        if probe('/api/health', origin='https://invalid.example')[0] != 403 or probe('/docs')[0] != 404:
            raise RuntimeError('Public origin or documentation boundary failed.')
        checks.extend(('missing-bearer-rejected', 'foreign-origin-rejected', 'docs-closed'))
        if LATCH.exists():
            raise RuntimeError('Guard blocked during activation.')
        run(['/usr/sbin/nginx', '-t'])
        run(['systemctl', 'reload', 'nginx'])
    except Exception:
        # The pre-deployment archive is private/root-owned and was verified before staging.
        backup = Path(evidence['backup_directory']) / 'config.tar.gz'
        with tarfile.open(backup, 'r:gz') as archive:
            for relative in ('etc/nginx/conf.d/jumpbugi-limits.conf',
                             'etc/nginx/sites-available/jumpbugi', 'etc/jumpbugi/backend.env'):
                destination = Path('/') / relative
                content = archive.extractfile(relative).read()
                destination.write_bytes(content)
                destination.chmod(0o600 if relative.endswith('backend.env') else 0o644)
        dropin = Path('/etc/systemd/system/jumpbugi.service.d/beta.conf')
        if dropin.exists() and str(version) in dropin.read_text():
            dropin.unlink()
        run(['systemctl', 'daemon-reload'])
        if not LATCH.exists():
            run(['systemctl', 'restart', 'jumpbugi'])
            run(['/usr/sbin/nginx', '-t'])
            run(['systemctl', 'reload', 'nginx'])
        raise RuntimeError('Candidate activation failed; prior configuration restored.')
    report = {'status': 'activated', 'version_directory': str(version), 'loopback_checks': checks,
              'public_nginx_reloaded': True, 'paid_resources_created': False, 'existing_rows_deleted': False}
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status': 'failed', 'error_type': type(error).__name__}))
        sys.exit(1)
