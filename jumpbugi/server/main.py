"""PostgreSQL game API; public mode adds browser credentials and abuse bounds."""
from collections import OrderedDict, deque
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta
import hashlib
import hmac
import math
import os
from pathlib import Path
import re
import shutil
from threading import Lock
import time
from typing import Annotated, Callable, Literal
from unicodedata import category
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
import psycopg
from psycopg.rows import dict_row
from pydantic import (
    AwareDatetime, BaseModel, ConfigDict, Field, StrictInt, StringConstraints,
    field_validator,
)


SERVER_DIR = Path(__file__).resolve().parent
Nickname = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=12)]
HistoricalNickname = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Version = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
UNAVAILABLE = "Local database is unavailable."
MAX_BODY_BYTES = 4096
MAX_RUN_AGE = timedelta(days=7)
API_VERSION = "0.2.0"
OFFLINE_CAPABILITY = "offline_analysis_v1"
PARRY_CAPABILITY = "parry_scoring_v1"
# Keep the old game contract unchanged; the new rule can award at most twenty
# points per handled obstacle, without awarding the ten-point pass bonus too.
GAME_BONUS_LIMITS = {"0.1.0": 10, "0.2.0": 20}
MIN_OFFLINE_FREE_BYTES = 1_000_000_000
OBSTACLES = frozenset({
    "hsucat.png", "chicken.png", "sj.png", "hsucat_run.png", "hsucat_crouch.png",
    "hsucat_book.png", "chicken_white_ground", "chicken_brown_ground",
    "chicken_white_flying", "chicken_brown_flying", "sj_run.png", "sj_pair",
    "sj_triple", "sj_burrow", "sj_escape",
})


def public_origins(value: str) -> list[str]:
    origins = list(dict.fromkeys(part.strip() for part in value.split(",") if part.strip()))
    if not origins:
        raise ValueError("Public mode requires explicit HTTPS origins.")
    for origin in origins:
        parsed = urlsplit(origin)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
                or parsed.path or parsed.query or parsed.fragment or "*" in origin):
            raise ValueError("CORS origins must be exact HTTPS origins without paths.")
        # Accessing port also validates malformed/out-of-range ports.
        parsed.port
    return origins


class PublicBoundary:
    """Bound API work before JSON parsing. Nginx supplies the outer network limits.

    Limits are per process (deploy one worker). Buckets have bounded memory and
    use peer IP only; never trust an arbitrary X-Forwarded-For header here.
    """

    def __init__(self, app, *, origins, clock=time.monotonic):
        self.app, self.origins, self.clock = app, frozenset(origins), clock
        self.buckets = OrderedDict()
        self.lock = Lock()

    def permitted(self, peer, group, maximum):
        now = self.clock()
        key = (peer, group)
        with self.lock:
            # Drop idle buckets, while retaining active buckets under load.
            for old_key in list(self.buckets):
                if not self.buckets[old_key] or self.buckets[old_key][-1] <= now - 60:
                    del self.buckets[old_key]
            if key not in self.buckets:
                if len(self.buckets) >= 4096:
                    return False
                self.buckets[key] = deque()
            events = self.buckets[key]
            while events and events[0] <= now - 60:
                events.popleft()
            if len(events) >= maximum:
                return False
            events.append(now)
            return True

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        headers = {key.lower(): value for key, value in scope["headers"]}

        async def reject(status, detail, extra=None):
            response = JSONResponse({"detail": detail}, status_code=status, headers=extra)
            await response(scope, receive, send)

        origin = headers.get(b"origin")
        if origin is not None and origin.decode("latin-1") not in self.origins:
            return await reject(403, "Origin is not allowed.")
        peer = (scope.get("client") or ("unknown", 0))[0]
        method = scope["method"]
        path = scope["path"]
        if not self.permitted(peer, "all", 180) or not self.permitted("*", "global", 1200):
            return await reject(429, "Too many requests.", {"Retry-After": "60"})
        if method == "POST":
            group, maximum = ("registration", 12) if path == "/api/players" else ("writes", 60)
            if not self.permitted(peer, group, maximum):
                return await reject(429, "Too many requests.", {"Retry-After": "60"})
            if headers.get(b"content-type", b"").split(b";", 1)[0].strip().lower() != b"application/json":
                return await reject(415, "Content-Type must be application/json.")
        if len(scope.get("query_string", b"")) > 1024:
            return await reject(414, "Query is too long.")
        length = headers.get(b"content-length")
        if length is not None:
            try:
                size = int(length)
            except ValueError:
                return await reject(400, "Invalid Content-Length.")
            if size < 0:
                return await reject(400, "Invalid Content-Length.")
            if size > MAX_BODY_BYTES:
                return await reject(413, "Request body is too large.")
        # Count actual bytes as well, including bodies with chunked transfer.
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body.extend(message.get("body", b""))
            if len(body) > MAX_BODY_BYTES:
                return await reject(413, "Request body is too large.")
            if not message.get("more_body", False):
                break
        delivered = False

        async def buffered_receive():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        async def secure_send(message):
            if message["type"] == "http.response.start":
                message.setdefault("headers", []).extend([
                    (b"cache-control", b"no-store"), (b"x-content-type-options", b"nosniff"),
                ])
            await send(message)

        await self.app(scope, buffered_receive, secure_send)


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    @field_validator("*")
    @classmethod
    def reject_null_characters(cls, value):
        if isinstance(value, str) and ("\x00" in value or any(category(char) == "Cs" for char in value)):
            raise ValueError("Null characters and invalid Unicode surrogates are not allowed.")
        return value


