"""Exercise release failures that would otherwise ship an incompatible web build."""
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from verify_release_contract import PROJECT, verify


class ReleaseContractTests(unittest.TestCase):
    def candidate(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        root = Path(directory)
        for relative in ('web/release.json', 'web/package.json', 'web/src/storage.js',
                         'web/src/api.js', 'web/src/app.js', 'web/index.html', 'server/main.py'):
            destination = root / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(PROJECT / relative, destination)
        return root

    def test_current_web_matches_api_contract(self):
        self.assertEqual(verify(PROJECT)[1], [])

    def test_new_web_game_version_requires_server_support(self):
        root = self.candidate()
        release_path = root / 'web/release.json'
        release = json.loads(release_path.read_text(encoding='utf-8'))
        path = root / 'web/src/storage.js'
        path.write_text(path.read_text(encoding='utf-8').replace(
            f"GAME_VERSION = '{release['game_version']}'", "GAME_VERSION = '999.0.0'"), encoding='utf-8')
        release['game_version'] = '999.0.0'
        release_path.write_text(json.dumps(release), encoding='utf-8')
        self.assertTrue(any('Server validator' in error for error in verify(root)[1]))

    def test_tutoring_cannot_become_the_service_target(self):
        root = self.candidate()
        path = root / 'web/release.json'
        release = json.loads(path.read_text(encoding='utf-8'))
        release.update(repository='hansung-tutoring/jumpbugi', pages_url='https://hansung-tutoring.github.io/jumpbugi/')
        path.write_text(json.dumps(release), encoding='utf-8')
        self.assertEqual(len(verify(root)[1]), 2)

    def test_stale_cached_api_module_is_rejected(self):
        root = self.candidate()
        release = json.loads((root / 'web/release.json').read_text(encoding='utf-8'))
        path = root / 'web/src/app.js'
        path.write_text(path.read_text(encoding='utf-8').replace(
            f"api.js?v={release['release']}", 'api.js?v=stale'), encoding='utf-8')
        self.assertTrue(any('api.js cache' in error for error in verify(root)[1]))

    def test_backend_version_constant_mismatch_is_rejected(self):
        root = self.candidate()
        path = root / 'server/main.py'
        path.write_text(path.read_text(encoding='utf-8').replace(
            'API_VERSION = "0.2.0"', 'API_VERSION = "999.0.0"'), encoding='utf-8')
        self.assertTrue(any('FastAPI version' in error for error in verify(root)[1]))

    def test_missing_backend_capability_is_rejected(self):
        root = self.candidate()
        path = root / 'web/release.json'
        release = json.loads(path.read_text(encoding='utf-8'))
        release['required_capabilities'] = []
        path.write_text(json.dumps(release), encoding='utf-8')
        self.assertTrue(any('capability contract' in error for error in verify(root)[1]))

    def test_old_game_score_limit_cannot_be_relaxed_for_parry(self):
        root = self.candidate()
        path = root / 'server/main.py'
        path.write_text(path.read_text(encoding='utf-8').replace(
            '"0.1.0": 10', '"0.1.0": 20'), encoding='utf-8')
        self.assertTrue(any('legacy score cap' in error for error in verify(root)[1]))

    def test_missing_parry_client_capability_guard_is_rejected(self):
        root = self.candidate()
        path = root / 'web/src/api.js'
        path.write_text(path.read_text(encoding='utf-8').replace(
            "PARRY_SCORING_CAPABILITY = 'parry_scoring_v1'",
            "PARRY_SCORING_CAPABILITY = 'missing'"), encoding='utf-8')
        self.assertTrue(any('parry capability contract' in error for error in verify(root)[1]))


if __name__ == '__main__':
    unittest.main()
