"""Read-only HTTPS comparison of published runtime files; never launches a browser."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen


def main():
    root = Path(__file__).resolve().parents[1]
    paths = ['index.html', 'style.css', 'src/app.js', 'src/api.js', 'src/engine.js', 'src/storage.js', 'favicon.svg']
    checks = []
    for relative in paths:
        with urlopen(Request('https://gusdnrdl11.github.io/jumpbugi/' + relative,
                             headers={'Cache-Control': 'no-cache'}), timeout=20) as response:
            remote = response.read(2_000_000).replace(b'\r\n', b'\n')
        local = (root / 'web' / relative).read_bytes().replace(b'\r\n', b'\n')
        checks.append({'path': relative, 'matched': remote == local,
                       'sha256': hashlib.sha256(remote).hexdigest()})
    report = {'at': datetime.now(timezone.utc).isoformat(), 'passed': all(item['matched'] for item in checks),
              'checks': checks, 'browser_launched': False, 'api_or_database_writes': False}
    (root / 'output/pages-release-verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