class PlayerInput(InputModel):
    player_id: UUID
    nickname: Nickname

    @field_validator("nickname", mode="before")
    @classmethod
    def reject_invisible_nickname_characters(cls, value):
        if isinstance(value, str) and any(category(char) in {"Cc", "Cf", "Cs", "Zl", "Zp"} for char in value):
            raise ValueError("Nickname cannot contain control, format, or line separator characters.")
        return value


class RunStartInput(InputModel):
    player_id: UUID
    run_id: UUID


class RunInput(InputModel):
    player_id: UUID
    # Runs preserve their submitted nickname, including older queued results.
    # Updating a player's display name must not change run identity or retries.
    nickname: HistoricalNickname
    run_id: UUID
    score: Annotated[StrictInt, Field(ge=0, le=9_007_199_254_740_991)]
    survival_time: Annotated[float, Field(ge=0, le=315_360_000)]
    game_version: Version
    played_at: AwareDatetime
    death_obstacle: Annotated[str | None, Field(max_length=100)] = None
    max_speed: Annotated[float, Field(ge=0, le=1_000_000)] = 1
    device_type: Literal["desktop", "mobile"] = "desktop"

    @field_validator("survival_time", "max_speed", mode="before")
    @classmethod
    def require_json_number(cls, value):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("A finite JSON number is required.")
        return value

    @field_validator("played_at", mode="before")
    @classmethod
    def require_timestamp_string(cls, value):
        if not isinstance(value, str) or len(value) > 100:
            raise ValueError("An ISO timestamp with a timezone is required.")
        return value


class OfflineRunInput(RunInput):
    collection_mode: Literal["offline_unverified"]


def validate_public_run(run: RunInput, now: datetime):
    """Reject impossible aggregates; this deliberately is not a game replay verifier."""
    elapsed = run.survival_time
    seconds = math.floor(elapsed + 1e-9)
    bonus = run.score - seconds
    slot = math.floor((elapsed + 1e-9) / 25)
    speed = min(1.75, 1.07 ** min(slot, 7) * 1.002 ** min(max(slot - 7, 0), 8))
    bonus_limit = GAME_BONUS_LIMITS.get(run.game_version)
    if (elapsed > 21600 or bonus_limit is None or run.death_obstacle not in OBSTACLES
            or abs(run.max_speed - speed) > 0.000001 or bonus < 0 or bonus % 10
            or bonus > bonus_limit * math.ceil(elapsed * 4)):
        raise HTTPException(422, "Result is outside the supported game bounds.")
    if run.played_at > now + timedelta(minutes=5) or run.played_at < now - MAX_RUN_AGE:
        raise HTTPException(422, "Result timestamp is outside the seven-day submission window.")


