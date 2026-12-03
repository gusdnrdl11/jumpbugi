"""Small external checks of the approved beta API. No credentials or DB writes."""
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import socket
import ssl
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

API = 'https://140.83.82.104'
ORIGIN = 'https://gusdnrdl11.github.io'


def request(path, *, method='GET', data=None, headers=None, base=API):
    time.sleep(0.3)  # Respect existing 5r/s protection during checks.
    try:
        response = urlopen(Request(base + path, data=data, method=method, headers=headers or {}), timeout=15)
    except HTTPError as error:
        response = error
    with response:
        return response.status, {name.lower(): value for name, value in response.headers.items()}, response.read(8192)


def main():
    checks = []

    def check(name, condition):
        checks.append({'check': name, 'passed': bool(condition)})

    code, headers, body = request('/api/health', headers={'Origin': ORIGIN})
    health = json.loads(body)
    check('Public health and exact CORS', code == 200 and all(health.get(key) == value for key, value in
          {'status': 'ok', 'database': 'ok', 'mode': 'public'}.items()) and headers.get('access-control-allow-origin') == ORIGIN)
    check('Offline analysis API capability', health.get('api_version') == '0.2.0'
          and 'offline_analysis_v1' in health.get('capabilities', []))
    code, headers, _ = request('/api/runs?player_id=' + str(uuid4()), headers={'Origin': ORIGIN})
    check('Private history rejects missing bearer', code == 401)
    code, _, _ = request('/api/players', method='POST', data=json.dumps({'player_id': str(uuid4()), 'nickname': 'BetaQA'}).encode(),
                          headers={'Origin': ORIGIN, 'Content-Type': 'application/json'})
    check('Registration rejects missing bearer', code == 401)
    code, headers, _ = request('/api/health', headers={'Origin': 'https://invalid.example'})
    check('Foreign origin denied', code == 403 and 'access-control-allow-origin' not in headers)
    code, headers, _ = request('/api/runs', method='OPTIONS', headers={
        'Origin': ORIGIN, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type'})
    check('Genuine preflight permits exact origin and bearer headers',
          code == 200 and headers.get('access-control-allow-origin') == ORIGIN
          and 'access-control-allow-credentials' not in headers)
    code, _, _ = request('/api/runs', method='OPTIONS', headers={
        'Origin': 'https://invalid.example', 'Access-Control-Request-Method': 'POST'})
    check('Foreign preflight denied', code == 400)
    code, _, _ = request('/api/players', method='POST', data=b'{}',
                          headers={'Content-Type': 'text/plain', 'Origin': ORIGIN})
    check('Non-JSON body rejected', code == 415)
    code, _, _ = request('/api/players', method='POST', data=b'x' * 4097,
                          headers={'Content-Type': 'application/json', 'Origin': ORIGIN})
    check('Nginx body limit rejects 4097 bytes', code == 413)
    code, _, _ = request('/api/health', method='DELETE')
    check('Unneeded method rejected', code == 405)
    for path in ('/docs', '/openapi.json', '/', '/.env', '/api/unknown'):
        code, _, _ = request(path)
        check('Unneeded route closed: ' + path, code == 404)
    code, _, _ = request('/api/health', base='http://140.83.82.104')
    check('Cleartext API is closed', code == 404)
    context = ssl.create_default_context()
    with socket.create_connection(('140.83.82.104', 443), timeout=5) as raw:
        with context.wrap_socket(raw, server_hostname='140.83.82.104') as secure:
            certificate = secure.getpeercert()
            tls = secure.version()
    check('TLS validates IP SAN and certificate chain', ('IP Address', '140.83.82.104') in certificate['subjectAltName'])
    ports = {}
    for port in (22, 80, 443, 5432, 8000):
        try:
            with socket.create_connection(('140.83.82.104', port), timeout=3):
                ports[str(port)] = 'reachable'
        except OSError:
            ports[str(port)] = 'closed_or_filtered'
    check('DB and app ports are not externally reachable', all(ports[str(port)] == 'closed_or_filtered' for port in (5432, 8000)))
    # Bounded health-only burst: no payloads, game writes or large transfers.
    with ThreadPoolExecutor(max_workers=12) as pool:
        burst = list(pool.map(lambda _: request('/api/health')[0], range(24)))
    check('Small health burst exercises actual request limiting', 429 in burst and set(burst) <= {200, 429})
    report = {'at': datetime.now(timezone.utc).isoformat(), 'passed': all(item['passed'] for item in checks),
              'checks': checks, 'tls': tls, 'certificate_expires': certificate['notAfter'], 'ports': ports,
              'credentials_used': False, 'game_rows_written': False,
              'health_burst_status_counts': {str(code): burst.count(code) for code in set(burst)}}
    Path('output').mkdir(exist_ok=True)
    Path('output/beta-api-verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
