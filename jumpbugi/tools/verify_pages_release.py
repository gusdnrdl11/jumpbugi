"""Read-only HTTPS comparison of published runtime files; never launches a browser."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen


def main():
    root = Path(__file__).resolve().parents[1]
    paths = ['index.html', 'style.css', 'src/app.js', 'src/api.js', 'src/engine.js', 'src/storage.js',
             'src/audio.js', 'favicon.svg', 'assets/audio/bgm/titlemugic.mp3',
             'assets/audio/sfx/bugijump.mp3', 'assets/audio/sfx/gameover.mp3',
             'assets/audio/sfx/highscore.mp3']
    checks = []
    for relative in paths:
        local = (root / 'web' / relative).read_bytes()
        with urlopen(Request('https://gusdnrdl11.github.io/jumpbugi/' + relative,
                             headers={'Cache-Control': 'no-cache'}), timeout=20) as response:
            # Allow the full title track; bound reads and compare MP3 bytes exactly.
            remote = response.read(len(local) + 1 if Path(relative).suffix == '.mp3' else len(local) * 2 + 1)
        if Path(relative).suffix != '.mp3':
            remote = remote.replace(b'\r\n', b'\n')
            local = local.replace(b'\r\n', b'\n')
        checks.append({'path': relative, 'matched': remote == local,
                       'sha256': hashlib.sha256(remote).hexdigest()})
    report = {'at': datetime.now(timezone.utc).isoformat(), 'passed': all(item['matched'] for item in checks),
              'checks': checks, 'browser_launched': False, 'api_or_database_writes': False}
    (root / 'output/pages-release-verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
