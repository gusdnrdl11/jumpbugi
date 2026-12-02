"""Read-only HTTPS comparison of published runtime files; never launches a browser."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--expected-commit', help='Require this commit in the deployment manifest.')
    arguments = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    paths = ['index.html', 'style.css', 'src/app.js', 'src/api.js', 'src/engine.js', 'src/storage.js',
             'src/audio.js', 'favicon.svg', 'release.json', 'assets/audio/bgm/titlemugic.mp3',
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
    if arguments.expected_commit:
        release = json.loads((root / 'web/release.json').read_text(encoding='utf-8'))
        with urlopen(Request('https://gusdnrdl11.github.io/jumpbugi/deployment.json',
                             headers={'Cache-Control': 'no-cache'}), timeout=20) as response:
            deployment = json.loads(response.read(4096))
        checks.append({'path': 'deployment.json', 'matched':
                       deployment.get('commit') == arguments.expected_commit
                       and all(deployment.get(key) == release[key] for key in
                               ('repository', 'release', 'game_version', 'api_version')),
                       'commit': deployment.get('commit')})
    report = {'at': datetime.now(timezone.utc).isoformat(), 'passed': all(item['matched'] for item in checks),
              'checks': checks, 'browser_launched': False, 'api_or_database_writes': False}
    (root / 'output').mkdir(exist_ok=True)
    (root / 'output/pages-release-verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