def create_app(database_url: str | None = None, *, public_mode: bool | None = None,
               allowed_origins: list[str] | None = None,
               offline_analysis_enabled: bool | None = None,
               offline_disk_free: Callable[[], int] | None = None) -> FastAPI:
    public = os.environ.get("JUMPBUGI_PUBLIC", "0") == "1" if public_mode is None else public_mode
    origins = public_origins(",".join(allowed_origins) if allowed_origins is not None
                             else os.environ.get("JUMPBUGI_ALLOWED_ORIGINS", "")) if public else []
    url = os.environ.get("DATABASE_URL") if database_url is None else database_url
    offline_enabled = (os.environ.get("JUMPBUGI_OFFLINE_ANALYSIS", "1") == "1"
                       if offline_analysis_enabled is None else offline_analysis_enabled)
    disk_free = offline_disk_free or (lambda: shutil.disk_usage("/").free)
    schema = (SERVER_DIR / "schema.sql").read_text(encoding="utf-8")
    initialized = False

    @contextmanager
    def database():
        nonlocal initialized
        if not url:
            raise HTTPException(503, UNAVAILABLE)
        try:
            # Each request owns its connection: commit on success, rollback on error,
            # and always close. No connection or transaction is shared by requests.
            with psycopg.connect(url, row_factory=dict_row, connect_timeout=3) as connection:
                connection.execute("SET LOCAL statement_timeout = '5s'")
                connection.execute("SET LOCAL lock_timeout = '3s'")
                if not initialized:
                    connection.execute(schema, prepare=False)
                yield connection
            initialized = True
        except psycopg.Error:
            # Keep credentials, DSNs and database internals out of HTTP responses.
            raise HTTPException(503, UNAVAILABLE) from None

    @asynccontextmanager
    async def lifespan(app):
        try:
            with database() as connection:
                connection.execute("SELECT 1")
        except HTTPException:
            # Static files remain available; API requests check the DB and return 503.
            pass
        yield

    app = FastAPI(title="Jump Bugi API", version=API_VERSION, lifespan=lifespan,
                  docs_url=None if public else "/docs", redoc_url=None if public else "/redoc",
                  openapi_url=None if public else "/openapi.json", redirect_slashes=not public)
    if public:
        app.add_middleware(PublicBoundary, origins=origins)
        # Add CORS last so allowed origins can read errors from the boundary too.
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                           allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"],
                           expose_headers=["Retry-After"], max_age=600)

    def credential(request: Request) -> str:
        authorization = request.headers.get("authorization", "")
        if not re.fullmatch(r"Bearer [0-9a-f]{64}", authorization):
            raise HTTPException(401, "A browser credential is required.", headers={"WWW-Authenticate": "Bearer"})
        return hashlib.sha256(authorization[7:].encode("ascii")).hexdigest()

    def authorize(connection, player_id, request):
        if not public:
            return
        digest = credential(request)
        owner = connection.execute(
            "SELECT token_hash FROM player_credentials WHERE player_id = %s", (player_id,),
        ).fetchone()
        if owner is None:
            # Existing data has no ownership proof. Never allow a first public
            # request to claim historical UUIDs that appear on the leaderboard.
            raise HTTPException(403, "This player has no public browser credential.")
        if not hmac.compare_digest(owner["token_hash"], digest):
            raise HTTPException(401, "Browser credential does not match this player.",
                                headers={"WWW-Authenticate": "Bearer"})

    def reserve_route(player_id, run_id, mode, request):
        """Commit an authenticated immutable route before result validation.

        This separate transaction intentionally survives a later HTTPException.
        The UUID primary key serializes both ingestion routes and all retries.
        """
        with database() as connection:
            authorize(connection, player_id, request)
            for table in ("runs", "run_starts"):
                # table is a fixed literal from this tuple, never request input.
                row = connection.execute(
                    f"SELECT player_id FROM {table} WHERE run_id = %s", (run_id,),
                ).fetchone()
                if row is not None and (mode != "online" or row["player_id"] != player_id):
                    raise HTTPException(409, "Run ID already belongs to a different collection route.")
            connection.execute(
                "INSERT INTO run_ingest_registry (run_id, player_id, collection_mode) "
                # Cover both the PK and the composite FK-target unique index;
                # simultaneous identical reservations may conflict with either.
                "VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                (run_id, player_id, mode),
            )
            row = connection.execute(
                "SELECT player_id, collection_mode FROM run_ingest_registry WHERE run_id = %s FOR UPDATE",
                (run_id,),
            ).fetchone()
            if row is None or row["player_id"] != player_id or row["collection_mode"] != mode:
                raise HTTPException(409, "Run ID already belongs to a different collection route.")

    def reserve_invalid_online(request, body):
        # Malformed inputs must not let a known, owned online UUID later switch
        # to offline. Unidentifiable or unauthenticated junk creates no DB rows.
        if not public or request.url.path not in {"/api/runs", "/api/run-start"} or not isinstance(body, dict):
            return
        if request.url.path == "/api/runs" and body.get("collection_mode") == "offline_unverified":
            return
        try:
            credential(request)
            player_id = UUID(body["player_id"]) if isinstance(body.get("player_id"), str) else None
            run_id = UUID(body["run_id"]) if isinstance(body.get("run_id"), str) else None
            if player_id is None or run_id is None:
                return
        except (HTTPException, KeyError, ValueError):
            return
        reserve_route(player_id, run_id, "online", request)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        try:
            await run_in_threadpool(reserve_invalid_online, request, exc.body)
        except HTTPException as error:
            if error.status_code not in {401, 403}:
                # Fail closed when an authenticated reservation cannot be made;
                # do not report a terminal validation result without its guard.
                return JSONResponse(status_code=error.status_code, content={"detail": error.detail},
                                    headers=error.headers)
        # JSONResponse cannot encode NaN/Infinity even when they occur in rejected
        # input. Report locations and messages without echoing untrusted values.
        return JSONResponse(status_code=422, content={"detail": [
            {"type": error["type"], "loc": list(error["loc"]), "msg": error["msg"]}
            for error in exc.errors()
        ]})

    @app.get("/api/health")
    def health():
        with database() as connection:
            connection.execute("SELECT 1").fetchone()
        return {"status": "ok", "database": "ok", **({"mode": "public"} if public else {}),
                "api_version": API_VERSION,
                "supported_game_versions": list(GAME_BONUS_LIMITS),
                "capabilities": ([OFFLINE_CAPABILITY] if public and offline_enabled else [])
                                + [PARRY_CAPABILITY]}

    @app.post("/api/players", status_code=201)
    def register_player(player: PlayerInput, response: Response, request: Request):
        digest = credential(request) if public else None
        with database() as connection:
            row = connection.execute(
                "INSERT INTO players (player_id, nickname) VALUES (%s, %s) "
                "ON CONFLICT (player_id) DO NOTHING RETURNING *",
                (player.player_id, player.nickname),
            ).fetchone()
            if row is None:
                authorize(connection, player.player_id, request)
                row = connection.execute(
                    "UPDATE players SET nickname = %s WHERE player_id = %s RETURNING *",
                    (player.nickname, player.player_id),
                ).fetchone()
                response.status_code = 200
            elif public:
                connection.execute(
                    "INSERT INTO player_credentials (player_id, token_hash) VALUES (%s, %s)",
                    (player.player_id, digest),
                )
        return row

    @app.post("/api/run-start", status_code=201)
    def start_run(start: RunStartInput, response: Response, request: Request):
        if not public:
            raise HTTPException(404, "Not found.")
        reserve_route(start.player_id, start.run_id, "online", request)
        with database() as connection:
            authorize(connection, start.player_id, request)
            row = connection.execute(
                "INSERT INTO run_starts (run_id, player_id) VALUES (%s, %s) "
                "ON CONFLICT (run_id) DO NOTHING RETURNING run_id, player_id, started_at",
                (start.run_id, start.player_id),
            ).fetchone()
            if row is None:
                row = connection.execute(
                    "SELECT run_id, player_id, started_at FROM run_starts WHERE run_id = %s",
                    (start.run_id,),
                ).fetchone()
                if row is None or row["player_id"] != start.player_id:
                    raise HTTPException(409, "Run ID already belongs to a different start.")
                response.status_code = 200
        return {"run_id": row["run_id"], "started_at": row["started_at"]}

    @app.post("/api/runs", status_code=201)
    def record_run(run: RunInput | OfflineRunInput, response: Response, request: Request):
        if isinstance(run, OfflineRunInput):
            return record_offline_run(run, response, request)
        values = run.model_dump()
        if public:
            reserve_route(run.player_id, run.run_id, "online", request)
        with database() as connection:
            authorize(connection, run.player_id, request)
            existing = connection.execute(
                "SELECT * FROM runs WHERE run_id = %s", (run.run_id,),
            ).fetchone()
            if existing is None:
                if public:
                    # Use database time, the same clock that issued the start.
                    now = connection.execute("SELECT clock_timestamp() AS now").fetchone()["now"]
                    validate_public_run(run, now)
                    start = connection.execute(
                        "SELECT started_at FROM run_starts WHERE run_id = %s AND player_id = %s",
                        (run.run_id, run.player_id),
                    ).fetchone()
                    if start is None or start["started_at"] < now - MAX_RUN_AGE:
                        raise HTTPException(422, "A valid server run start is required.")
                    if run.survival_time > (now - start["started_at"]).total_seconds() + 5:
                        raise HTTPException(422, "Survival time exceeds server elapsed time.")
                elif run.game_version == "0.2.0":
                    # Preserve the legacy permissive local-development contract,
                    # but apply the new parry aggregate rules in both API modes.
                    now = connection.execute("SELECT clock_timestamp() AS now").fetchone()["now"]
                    validate_public_run(run, now)
                player = connection.execute(
                    "SELECT player_id FROM players WHERE player_id = %s", (run.player_id,),
                ).fetchone()
                if player is None:
                    raise HTTPException(404, "Player is not registered.")
                row = connection.execute(
                    "INSERT INTO runs (player_id, nickname, run_id, score, survival_time, "
                    "game_version, played_at, death_obstacle, max_speed, device_type) "
                    "VALUES (%(player_id)s, %(nickname)s, %(run_id)s, %(score)s, "
                    "%(survival_time)s, %(game_version)s, %(played_at)s, "
                    "%(death_obstacle)s, %(max_speed)s, %(device_type)s) "
                    "ON CONFLICT (run_id) DO NOTHING RETURNING *",
                    values,
                ).fetchone()
                if row is not None:
                    if public:
                        connection.execute(
                            "UPDATE run_ingest_registry SET verified_at = clock_timestamp(), "
                            "validation_policy = %s WHERE run_id = %s "
                            "AND player_id = %s AND collection_mode = 'online'",
                            ("public-aggregate-v1" if run.game_version == "0.1.0"
                             else "public-aggregate-parry-v1", run.run_id, run.player_id),
                        )
                    return row
                # Another request may have committed the same ID after the SELECT.
                existing = connection.execute(
                    "SELECT * FROM runs WHERE run_id = %s", (run.run_id,),
                ).fetchone()
            if existing is None or any(existing[key] != value for key, value in values.items()):
                raise HTTPException(409, "Run ID already belongs to a different result.")
            response.status_code = 200
            return existing

    def record_offline_run(run, response, request):
        if not public:
            raise HTTPException(404, "Not found.")
        if not offline_enabled:
            # Safe operational rollback keeps all registry-aware online guards.
            # A pre-feature binary must not run after offline UUIDs are claimed.
            raise HTTPException(503, "Offline analysis collection is temporarily unavailable.")
        values = run.model_dump()
        # A successful stored original must remain acknowledgeable even if new
        # analytics admission is paused for disk pressure. Authenticate first.
        with database() as connection:
            authorize(connection, run.player_id, request)
            existing = connection.execute(
                "SELECT * FROM offline_analysis_runs WHERE run_id = %s", (run.run_id,),
            ).fetchone()
        if existing is not None:
            if any(existing[key] != value for key, value in values.items()):
                raise HTTPException(409, "Run ID already belongs to a different result.")
            response.status_code = 200
            return {**existing, "verification_status": "unverified_offline",
                    "ranking_eligible": False, "prize_eligible": False}

        def require_headroom():
            try:
                free = disk_free()
            except OSError:
                free = -1
            if not isinstance(free, int) or isinstance(free, bool) or free < MIN_OFFLINE_FREE_BYTES:
                raise HTTPException(503, "Offline analysis collection is temporarily unavailable.")

        require_headroom()
        reserve_route(run.player_id, run.run_id, "offline_unverified", request)
        with database() as connection:
            authorize(connection, run.player_id, request)
            existing = connection.execute(
                "SELECT * FROM offline_analysis_runs WHERE run_id = %s", (run.run_id,),
            ).fetchone()
            if existing is None:
                require_headroom()
                now = connection.execute("SELECT clock_timestamp() AS now").fetchone()["now"]
                # Only server start/elapsed proof is unavailable. The same
                # aggregate, version, field and seven-day checks still apply.
                validate_public_run(run, now)
                row = connection.execute(
                    "INSERT INTO offline_analysis_runs (player_id, nickname, run_id, score, survival_time, "
                    "game_version, played_at, death_obstacle, max_speed, device_type, collection_mode) "
                    "VALUES (%(player_id)s, %(nickname)s, %(run_id)s, %(score)s, %(survival_time)s, "
                    "%(game_version)s, %(played_at)s, %(death_obstacle)s, %(max_speed)s, "
                    "%(device_type)s, %(collection_mode)s) ON CONFLICT (run_id) DO NOTHING RETURNING *",
                    values,
                ).fetchone()
                if row is not None:
                    return {**row, "verification_status": "unverified_offline",
                            "ranking_eligible": False, "prize_eligible": False}
                existing = connection.execute(
                    "SELECT * FROM offline_analysis_runs WHERE run_id = %s", (run.run_id,),
                ).fetchone()
            if existing is None or any(existing[key] != value for key, value in values.items()):
                raise HTTPException(409, "Run ID already belongs to a different result.")
            response.status_code = 200
            return {**existing, "verification_status": "unverified_offline",
                    "ranking_eligible": False, "prize_eligible": False}

    @app.get("/api/runs")
    def list_runs(player_id: UUID, request: Request, limit: Annotated[int, Query(ge=1, le=50)] = 50):
        with database() as connection:
            authorize(connection, player_id, request)
            rows = connection.execute(
                "SELECT * FROM runs WHERE player_id = %s "
                "ORDER BY played_at DESC, run_id ASC LIMIT %s", (player_id, limit),
            ).fetchall()
        return {"items": rows}

    @app.get("/api/leaderboard")
    def leaderboard(limit: Annotated[int, Query(ge=1, le=100)] = 5):
        with database() as connection:
            rows = connection.execute(
                "SELECT best_runs.run_id, best_runs.player_id, players.nickname, "
                "best_runs.score, best_runs.survival_time, best_runs.game_version, "
                "best_runs.played_at, best_runs.death_obstacle, best_runs.max_speed, "
                "best_runs.device_type, best_runs.received_at "
                "FROM (SELECT DISTINCT ON (player_id) * FROM runs "
                "ORDER BY player_id, score DESC, survival_time DESC, played_at ASC, run_id ASC) "
                "AS best_runs JOIN players ON players.player_id = best_runs.player_id "
                "ORDER BY best_runs.score DESC, best_runs.survival_time DESC, "
                "best_runs.played_at ASC, best_runs.run_id ASC "
                "LIMIT %s", (limit,),
            ).fetchall()
        return {"items": rows}

    # API routes must precede this catch-all mount. GitHub Pages continues to serve
    # the same web directory independently without a Python runtime.
    if not public:
        app.mount("/", StaticFiles(directory=SERVER_DIR.parent / "web", html=True), name="web")
    return app


app = create_app()
