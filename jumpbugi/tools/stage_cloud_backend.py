"""Run public API candidate on loopback with a uniquely owned test schema.

Uses the existing private LOCAL Windows PostgreSQL config, never the Oracle DB.
A stop file provides graceful shutdown even from a piped Windows tool session.
Forced process termination can leave a schema: inspect its exact name first.
"""
import json
import os
from pathlib import Path
import re
import sys
from threading import Event, Thread
from uuid import uuid4

PROJECT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT))

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
import uvicorn
from server.local import configuration, connection_info
from server.main import create_app


def main():
    base = connection_info(configuration())
    stop_file = PROJECT / f"output/cloud-stage-{os.getpid()}.stop"
    if stop_file.exists():
        raise RuntimeError("A stale stop file exists; inspect it before starting.")
    schema = "jumpbugi_cloud_stage_" + uuid4().hex
    with psycopg.connect(base, autocommit=True) as connection:
        connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
    try:
        url = make_conninfo(base, options=f"-c search_path={schema}")
        app = create_app(url, public_mode=True, allowed_origins=["https://gusdnrdl11.github.io"])
        print("Staged public API: 127.0.0.1:8001; temporary local PostgreSQL schema.", flush=True)
        print(f"For graceful shutdown create: {stop_file}", flush=True)
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=8001,
                                             proxy_headers=False, access_log=False))
        finished = Event()

        def watch_stop_file():
            while not finished.wait(0.2):
                if stop_file.exists():
                    server.should_exit = True
                    return

        Thread(target=watch_stop_file, daemon=True).start()
        try:
            server.run()
        finally:
            finished.set()
    finally:
        # The name is generated above; no arbitrary schema can be cleaned up.
        if not re.fullmatch(r"jumpbugi_cloud_stage_[0-9a-f]{32}", schema):
            raise RuntimeError("Unexpected staging schema; refusing cleanup.")
        with psycopg.connect(base, autocommit=True) as connection:
            try:
                # Fully qualify the owned table: never fall back to public.runs.
                exists = connection.execute("SELECT to_regclass(%s)", (schema + ".runs",)).fetchone()[0]
                rows = connection.execute(sql.SQL(
                    "SELECT player_id::text, run_id::text, nickname, score, survival_time "
                    "FROM {}.runs ORDER BY player_id, run_id"
                ).format(sql.Identifier(schema))).fetchall() if exists else []
                evidence = {"environment": "isolated LOCAL PostgreSQL, not Oracle", "runs": [
                    dict(zip(("player_id", "run_id", "nickname", "score", "survival_time"), row))
                    for row in rows]}
                destination = PROJECT / f"output/{schema}-database.json"
                destination.parent.mkdir(exist_ok=True)
                destination.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            finally:
                connection.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
                stop_file.unlink(missing_ok=True)
                print("Staging schema removed.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Driver errors can include private connection information.
        print(f"Staged API could not finish: {type(error).__name__}.", file=sys.stderr)
        sys.exit(1)
