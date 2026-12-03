"""Inspect the approved role and plan denied statements without executing writes.

Run through SSH stdin as root. psql uses the existing local postgres peer login.
No password, credential table row, game row or raw error is printed.
"""
import json
import re
import subprocess
import sys

ROLE = 'jumpbugi_analytics_ro'


def query(sql):
    return subprocess.run(['sudo', '-n', '-u', 'postgres', 'psql', '-X', '-q', '-A', '-t',
                           '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', 'jumpbugi', '-c', sql],
                          capture_output=True, text=True, timeout=20)


def main():
    result = query("SELECT json_build_object('role', rolname, 'can_login', rolcanlogin, "
                   "'superuser', rolsuper, 'create_role', rolcreaterole, 'create_db', rolcreatedb, "
                   "'replication', rolreplication, 'bypass_rls', rolbypassrls, 'connection_limit', rolconnlimit, "
                   "'settings', rolconfig) FROM pg_roles WHERE rolname='jumpbugi_analytics_ro'")
    if result.returncode or not result.stdout.strip():
        raise RuntimeError('Role inspection unavailable')
    report = {'role': json.loads(result.stdout), 'password_accessed': False, 'writes_executed': False}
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
        "FROM (VALUES ('public.players'),('public.runs'),('public.player_credentials'),('public.run_starts')) t(name)))")
    if privileges.returncode:
        raise RuntimeError('Privilege inspection unavailable')
    report['privileges'] = json.loads(privileges.stdout)
    selected = query("BEGIN READ ONLY; SET LOCAL ROLE jumpbugi_analytics_ro; "
                     "SELECT json_build_object('database',current_database(),'user',current_user,"
                     "'players',(SELECT COUNT(*) FROM public.players),'runs',(SELECT COUNT(*) FROM public.runs),"
                     "'best_score',(SELECT MAX(score) FROM public.runs)); ROLLBACK;")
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
    for name, statement in plans.items():
        planned = query('BEGIN READ WRITE; SET LOCAL ROLE ' + ROLE + '; EXPLAIN (COSTS OFF) ' + statement + '; ROLLBACK;')
        match = re.search(r'ERROR:\s+([0-9A-Z]{5}):', planned.stderr)
        report['denied_plans'][name] = {'sqlstate': match.group(1) if match else None,
                                       'permission_denied': planned.returncode != 0 and bool(match) and match.group(1) == '42501'}
    role = report['role']
    permissions = report['privileges']
    tables_ok = all(table['select'] == (table['name'] in {'public.players','public.runs'})
                    and not any(table[key] for key in ('insert','update','delete','truncate','trigger'))
                    for table in permissions['tables'])
    report['passed'] = (permissions['connect'] and permissions['schema_usage'] and not permissions['create_schema']
        and not permissions['create_in_public'] and permissions['memberships'] == 0 and permissions['owned_relations'] == 0
        and permissions['owned_schemas'] == 0 and permissions['owned_databases'] == 0
        and not any(role[key] for key in ('superuser','create_role','create_db','replication','bypass_rls'))
        and tables_ok and all(result['permission_denied'] for result in report['denied_plans'].values()))
    report['temporary_inherited_from_public_approved'] = permissions['temporary']
    print(json.dumps(report, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(json.dumps({'passed': False, 'error_type': type(error).__name__, 'writes_executed': False}))
        sys.exit(1)
