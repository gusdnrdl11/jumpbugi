"""Inspect the approved role and plan denied statements without executing writes.

Run through SSH stdin as root. psql uses the existing local postgres peer login.
No password, credential table row, game row or raw error is printed.
"""
import argparse
import json
import re
import subprocess
import sys

ROLE = 'jumpbugi_analytics_ro'
BASE_RELATIONS = ('public.players', 'public.runs', 'public.player_credentials', 'public.run_starts')
ANALYSIS_RELATIONS = ('public.offline_analysis_runs', 'public.run_ingest_registry', 'public.play_analysis')


def query(sql):
    return subprocess.run(['sudo', '-n', '-u', 'postgres', 'psql', '-X', '-q', '-A', '-t',
                           '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', 'jumpbugi', '-c', sql],
                          capture_output=True, text=True, timeout=20)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--require-analysis', action='store_true',
                        help='Fail unless the complete offline-analysis migration and view are present')
    arguments = parser.parse_args()
    result = query("SELECT json_build_object('role', rolname, 'can_login', rolcanlogin, "
                   "'superuser', rolsuper, 'create_role', rolcreaterole, 'create_db', rolcreatedb, "
                   "'replication', rolreplication, 'bypass_rls', rolbypassrls, 'inherit',rolinherit,'connection_limit', rolconnlimit, "
                   "'settings', rolconfig) FROM pg_roles WHERE rolname='jumpbugi_analytics_ro'")
    if result.returncode or not result.stdout.strip():
        raise RuntimeError('Role inspection unavailable')
    report = {'role': json.loads(result.stdout), 'password_accessed': False, 'writes_executed': False}
    existing = query("SELECT COALESCE(json_agg(name), '[]'::json) FROM "
        "(VALUES ('public.offline_analysis_runs'),('public.run_ingest_registry'),('public.play_analysis')) t(name) "
        "WHERE to_regclass(name) IS NOT NULL")
    if existing.returncode:
        raise RuntimeError('Analysis object inspection unavailable')
    found = set(json.loads(existing.stdout))
    analysis_present = found == set(ANALYSIS_RELATIONS)
    report['analysis_objects'] = {'present': sorted(found), 'complete': analysis_present,
                                  'required': arguments.require_analysis}
    if (found and not analysis_present) or (arguments.require_analysis and not analysis_present):
        raise RuntimeError('Complete offline-analysis migration unavailable')
    relations = BASE_RELATIONS + (ANALYSIS_RELATIONS if analysis_present else ())
    # Names are fixed constants, never supplied by callers or the database.
    relation_values = ','.join("('" + name + "')" for name in relations)
    privileges = query("SELECT json_build_object("
        "'connect',has_database_privilege('jumpbugi_analytics_ro','jumpbugi','CONNECT'),"
        "'create_schema',has_database_privilege('jumpbugi_analytics_ro','jumpbugi','CREATE'),"
        "'temporary',has_database_privilege('jumpbugi_analytics_ro','jumpbugi','TEMP'),"
        "'schema_usage',has_schema_privilege('jumpbugi_analytics_ro','public','USAGE'),"
        "'create_in_public',has_schema_privilege('jumpbugi_analytics_ro','public','CREATE'),"
        "'memberships',(SELECT count(*) FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='jumpbugi_analytics_ro')),"
        "'owned_relations',(SELECT count(*) FROM pg_class WHERE relowner=(SELECT oid FROM pg_roles WHERE rolname='jumpbugi_analytics_ro')),"
        "'owned_schemas',(SELECT count(*) FROM pg_namespace WHERE nspowner=(SELECT oid FROM pg_roles WHERE rolname='jumpbugi_analytics_ro')),"
        "'owned_databases',(SELECT count(*) FROM pg_database WHERE datdba=(SELECT oid FROM pg_roles WHERE rolname='jumpbugi_analytics_ro')),"
        "'tables',(SELECT json_agg(json_build_object('name',t.name,"
        "'select',has_table_privilege('jumpbugi_analytics_ro',t.name,'SELECT'),"
        "'insert',has_table_privilege('jumpbugi_analytics_ro',t.name,'INSERT') OR has_any_column_privilege('jumpbugi_analytics_ro',t.name,'INSERT'),"
        "'update',has_table_privilege('jumpbugi_analytics_ro',t.name,'UPDATE') OR has_any_column_privilege('jumpbugi_analytics_ro',t.name,'UPDATE'),"
        "'delete',has_table_privilege('jumpbugi_analytics_ro',t.name,'DELETE'),"
        "'truncate',has_table_privilege('jumpbugi_analytics_ro',t.name,'TRUNCATE'),"
        "'trigger',has_table_privilege('jumpbugi_analytics_ro',t.name,'TRIGGER'))) "
        "FROM (VALUES " + relation_values + ") t(name)))")
    if privileges.returncode:
        raise RuntimeError('Privilege inspection unavailable')
    report['privileges'] = json.loads(privileges.stdout)
    analysis_select = (
        ",'analysis_records',(SELECT COUNT(*) FROM public.play_analysis),"
        "'ranked_analysis_records',(SELECT COUNT(*) FROM public.play_analysis WHERE ranking_eligible),"
        "'analysis_statuses',(SELECT COALESCE(json_object_agg(verification_status,records),'{}'::json) "
        "FROM (SELECT verification_status,COUNT(*) AS records FROM public.play_analysis GROUP BY verification_status) counts),"
        "'analysis_eligibility_violations',(SELECT COUNT(*) FROM public.play_analysis "
        "WHERE (verification_status='unverified_offline' "
        "AND (collection_mode IS DISTINCT FROM 'offline_unverified' "
        "OR ranking_eligible IS DISTINCT FROM false OR prize_eligible IS DISTINCT FROM false)) "
        "OR (verification_status IN ('verified_online','ranked_legacy') "
        "AND (collection_mode IS DISTINCT FROM 'online' OR ranking_eligible IS DISTINCT FROM true OR prize_eligible IS NOT NULL)) "
        "OR verification_status IS NULL OR verification_status NOT IN ('verified_online','ranked_legacy','unverified_offline'))"
        if analysis_present else '')
    selected = query("BEGIN READ ONLY; SET LOCAL ROLE jumpbugi_analytics_ro; "
                     "SELECT json_build_object('database',current_database(),'user',current_user,"
                     "'players',(SELECT COUNT(*) FROM public.players),'runs',(SELECT COUNT(*) FROM public.runs),"
                     "'best_score',(SELECT MAX(score) FROM public.runs)" + analysis_select + "); ROLLBACK;")
    if selected.returncode:
        raise RuntimeError('Read-only SELECT unavailable')
    report['select'] = json.loads(selected.stdout)
    report['denied_plans'] = {}
    plans = {
        'insert': 'INSERT INTO public.players (player_id,nickname) SELECT player_id,nickname FROM public.players WHERE false',
        'update': 'UPDATE public.runs SET score=score WHERE false',
        'delete': 'DELETE FROM public.runs WHERE false',
        'credential_read': 'SELECT token_hash FROM public.player_credentials',
    }
    if analysis_present:
        plans.update({
            'offline_raw_read': 'SELECT 1 FROM public.offline_analysis_runs',
            'registry_read': 'SELECT 1 FROM public.run_ingest_registry',
            'offline_insert': 'INSERT INTO public.offline_analysis_runs '
                '(run_id,player_id,nickname,score,survival_time,game_version,played_at,death_obstacle,max_speed,device_type) '
                'SELECT run_id,player_id,nickname,score,survival_time,game_version,played_at,death_obstacle,max_speed,device_type '
                'FROM public.runs WHERE false',
            'offline_update': 'UPDATE public.offline_analysis_runs SET score=score WHERE false',
            'offline_delete': 'DELETE FROM public.offline_analysis_runs WHERE false',
        })
    for name, statement in plans.items():
        planned = query('BEGIN READ WRITE; SET LOCAL ROLE ' + ROLE + '; EXPLAIN (COSTS OFF) ' + statement + '; ROLLBACK;')
        match = re.search(r'ERROR:\s+([0-9A-Z]{5}):', planned.stderr)
        report['denied_plans'][name] = {'sqlstate': match.group(1) if match else None,
                                       'permission_denied': planned.returncode != 0 and bool(match) and match.group(1) == '42501'}
    role = report['role']
    permissions = report['privileges']
    readable = {'public.players', 'public.runs'} | ({'public.play_analysis'} if analysis_present else set())
    tables_ok = all(table['select'] == (table['name'] in readable)
                    and not any(table[key] for key in ('insert','update','delete','truncate','trigger'))
                    for table in permissions['tables'])
    report['passed'] = (permissions['connect'] and permissions['schema_usage'] and not permissions['create_schema']
        and not permissions['create_in_public'] and permissions['memberships'] == 0 and permissions['owned_relations'] == 0
        and permissions['owned_schemas'] == 0 and permissions['owned_databases'] == 0
        and not any(role[key] for key in ('superuser','create_role','create_db','replication','bypass_rls','inherit'))
        and role['connection_limit'] == 3
        and tables_ok and all(result['permission_denied'] for result in report['denied_plans'].values())
        and (not analysis_present or (report['select']['analysis_eligibility_violations'] == 0
                                     and report['select']['ranked_analysis_records'] == report['select']['runs'])))
    report['temporary_inherited_from_public_approved'] = permissions['temporary']
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(json.dumps({'passed': False, 'error_type': type(error).__name__, 'writes_executed': False}))
        sys.exit(1)
