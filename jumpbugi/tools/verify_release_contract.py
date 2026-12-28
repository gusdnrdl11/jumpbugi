"""Check static web/API compatibility without network access or database writes."""
import argparse
import ast
import json
import os
from pathlib import Path
import re

PROJECT = Path(__file__).resolve().parents[1]
REPOSITORY = 'gusdnrdl11/jumpbugi'
PAGES = 'https://gusdnrdl11.github.io/jumpbugi/'
API = 'https://140.83.82.104'


def verify(root):
    web = root / 'web'
    release = json.loads((web / 'release.json').read_text(encoding='utf-8'))
    package = json.loads((web / 'package.json').read_text(encoding='utf-8'))
    storage = (web / 'src/storage.js').read_text(encoding='utf-8')
    api = (web / 'src/api.js').read_text(encoding='utf-8')
    app = (web / 'src/app.js').read_text(encoding='utf-8')
    index = (web / 'index.html').read_text(encoding='utf-8')
    server = ast.parse((root / 'server/main.py').read_text(encoding='utf-8'))
    constants = {target.id: node.value.value for node in server.body
                 if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant)
                 for target in node.targets if isinstance(target, ast.Name)}
    errors = []

    def require(condition, message):
        if not condition:
            errors.append(message)

    require(release.get('repository') == REPOSITORY and release.get('channel') == 'web',
            'Only the official web repository/channel may be deployed.')
    require(release.get('pages_url') == PAGES and release.get('api_base') == API,
            'Existing official Pages and Oracle API addresses must be preserved.')
    require(release.get('version') == package['version'], 'Web package version differs from release metadata.')
    version = re.search(r"export const GAME_VERSION = ['\"]([^'\"]+)['\"]", storage)
    game_version = version.group(1) if version else None
    require(game_version is not None and release.get('game_version') == game_version,
            'Web game version differs from release metadata.')
    validator = next(node for node in server.body if isinstance(node, ast.FunctionDef)
                     and node.name == 'validate_public_run')
    policy_node = next((node.value for node in server.body if isinstance(node, ast.Assign)
                        and any(isinstance(target, ast.Name) and target.id == 'GAME_BONUS_LIMITS'
                                for target in node.targets)), None)
    try:
        policies = ast.literal_eval(policy_node)
    except (ValueError, TypeError):
        policies = {}
    require(isinstance(policies, dict) and game_version in policies
            and any(isinstance(node, ast.Name) and node.id == 'GAME_BONUS_LIMITS'
                    for node in ast.walk(validator)),
            'Server validator does not accept this web game version; update the compatible backend first.')
    require(policies == {'0.1.0': 10, '0.2.0': 20},
            'Server validator must preserve the legacy score cap and the separate parry score cap.')
    versions = [(keyword.value.value if isinstance(keyword.value, ast.Constant)
                 else constants.get(keyword.value.id)) for node in ast.walk(server)
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'FastAPI'
                for keyword in node.keywords if keyword.arg == 'version'
                and isinstance(keyword.value, (ast.Constant, ast.Name))]
    require(versions == [release.get('api_version')], 'FastAPI version differs from release metadata.')
    expected_capabilities = ['offline_analysis_v1']
    if game_version == '0.2.0':
        expected_capabilities.append('parry_scoring_v1')
    require(release.get('required_capabilities') == expected_capabilities
            and constants.get('OFFLINE_CAPABILITY') == 'offline_analysis_v1'
            and "OFFLINE_ANALYSIS_CAPABILITY = 'offline_analysis_v1'" in api,
            'Web/backend offline analysis capability contract differs.')
    if game_version == '0.2.0':
        require(constants.get('PARRY_CAPABILITY') == 'parry_scoring_v1'
                and "PARRY_SCORING_CAPABILITY = 'parry_scoring_v1'" in api
                and 'supported_game_versions' in api and 'parry_start_supported' in api,
                'Web/backend parry capability contract differs.')
    require(f"CLOUD_API_BASE = '{API}'" in api, 'Web API target differs from the official Oracle address.')
    marker = release.get('release')
    require(isinstance(marker, str) and bool(re.fullmatch(r'[a-zA-Z0-9._-]+', marker)), 'Invalid web release marker.')
    require(f'name="jumpbugi-release" content="{marker}"' in index, 'HTML release marker differs from metadata.')
    for source, name in ((index, 'style.css'), (index, 'src/app.js'), (app, 'storage.js'), (app, 'api.js'), (app, 'audio.js')):
        require(f'{name}?v={marker}' in source, f'{name} cache version differs from the web release.')
    return release, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write-deployment', action='store_true', help='Stamp the exact official CI commit into the Pages artifact.')
    arguments = parser.parse_args()
    release, errors = verify(PROJECT)
    if errors:
        print(json.dumps({'passed': False, 'errors': errors}))
        return 1
    if arguments.write_deployment:
        if (os.environ.get('GITHUB_REPOSITORY') != REPOSITORY
                or os.environ.get('GITHUB_REF') != 'refs/heads/main'
                or not re.fullmatch(r'[0-9a-f]{40}', os.environ.get('GITHUB_SHA', ''))):
            raise ValueError('Deployment stamping requires the official main CI context.')
        deployment = {key: release[key] for key in ('repository', 'release', 'game_version', 'api_version')}
        deployment['commit'] = os.environ['GITHUB_SHA']
        (PROJECT / 'web/deployment.json').write_text(json.dumps(deployment, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'passed': True, 'release': release['release'], 'api_version': release['api_version']}))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
