"""Safety boundaries only: no SSH, PostgreSQL connection or service operation."""
import base64
import json
from pathlib import Path
from unittest.mock import patch
import unittest
import apply_parry_backend as deploy

ROOT = Path(__file__).resolve().parents[1]


def candidate():
    return {'commit':'84cdb997ec6709f93c8978e5b7683b3cb2f268c6',
            'files':{name:base64.b64encode((ROOT/name).read_bytes()).decode() for name in deploy.ALLOWED}}


def encode(value):
    return base64.b64encode(json.dumps(value).encode()).decode()


class SafetyTests(unittest.TestCase):
    def test_exact_reviewed_candidate_is_accepted(self):
        self.assertEqual(set(deploy.payload(encode(candidate()))['decoded']),deploy.ALLOWED)

    def test_other_source_or_additional_destination_is_refused(self):
        for name in ('server/main.py','server/schema.sql'):
            value=candidate();value['files'][name]=base64.b64encode(b'changed').decode()
            with self.subTest(name=name),self.assertRaises(RuntimeError):
                deploy.payload(encode(value))
        value=candidate();value['files']['/etc/jumpbugi/backend.env']='YWJj'
        with self.assertRaises(RuntimeError):deploy.payload(encode(value))

    def test_missing_or_unbounded_commit_ref_is_refused(self):
        for commit in ('main','../main','a'*39,None):
            value=candidate();value['commit']=commit
            with self.subTest(commit=commit),self.assertRaises((RuntimeError,TypeError)):
                deploy.payload(encode(value))

    def test_only_generated_clone_can_be_dropped(self):
        with patch.object(deploy,'pg') as pg,patch.object(deploy,'stop_clone_api') as stop:
            for name in ('jumpbugi','postgres','jumpbugi_parry_clone_'+'a'*31,'../clone'):
                with self.subTest(name=name),self.assertRaises(RuntimeError):
                    deploy.cleanup_clone({'database':name})
            pg.assert_not_called();stop.assert_not_called()

    def test_oid_mismatch_refuses_drop(self):
        name='jumpbugi_parry_clone_'+'a'*32
        with patch.object(deploy,'pg',return_value='999') as pg,patch.object(deploy,'stop_clone_api'):
            with self.assertRaises(RuntimeError):deploy.cleanup_clone({'database':name,'database_oid':111})
            self.assertEqual(pg.call_count,1)

    def test_generated_clone_identity_checked_before_and_after_drop(self):
        name='jumpbugi_parry_clone_'+'a'*32
        with patch.object(deploy,'pg',side_effect=['111','','0']) as pg,patch.object(deploy,'stop_clone_api'):
            deploy.cleanup_clone({'database':name,'database_oid':111})
            self.assertEqual(pg.call_args_list[1].args,('DROP DATABASE "'+name+'";',))

    def test_reused_process_id_cannot_be_signalled(self):
        with patch.object(deploy,'process_identity',return_value={'start':'new','state':'S','cwd':'/other'}),patch.object(deploy.os,'kill') as kill:
            with self.assertRaises(RuntimeError):deploy.stop_clone_api({'pid':123,'process_start':'old','directory':'/owned'})
            kill.assert_not_called()

    def test_stdin_preamble_compiles_without_running(self):
        body=(ROOT/'tools/apply_parry_backend.py').read_text()
        compile('PAYLOAD_B64="fixture"\nHELPER_SOURCE_B64="fixture"\n'+body,'<approved-deployer>','exec')


if __name__=='__main__':unittest.main()
