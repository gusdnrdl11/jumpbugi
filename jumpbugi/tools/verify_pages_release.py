"""Compare published web code and images; audio is checked locally only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

PAGES_URL = 'https://gusdnrdl11.github.io/jumpbugi/'
MAX_FILE_BYTES = 10 * 1024 * 1024
TEXT_SUFFIXES = {'.html', '.css', '.js', '.json', '.svg'}
AUDIO_SUFFIXES = {'.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'}


def local_path(web, relative):
    """Only accept the same project-relative paths used by the web loader."""
    path = PurePosixPath(relative)
    if path.is_absolute() or '..' in path.parts or '\\' in relative or ':' in relative:
        raise ValueError(f'Invalid web asset path: {relative}')
    resolved = (web / relative).resolve()
    resolved.relative_to(web.resolve())
    return resolved


def runtime_paths(web):
    manifest = json.loads((web / 'assets/manifest.json').read_text(encoding='utf-8'))
    paths = ['index.html', 'style.css', 'src/app.js', 'src/api.js', 'src/engine.js',
             'src/storage.js', 'src/audio.js', 'src/seasonal-events.js',
             'src/seasonal-vfx.js', 'src/parry.js', 'src/parry-renderer.js',
             'assets/parry/manifest.json', 'favicon.svg', 'release.json', 'assets/manifest.json',
             manifest['intro']['file']]
    paths.extend(item['file'] for item in manifest['backgrounds'])
    paths.extend(item['file'] for item in manifest['player']['frames'])
    paths.extend(frame['file'] for obstacle in manifest['obstacles'].values()
                 for frame in obstacle['frames'])
    artwork = (web / 'src/seasonal-vfx.js').read_text(encoding='utf-8')
    seasonal = re.findall(r"['\"](assets/v2/runtime/[^'\"]+\.png)['\"]", artwork)
    if len(set(seasonal)) != 9:
        raise ValueError('Expected the nine preloaded seasonal runtime PNGs.')
    paths.extend(seasonal)
    parry = json.loads((web / 'assets/parry/manifest.json').read_text(encoding='utf-8'))
    paths.extend(frame['file'] for frame in parry['frames'])
    paths.append(parry['base']['file'])
    result = list(dict.fromkeys(paths))
    for relative in result:
        source = local_path(web, relative)
        if source.suffix.lower() in AUDIO_SUFFIXES:
            raise ValueError('Remote audio downloads are outside this verification.')
        if not source.is_file() or not 0 < source.stat().st_size <= MAX_FILE_BYTES:
            raise ValueError(f'Missing, empty or oversized local asset: {relative}')
    return result


def local_audio_checks(web):
    """Report local existence/headers without requesting remote audio content."""
    paths = ['assets/audio/bgm/titlemugic.mp3', 'assets/audio/sfx/bugijump.mp3',
             'assets/audio/sfx/bugijump-clean.wav', 'assets/audio/sfx/gameover.mp3',
             'assets/audio/sfx/highscore.mp3', 'assets/audio/sfx/jumpbugi_parry_flight.mp3',
             'assets/audio/sfx/jumpbugi_ice_slip.mp3',
             *['assets/audio/ambience/jumpbugi_' + name + '.mp3'
               for name in ('spring_rain', 'spring_cold', 'summer_rain', 'autumn_wind')]]
    checks = []
    for relative in paths:
        source = local_path(web, relative)
        header = b''
        if source.is_file():
            with source.open('rb') as handle:
                header = handle.read(12)
        valid = (header[:4] == b'RIFF' and header[8:12] == b'WAVE') if source.suffix == '.wav' else (
            header[:3] == b'ID3' or len(header) >= 2 and header[0] == 0xff and header[1] & 0xe0 == 0xe0)
        checks.append({'path': relative, 'present_with_expected_header': bool(valid),
                       'remote_compared': False})
    return checks


def read_remote(relative, limit, cache_key):
    suffix = PurePosixPath(relative).suffix.lower()
    if suffix in AUDIO_SUFFIXES:
        raise ValueError('Remote audio downloads are outside this verification.')
    url = PAGES_URL + quote(relative, safe='/')
    if cache_key:
        url += '?v=' + quote(cache_key, safe='')
    with urlopen(Request(url, headers={'Cache-Control': 'no-cache'}), timeout=20) as response:
        final = urlsplit(response.geturl())
        if (final.scheme != 'https' or final.netloc != 'gusdnrdl11.github.io'
                or not final.path.startswith('/jumpbugi/')
                or PurePosixPath(final.path).suffix.lower() in AUDIO_SUFFIXES
                or response.headers.get_content_type().startswith('audio/')):
            raise ValueError('Unexpected published asset response.')
        return response.read(min(limit, MAX_FILE_BYTES) + 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--expected-commit', help='Require this commit in the deployment manifest.')
    parser.add_argument('--dry-run', action='store_true', help='Validate the local comparison plan without network access.')
    arguments = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    web = root / 'web'
    release = json.loads((web / 'release.json').read_text(encoding='utf-8'))
    paths = runtime_paths(web)
    audio = local_audio_checks(web)
    if arguments.dry_run:
        passed = all(item['present_with_expected_header'] for item in audio)
        print(json.dumps({'passed': passed, 'mode': 'local-plan-only',
                          'published_files_verified': False, 'planned_remote_files': len(paths),
                          'paths': paths, 'local_audio_checks': audio, 'remote_audio_requested': False}, indent=2))
        return 0 if passed else 1
    cache_key = arguments.expected_commit or release['release']
    def compare(relative):
        try:
            local = local_path(web, relative).read_bytes()
            text = Path(relative).suffix.lower() in TEXT_SUFFIXES
            remote = read_remote(relative, len(local) * 2 if text else len(local), cache_key)
            if text:
                remote = remote.replace(b'\r\n', b'\n')
                local = local.replace(b'\r\n', b'\n')
            return {'path': relative, 'matched': remote == local,
                    'sha256': hashlib.sha256(remote).hexdigest()}
        except (OSError, ValueError) as error:
            return {'path': relative, 'matched': False, 'error': str(error)}
    with ThreadPoolExecutor(max_workers=6) as pool:
        checks = list(pool.map(compare, paths))
    try:
        deployment = json.loads(read_remote('deployment.json', 4096, cache_key))
        checks.append({'path': 'deployment.json', 'matched':
                       (not arguments.expected_commit or deployment.get('commit') == arguments.expected_commit)
                       and all(deployment.get(key) == release[key] for key in
                               ('repository', 'release', 'game_version', 'api_version')),
                       'commit': deployment.get('commit')})
    except (OSError, ValueError) as error:
        checks.append({'path': 'deployment.json', 'matched': False, 'error': str(error)})
    report = {'at': datetime.now(timezone.utc).isoformat(),
              'passed': all(item['matched'] for item in checks)
                        and all(item['present_with_expected_header'] for item in audio),
              'checks': checks, 'local_audio_checks': audio, 'remote_audio_requested': False,
              'browser_launched': False, 'api_or_database_writes': False}
    (root / 'output').mkdir(exist_ok=True)
    (root / 'output/pages-release-verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
