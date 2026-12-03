"""Read-only preflight for a dedicated analytics role; never prints passwords/rows.

Run through approved SSH stdin with the existing app venv. No role, privilege,
schema, firewall, PostgreSQL configuration or service state is changed.
"""
import json
from pathlib import Path
import shlex
import sys
import psycopg
from psycopg.rows import dict_row


def main():
    environment = {}
    for line in Path('/etc/jumpbugi/backend.env').read_text().splitlines():
        key, separator, value = line.partition('=')
        if separator and key.strip() == 'DATABASE_URL':
            environment['DATABASE_URL'] = shlex.split(value, comments=True)[0]
    with psycopg.connect(environment['DATABASE_URL'], row_factory=dict_row, connect_timeout=5,
            options='-c default_transaction_read_only=on -c statement_timeout=5000 -c lock_timeout=2000') as conn:
        conn.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
        report = {'read_only': True, 'identity': conn.execute(
            'SELECT current_database() AS database, current_user AS application_role, '
            'inet_server_addr()::text AS address, inet_server_port() AS port, version() AS version').fetchone()}
        report['settings'] = {key: conn.execute('SELECT current_setting(%s) AS value', (key,)).fetchone()['value']
                              for key in ('listen_addresses', 'port', 'transaction_read_only', 'password_encryption',
                                          'log_statement', 'log_min_duration_statement')}
        report['database_public_privileges'] = conn.execute(
            "SELECT a.privilege_type FROM pg_database d, LATERAL aclexplode(COALESCE(d.datacl, acldefault('d', d.datdba))) a "
            'WHERE d.datname=current_database() AND a.grantee=0 ORDER BY a.privilege_type').fetchall()
        report['public_schema_privileges'] = conn.execute(
            "SELECT a.privilege_type FROM pg_namespace n, LATERAL aclexplode(COALESCE(n.nspacl, acldefault('n', n.nspowner))) a "
            "WHERE n.nspname='public' AND a.grantee=0 ORDER BY a.privilege_type").fetchall()
        report['analytics_role'] = conn.execute(
            'SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit '
            'FROM pg_roles WHERE rolname=%s', ('jumpbugi_analytics_ro',)).fetchone()
        report['tables'] = conn.execute(
            'SELECT table_name, column_name, data_type FROM information_schema.columns '
            "WHERE table_schema='public' AND table_name IN ('players','runs','player_credentials','run_starts') "
            'ORDER BY table_name, ordinal_position').fetchall()
        report['public_table_create'] = conn.execute(
            "SELECT has_schema_privilege('public', 'CREATE') AS app_schema_create, "
            "has_database_privilege(current_database(),'CREATE') AS app_database_create, "
            "has_database_privilege(current_database(),'TEMP') AS app_temporary").fetchone()
        report['app_table_privileges'] = conn.execute(
            "SELECT t.name, has_table_privilege(t.name,'SELECT') AS select, has_table_privilege(t.name,'INSERT') AS insert, "
            "has_table_privilege(t.name,'UPDATE') AS update, has_table_privilege(t.name,'DELETE') AS delete "
            "FROM (VALUES ('public.players'),('public.runs'),('public.player_credentials'),('public.run_starts')) t(name)").fetchall()
        report['public_user_functions'] = conn.execute(
            "SELECT p.proname, p.prosecdef AS security_definer, pg_get_userbyid(p.proowner) AS owner, "
            "EXISTS (SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f',p.proowner))) a "
            "WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute "
            "FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'").fetchall()
        report['counts'] = conn.execute('SELECT (SELECT COUNT(*) FROM public.players) AS players, '
            '(SELECT COUNT(*) FROM public.runs) AS runs, (SELECT COUNT(*) FROM public.player_credentials) AS credentials, '
            '(SELECT COUNT(*) FROM public.run_starts) AS run_starts').fetchone()
        report['range'] = conn.execute('SELECT MIN(received_at) AS first_received_at, MAX(received_at) AS last_received_at, '
                                      'MAX(score) AS best_score FROM public.runs').fetchone()
    print(json.dumps(report, default=str, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'read_only': True, 'failed': True, 'error_type': type(error).__name__}))
        sys.exit(1)
