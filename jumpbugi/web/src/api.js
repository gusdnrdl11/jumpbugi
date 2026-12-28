export const PENDING_KEY = 'jumpbugi.web.v1.pending';
export const MAX_PENDING_RUNS = 50;
export const CLOUD_PENDING_KEY = 'jumpbugi.web.v1.cloud-pending';
export const CLOUD_API_BASE = 'https://140.83.82.104';
export const CLOUD_ORIGINS = Object.freeze([
  'https://gusdnrdl11.github.io',
]);
const CREDENTIAL_PREFIX = 'jumpbugi.web.v1.api-credential.';
export const RETRY_BASE_MS = 5000;
export const RETRY_MAX_MS = 60000;
export const OFFLINE_ANALYSIS_MODE = 'offline_unverified';
export const OFFLINE_ANALYSIS_CAPABILITY = 'offline_analysis_v1';
export const PARRY_SCORING_CAPABILITY = 'parry_scoring_v1';
export const PARRY_GAME_VERSION = '0.2.0';
const CAPTURE_ORIGINS_FIELD = '__capture_v1';
const supportsParryScoring = health => health?.api_version === '0.2.0'
  && Array.isArray(health.capabilities) && health.capabilities.includes(PARRY_SCORING_CAPABILITY)
  && Array.isArray(health.supported_game_versions) && health.supported_game_versions.includes(PARRY_GAME_VERSION);

const validationReasons = new Map([
  ['Result is outside the supported game bounds.', 'invalid_run'],
  ['A valid server run start is required.', 'missing_start'],
  ['Survival time exceeds server elapsed time.', 'elapsed_time'],
  ['Result timestamp is outside the seven-day submission window.', 'timestamp_window'],
]);
const runFields = ['player_id', 'nickname', 'run_id', 'score', 'survival_time', 'game_version',
  'played_at', 'death_obstacle', 'max_speed', 'device_type'];
const runDefaults = { death_obstacle: null, max_speed: 1, device_type: 'desktop' };
const runValue = (run, key) => run[key] === undefined && Object.hasOwn(runDefaults, key)
  ? runDefaults[key] : run[key];
const sameRun = (expected, saved) => runFields.every(key => key === 'played_at'
  ? Number.isFinite(Date.parse(expected[key])) && Date.parse(expected[key]) === Date.parse(saved[key])
  : runValue(expected, key) === runValue(saved, key));

// Other sites, LAN addresses, file URLs and query parameters cannot choose an API.
export function serverConfiguration(location) {
  if (isLocalServerMode(location)) return { enabled: true, cloud: false, apiBase: '' };
  if (location?.protocol === 'https:' && CLOUD_ORIGINS.includes(location.origin)
      && /^\/jumpbugi(?:\/|$)/.test(location.pathname ?? '')) {
    return { enabled: true, cloud: true, apiBase: CLOUD_API_BASE };
  }
  return { enabled: false, cloud: false, apiBase: '' };
}

export function isLocalServerMode(location) {
  const host = String(location?.hostname ?? '').toLowerCase();
  return ['http:', 'https:'].includes(location?.protocol)
    && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)
    && new URLSearchParams(location?.search ?? '').get('server') === '1';
}

const validLeader = row => row && typeof row.nickname === 'string'
  && Number.isSafeInteger(row.score) && row.score >= 0
  && Number.isFinite(row.survival_time) && row.survival_time >= 0;

export class LocalServerSync {
  constructor({ enabled = false, identity, storage, fetch = globalThis.fetch,
    onChange = () => {}, timeoutMs = 5000, cloud = false, apiBase = '',
    crypto = globalThis.crypto, online = globalThis.navigator?.onLine !== false,
    schedule = globalThis.setTimeout, cancel = globalThis.clearTimeout, now = Date.now,
    logger = globalThis.console } = {}) {
    this.enabled = enabled;
    this.cloud = cloud;
    this.apiBase = apiBase;
    this.crypto = crypto;
    this.pendingKey = cloud ? CLOUD_PENDING_KEY : PENDING_KEY;
    this.statusKey = this.pendingKey + '.status';
    this.captureKey = this.pendingKey + '.capture';
    this.captures = new Map();
    this.captureFailures = new Set();
    this.held = new Map();
    this.online = online;
    this.schedule = schedule.bind(globalThis);
    this.cancel = cancel.bind(globalThis);
    this.now = now;
    this.logger = logger;
    this.retryTimer = null;
    this.retryAttempts = 0;
    this.rateLimitUntil = 0;
    this.retryNeeded = false;
    this.saveIssue = null;
    this.disposed = false;
    this.credential = null;
    this.credentialError = '';
    this.activeRun = null;
    this.runStarts = new Map();
    this.identity = identity;
    // Browser fetch requires the Window/global receiver, not this sync object.
    this.fetch = fetch.bind(globalThis);
    this.onChange = onChange;
    this.timeoutMs = timeoutMs;
    this.state = 'idle';
    this.error = '';
    this.leaderboard = null;
    this.persistent = true;
    this.pending = [];
    this.localOnlyCount = 0;
    this.lastSavedRunId = null;
    this.latestRunId = null;
    this.registeredNickname = null;
    this.inFlight = null;
    this.registrationFlight = null;
    this.storage = null;
    if (!enabled) return;
    try {
      this.storage = storage === undefined ? globalThis.localStorage : storage;
      if (!this.storage) this.persistent = false;
      const saved = JSON.parse(this.storage?.getItem(this.pendingKey) ?? '[]');
      const seen = new Set();
      if (Array.isArray(saved)) this.pending = saved.filter(run => {
        if (!run || run.player_id !== identity.player_id || typeof run.run_id !== 'string'
          || seen.has(run.run_id)) return false;
        seen.add(run.run_id);
        return true;
      });
      const statuses = JSON.parse(this.storage?.getItem(this.statusKey) ?? '{}');
      if (!statuses || typeof statuses !== 'object' || Array.isArray(statuses)) throw new Error('Invalid queue status');
      for (const run of this.pending) {
        const status = statuses[run.run_id];
        if (status && ['rejected', 'review'].includes(status.state)
            && typeof status.reason === 'string' && Number.isInteger(status.status)) {
          this.held.set(run.run_id, { state: status.state, reason: status.reason, status: status.status });
        }
      }
      if (this.cloud) {
        for (const run of this.pending) this.captureFor(run);
      }
      this.latestRunId = this.pending.at(-1)?.run_id ?? null;
    } catch { this.persistent = false; }
    if (this.cloud) {
      const key = CREDENTIAL_PREFIX + encodeURIComponent(apiBase) + '.' + identity.player_id;
      try { this.credential = this.storage?.getItem(key); }
      catch { this.persistent = false; }
      if (!/^[a-f0-9]{64}$/.test(this.credential ?? '')) {
        try {
          const bytes = this.crypto.getRandomValues(new Uint8Array(32));
          this.credential = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
          try { this.storage?.setItem(key, this.credential); }
          catch { this.persistent = false; }
        } catch { this.credentialError = '안전한 서버 식별 정보를 만들 수 없습니다.'; }
      }
    }
  }

  get snapshot() {
    const rejectedCount = this.pending.filter(run => this.held.has(run.run_id)).length;
    return Object.freeze({ enabled: this.enabled, cloud: this.cloud, state: this.state,
      pendingCount: this.pending.length, persistent: this.persistent,
      retryableCount: this.pending.length - rejectedCount, rejectedCount,
      offline: !this.online, retryScheduled: this.retryTimer !== null,
      saveIssue: !this.persistent && this.pending.length ? 'storage' : this.saveIssue,
      localOnlyCount: this.localOnlyCount, lastSavedRunId: this.lastSavedRunId,
      latestRunId: this.latestRunId,
      latestPending: this.pending.some(run => run.run_id === this.latestRunId),
      registeredNickname: this.registeredNickname,
      nicknamePending: this.enabled && this.registeredNickname !== this.identity.nickname,
      error: this.error,
      leaderboard: this.leaderboard?.map(row => ({ ...row })) ?? null });
  }

  notify() { this.onChange(this.snapshot); }

  diagnostic(event, { stage, status, reason, retryInMs } = {}) {
    // No token, identifier, nickname, response body, or gameplay payload in logs.
    try { this.logger?.[status || reason ? 'warn' : 'debug']?.('[점프부기 전송]',
      { event, stage, status, reason, retryInMs, pending: this.pending.length, held: this.held.size }); }
    catch { /* Developer logging must not interrupt local preservation. */ }
  }

  readQueue() {
    const value = JSON.parse(this.storage?.getItem(this.pendingKey) ?? '[]');
    if (!Array.isArray(value)) throw new Error('Invalid pending queue');
    return value;
  }

  readCaptures() {
    const captures = JSON.parse(this.storage?.getItem(this.captureKey) ?? '{}');
    if (!captures || typeof captures !== 'object' || Array.isArray(captures)) throw new Error('Invalid capture metadata');
    return captures;
  }

  validCapture(capture, run) {
    return capture && capture.player_id === run.player_id
      && ['online', OFFLINE_ANALYSIS_MODE].includes(capture.collection_mode);
  }

  captureEntryKey(id) { return this.captureKey + '.run.' + id; }
  captureOriginKey(id) { return this.captureKey + '.origin.' + id; }

  readCaptureItem(key) { return JSON.parse(this.storage?.getItem(key) ?? 'null'); }

  removeCaptureItem(key) {
    if (typeof this.storage?.removeItem === 'function') this.storage.removeItem(key);
    else this.storage?.setItem(key, 'null');
  }

  readCaptureOrigins() {
    const statuses = JSON.parse(this.storage?.getItem(this.statusKey) ?? '{}');
    if (!statuses || typeof statuses !== 'object' || Array.isArray(statuses)) throw new Error('Invalid queue status');
    const provenance = statuses[CAPTURE_ORIGINS_FIELD];
    if (provenance === undefined) return { statuses, known: {} };
    if (!provenance || provenance.version !== 1 || !provenance.known
        || typeof provenance.known !== 'object' || Array.isArray(provenance.known)) throw new Error('Invalid capture provenance');
    return { statuses, known: provenance.known };
  }

  holdCapture(run) {
    this.captureFailures.add(run.run_id);
    if (!this.held.has(run.run_id)) {
      this.held.set(run.run_id, { state: 'rejected', reason: 'capture_unavailable', status: 0 });
    }
    this.persistStatuses();
    this.diagnostic('run_held', { stage: 'capture', reason: 'capture_unavailable' });
    return false;
  }

  captureFor(run) {
    if (!this.cloud) return null;
    try {
      // Per-run keys are authoritative: different tabs writing different UUIDs
      // cannot lose one another's modes through a shared-object read/write race.
      const direct = this.readCaptureItem(this.captureEntryKey(run.run_id));
      const origin = this.readCaptureItem(this.captureOriginKey(run.run_id));
      if (origin !== null && (!origin || origin.version !== 1 || origin.player_id !== run.player_id)) {
        return this.holdCapture(run);
      }
      if (direct !== null) {
        if (!this.validCapture(direct, run)) return this.holdCapture(run);
        this.captures.set(run.run_id, { ...direct });
        return this.captureFailures.has(run.run_id) ? false : direct;
      }
      if (this.captures.has(run.run_id)) return this.captureFailures.has(run.run_id)
        ? false : this.captures.get(run.run_id);
      if (origin !== null) return this.holdCapture(run);
      // Keep unmarked legacy queues compatible. Shared maps are retained as
      // a compatibility mirror, never as the sole provenance of a new round.
      const captures = this.readCaptures();
      const { known } = this.readCaptureOrigins();
      const stored = captures[run.run_id];
      if (known[run.run_id] !== undefined && known[run.run_id] !== run.player_id) return this.holdCapture(run);
      if (stored !== undefined) {
        if (!this.validCapture(stored, run)) return this.holdCapture(run);
        this.captures.set(run.run_id, { ...stored });
      }
      if (this.captureFailures.has(run.run_id)) return false;
      if (known[run.run_id] !== undefined && !this.captures.has(run.run_id)) return this.holdCapture(run);
      return this.captures.get(run.run_id) ?? null;
    } catch {
      this.persistent = false;
      return this.holdCapture(run);
    }
  }

  persistCapture(runId, capture) {
    let captured = false, tracked = false;
    try {
      if (!this.storage) throw new Error('Capture storage unavailable');
      const previous = this.readCaptureItem(this.captureEntryKey(runId));
      if (previous !== null && (!this.validCapture(previous, capture)
          || previous.collection_mode !== capture.collection_mode)) throw new Error('Conflicting capture metadata');
      this.storage.setItem(this.captureEntryKey(runId), JSON.stringify(capture));
      captured = true;
    } catch { /* Still persist an independent per-run guard when mode storage fails. */ }
    try {
      if (!this.storage) throw new Error('Capture storage unavailable');
      const previous = this.readCaptureItem(this.captureOriginKey(runId));
      if (previous !== null && (!previous || previous.version !== 1 || previous.player_id !== capture.player_id)) {
        throw new Error('Conflicting capture provenance');
      }
      this.storage.setItem(this.captureOriginKey(runId), JSON.stringify({ version: 1, player_id: capture.player_id }));
      tracked = true;
    } catch { /* A partial write must never make this new result look legacy. */ }
    try {
      const captures = this.readCaptures();
      const previous = captures[runId];
      if (previous !== undefined && (!this.validCapture(previous, capture)
          || previous.collection_mode !== capture.collection_mode)) throw new Error('Conflicting capture mirror');
      // Read and merge at write time so another tab/user's metadata survives.
      captures[runId] = { ...capture };
      this.storage?.setItem(this.captureKey, JSON.stringify(captures));
    } catch { /* Preserve unknown mirror entries; canonical per-run keys remain authoritative. */ }
    try {
      if (!this.storage) throw new Error('Capture storage unavailable');
      const { statuses, known } = this.readCaptureOrigins();
      if (known[runId] !== undefined && known[runId] !== capture.player_id) throw new Error('Conflicting capture provenance');
      known[runId] = capture.player_id;
      statuses[CAPTURE_ORIGINS_FIELD] = { version: 1, known };
      this.storage.setItem(this.statusKey, JSON.stringify(statuses));
    } catch { /* Preserve the legacy status map if its optional mirror cannot be written. */ }
    if (!captured || !tracked) {
      this.persistent = false;
      this.captureFailures.add(runId);
      this.diagnostic('storage_failed', { stage: 'capture', reason: 'storage_unavailable' });
      return false;
    }
    return true;
  }

  releaseCapture(run) {
    try {
      // A queue write may fail after an ACK. Keep its classification until the
      // durable original has actually gone; otherwise reload could reroute it.
      if (this.readQueue().some(item => item?.run_id === run.run_id)) return;
      const direct = this.readCaptureItem(this.captureEntryKey(run.run_id));
      const expected = this.captures.get(run.run_id);
      if (direct === null || (this.validCapture(direct, run) && direct.collection_mode === expected?.collection_mode)) {
        this.removeCaptureItem(this.captureEntryKey(run.run_id));
        const origin = this.readCaptureItem(this.captureOriginKey(run.run_id));
        if (origin?.version === 1 && origin.player_id === run.player_id) this.removeCaptureItem(this.captureOriginKey(run.run_id));
      }
      const captures = this.readCaptures();
      if (this.validCapture(captures[run.run_id], run)) {
        delete captures[run.run_id];
        this.storage?.setItem(this.captureKey, JSON.stringify(captures));
      }
      const { statuses, known } = this.readCaptureOrigins();
      if (known[run.run_id] === run.player_id) {
        delete known[run.run_id];
        statuses[CAPTURE_ORIGINS_FIELD] = { version: 1, known };
        this.storage?.setItem(this.statusKey, JSON.stringify(statuses));
      }
      this.captures.delete(run.run_id);
      this.captureFailures.delete(run.run_id);
    } catch { this.persistent = false; }
  }

  persist(acknowledged = null) {
    try {
      if (!this.storage) this.persistent = false;
      else {
        // Preserve foreign, duplicate and legacy entries. Only an acknowledged
        // unchanged payload may be removed; loading an old queue never trims it.
        const kept = this.readQueue().filter(item => !acknowledged || !item || !sameRun(acknowledged, item));
        for (const run of this.pending) {
          const capture = this.captures.get(run.run_id);
          if (capture && !this.persistCapture(run.run_id, capture)) this.holdCapture(run);
          if ((!acknowledged || !sameRun(acknowledged, run))
              && !kept.some(item => item?.player_id === run.player_id && item?.run_id === run.run_id)) kept.push(run);
        }
        this.storage.setItem(this.pendingKey, JSON.stringify(kept));
      }
    } catch {
      this.persistent = false;
      this.diagnostic('storage_failed', { stage: 'queue', reason: 'storage_unavailable' });
    }
  }

  persistStatuses(acknowledgedId = null) {
    try {
      if (!this.storage) { this.persistent = false; return; }
      const statuses = JSON.parse(this.storage.getItem(this.statusKey) ?? '{}');
      if (!statuses || typeof statuses !== 'object' || Array.isArray(statuses)) throw new Error('Invalid queue status');
      for (const [id, status] of this.held) statuses[id] = status;
      if (acknowledgedId) delete statuses[acknowledgedId];
      this.storage.setItem(this.statusKey, JSON.stringify(statuses));
    } catch {
      this.persistent = false;
      this.diagnostic('storage_failed', { stage: 'status', reason: 'storage_unavailable' });
    }
  }

  clearRetry() {
    if (this.retryTimer !== null) this.cancel(this.retryTimer);
    this.retryTimer = null;
  }

  scheduleRetry() {
    if (this.disposed || !this.enabled || !this.online || !this.retryNeeded || this.retryTimer !== null) return;
    const delay = Math.max(Math.min(RETRY_BASE_MS * 2 ** Math.min(this.retryAttempts++, 4), RETRY_MAX_MS),
      this.rateLimitUntil - this.now());
    this.retryTimer = this.schedule(() => {
      this.retryTimer = null;
      void this.retry();
    }, delay);
    this.retryTimer?.unref?.();
    this.diagnostic('retry_scheduled', { retryInMs: delay });
    this.notify();
  }

  setOnline(online) {
    this.online = Boolean(online);
    if (!this.online) {
      this.clearRetry();
      this.notify();
      return Promise.resolve(this.snapshot);
    }
    return this.retry();
  }

  dispose() {
    this.disposed = true;
    this.clearRetry();
  }

  async request(path, method = 'GET', body) {
    if (this.cloud && this.credentialError) throw new Error(this.credentialError);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      if (!this.online) throw new TypeError('Offline');
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (this.cloud && /^\/api\/(?:players|runs|run-start)(?:[?\/]|$)/.test(path)) {
        headers.Authorization = `Bearer ${this.credential}`;
      }
      const response = await this.fetch(this.apiBase + path, { method, cache: 'no-store',
        credentials: 'omit', redirect: 'error', signal: controller.signal,
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(body === undefined ? {} : {
          body: JSON.stringify(body),
        }) });
      if (!response.ok) {
        let detail;
        try { detail = (await response.json()).detail; } catch { /* Status remains authoritative. */ }
        const error = new Error(response.status === 403 && this.cloud
          ? '이 브라우저의 서버 식별을 확인할 수 없습니다. 기존 로컬 기록은 유지됩니다.'
          : `서버 응답 ${response.status}`);
        error.status = response.status;
        error.reason = response.status === 409 ? 'run_conflict'
          : Array.isArray(detail) ? 'invalid_run' : validationReasons.get(detail) ?? 'http_error';
        error.retryable = [408, 425, 429].includes(response.status) || response.status >= 500;
        const retryAfter = response.headers?.get?.('Retry-After');
        if (response.status === 429 && retryAfter) {
          const seconds = Number(retryAfter);
          const until = Number.isFinite(seconds) ? this.now() + Math.max(0, seconds) * 1000 : Date.parse(retryAfter);
          if (Number.isFinite(until)) this.rateLimitUntil = Math.max(this.rateLimitUntil, until);
        }
        throw error;
      }
      try { return await response.json(); }
      catch {
        const error = new Error('서버 응답 형식이 올바르지 않습니다.');
        error.reason = 'invalid_response';
        error.retryable = false;
        throw error;
      }
    } catch (error) {
      if (controller.signal.aborted) {
        const timeout = new Error('서버 응답 시간이 초과되었습니다.');
        timeout.reason = 'timeout';
        timeout.retryable = true;
        throw timeout;
      }
      if (!error.status && !error.reason) { error.reason = 'network'; error.retryable = true; }
      throw error;
    } finally { clearTimeout(timer); }
  }

  beginRun({ gameVersion = '0.1.0' } = {}) {
    if (!this.cloud || !this.enabled) return null;
    // A finished queued round can still need its start response. Abandoned
    // rounds and rounds excluded by a full queue must not accumulate in memory.
    const queued = new Set(this.pending.map(run => run.run_id));
    for (const id of this.runStarts.keys()) {
      if (!queued.has(id)) this.runStarts.delete(id);
    }
    let runId;
    try { runId = this.crypto.randomUUID(); }
    catch {
      this.state = 'error';
      this.error = '이번 판의 안전한 서버 식별 정보를 만들 수 없습니다.';
      this.notify();
      return null;
    }
    const round = { runId, started: null };
    const previous = this.activeRun;
    if (previous && !queued.has(previous.runId)) this.releaseCapture({ run_id: previous.runId, ...this.identity });
    this.activeRun = round;
    const capture = { player_id: this.identity.player_id,
      collection_mode: this.online ? 'online' : OFFLINE_ANALYSIS_MODE };
    this.captures.set(runId, capture);
    this.persistCapture(runId, capture);
    if (!this.online) {
      // Capture the mode before gameplay, never after a server rejection. Keep
      // the existing result/queue payload untouched for historical retries.
      round.started = Promise.resolve(false);
      this.runStarts.set(runId, round.started);
      return runId;
    }
    round.started = (async () => {
      try {
        if (gameVersion === PARRY_GAME_VERSION) {
          let supported;
          try { supported = supportsParryScoring(await this.request('/api/health')); }
          catch (error) {
            if (error.status === 404) supported = false;
            else if (!error.retryable) throw error;
            // A failed probe does not prove an old backend. Preserve the
            // existing start/response-loss policy when support is unknown.
          }
          if (supported === false) {
            capture.parry_start_supported = false;
            this.captures.set(runId, capture);
            this.persistCapture(runId, capture);
            this.state = 'error';
            this.error = '서버가 패링 점수 규칙을 아직 지원하지 않아 이번 판은 이 브라우저에 보관됩니다.';
            this.notify();
            return false;
          }
        }
        if (this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
        const started = await this.request('/api/run-start', 'POST', {
          player_id: this.identity.player_id, run_id: round.runId,
        });
        if (started.run_id !== round.runId) throw new Error('서버 시작 응답이 다릅니다.');
        return true;
      } catch (error) {
        this.state = 'error';
        this.error = '이번 판의 서버 시작을 확인하지 못했습니다. 기록은 이 브라우저에 보관됩니다.';
        this.notify();
        this.diagnostic('start_failed', { stage: 'run-start', status: error.status, reason: error.reason });
        return false;
      }
    })();
    this.runStarts.set(round.runId, round.started);
    return round.runId;
  }

  submit(run) {
    if (!this.enabled || !run) return Promise.resolve(this.snapshot);
    if (run.player_id !== this.identity.player_id) {
      return Promise.resolve(this.snapshot);
    }
    this.latestRunId = run.run_id;
    if (!this.pending.some(item => item.run_id === run.run_id)) {
      if (this.pending.filter(item => !this.held.has(item.run_id)).length >= MAX_PENDING_RUNS) {
        this.runStarts.delete(run.run_id);
        if (this.captures.has(run.run_id)) this.releaseCapture(run);
        this.localOnlyCount++;
        this.state = 'error';
        this.error = '전송 대기열이 가득 찼습니다.';
        this.saveIssue = 'rejected';
        this.diagnostic('queue_full', { stage: 'queue', reason: 'queue_capacity' });
        this.notify();
        return Promise.resolve(this.snapshot);
      }
      // Persist the exact run_id and payload before making any network request.
      this.pending.push({ ...run });
      if (this.captureFailures.has(run.run_id)) this.holdCapture(run);
      this.persist();
    }
    return this.retry();
  }

  retry({ manual = false } = {}) {
    if (!this.enabled || this.disposed) return Promise.resolve(this.snapshot);
    if (this.inFlight) return this.inFlight;
    if (!this.online) {
      this.state = 'error';
      this.error = '오프라인 상태입니다.';
      this.notify();
      return Promise.resolve(this.snapshot);
    }
    if (this.rateLimitUntil > this.now()) {
      this.retryNeeded = true;
      this.scheduleRetry();
      return Promise.resolve(this.snapshot);
    }
    if (manual) {
      // Unclassified validation errors can be reviewed explicitly. Definite
      // permanent rejections are never sent again, including on manual refresh.
      for (const [id, status] of this.held) if (status.state === 'review') {
        this.held.delete(id);
        this.persistStatuses(id);
      }
    }
    this.clearRetry();
    this.retryNeeded = false;
    this.state = 'syncing';
    this.error = '';
    this.notify();
    this.inFlight = this.flush().finally(() => {
      this.inFlight = null;
      this.scheduleRetry();
    });
    return this.inFlight;
  }

  syncIdentity() { return this.retry(); }

  async registerIdentity() {
    if (this.registrationFlight) {
      await this.registrationFlight;
      if (this.registeredNickname !== this.identity.nickname) return this.registerIdentity();
      return;
    }
    const operation = (async () => { do {
      // A name can change while this request is in flight. Acknowledge only
      // its snapshot, then register the latest identity before finishing.
      const identity = { ...this.identity };
      const player = await this.request('/api/players', 'POST', identity);
      if (player.player_id !== identity.player_id || player.nickname !== identity.nickname) {
        throw new Error('서버 사용자 응답이 다릅니다.');
      }
      this.registeredNickname = identity.nickname;
    } while (this.registeredNickname !== this.identity.nickname); })();
    this.registrationFlight = operation;
    try { await operation; }
    finally { if (this.registrationFlight === operation) this.registrationFlight = null; }
  }

  async flush() {
    const deferred = new Set();
    let newlyRejected = false;
    let analysisSupport;
    let health;
    const serverHealth = async () => {
      if (health === undefined) {
        try { health = await this.request('/api/health'); }
        catch (error) {
          if (error.status !== 404) throw error;
          health = null;
        }
      }
      return health;
    };
    try {
      if (!this.cloud || this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
      do {
        if (this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
        let run;
        while ((run = this.pending.find(item => !this.held.has(item.run_id) && !deferred.has(item.run_id)))) {
          // An unsuccessful start is never invented later during retries. A lost
          // response may still have reached the server, so let the result decide.
          if (this.runStarts.has(run.run_id)) await this.runStarts.get(run.run_id);
          const capture = this.captureFor(run);
          if (capture === false) { newlyRejected = true; continue; }
          const offlineAnalysis = capture?.collection_mode === OFFLINE_ANALYSIS_MODE;
          if (run.game_version === PARRY_GAME_VERSION) {
            // Never invent an online start when an explicit old-backend
            // response prevented it, and never reroute that run as offline.
            const startUnavailable = this.cloud && !offlineAnalysis
              && capture?.parry_start_supported === false;
            if (startUnavailable || !supportsParryScoring(await serverHealth())) {
              deferred.add(run.run_id);
              this.diagnostic('run_deferred', { stage: 'capability',
                reason: startUnavailable ? 'start_capability_unavailable' : 'parry_capability_unavailable' });
              continue;
            }
          }
          if (offlineAnalysis) {
            if (analysisSupport === undefined) {
              const health = await serverHealth();
              analysisSupport = health?.api_version === '0.2.0'
                && Array.isArray(health.capabilities) && health.capabilities.includes(OFFLINE_ANALYSIS_CAPABILITY);
            }
            if (!analysisSupport) {
              // A rollout/rollback or older server must not turn a valid
              // offline original into a permanent unknown-field rejection.
              deferred.add(run.run_id);
              this.diagnostic('run_deferred', { stage: 'capability', reason: 'capability_unavailable' });
              continue;
            }
          }
          let saved;
          try { saved = await this.request('/api/runs', 'POST', offlineAnalysis
            ? { ...run, collection_mode: OFFLINE_ANALYSIS_MODE } : run); }
          catch (error) {
            if (![409, 422, 413].includes(error.status)) throw error;
            if (error.reason === 'elapsed_time') {
              deferred.add(run.run_id);
              this.diagnostic('run_deferred', { stage: 'runs', status: error.status, reason: error.reason });
              continue;
            }
            // Keep rejected results intact, but allow subsequent valid rounds
            // to sync instead of trapping the whole queue behind one round.
            const definite = error.status === 409 || error.status === 413
              || ['invalid_run', 'missing_start'].includes(error.reason);
            this.held.set(run.run_id, { state: definite ? 'rejected' : 'review',
              status: error.status, reason: error.status === 413 ? 'request_too_large' : error.reason });
            newlyRejected = true;
            this.persistStatuses();
            this.diagnostic('run_held', { stage: 'runs', status: error.status,
              reason: this.held.get(run.run_id).reason });
            this.runStarts.delete(run.run_id);
            continue;
          }
          const matchingMode = offlineAnalysis ? saved.collection_mode === OFFLINE_ANALYSIS_MODE
            && saved.verification_status === 'unverified_offline'
            && saved.ranking_eligible === false && saved.prize_eligible === false
            : saved.collection_mode === undefined || saved.collection_mode === 'online';
          if (!sameRun(run, saved) || !matchingMode) {
            throw new Error('서버 저장 응답이 다릅니다.');
          }
          this.pending.splice(this.pending.indexOf(run), 1);
          this.runStarts.delete(run.run_id);
          this.lastSavedRunId = run.run_id;
          if (run.run_id === this.latestRunId) newlyRejected = false;
          this.persist(run);
          this.persistStatuses(run.run_id);
          if (capture) this.releaseCapture(run);
        }
        if (this.registeredNickname !== this.identity.nickname) continue;
        const board = await this.request('/api/leaderboard?limit=5');
        if (!Array.isArray(board.items) || !board.items.every(validLeader)) {
          throw new Error('서버 기록 형식이 올바르지 않습니다.');
        }
        if (this.registeredNickname === this.identity.nickname) this.leaderboard = board.items.slice(0, 5);
        // A game can finish or a name can change while the board is loading.
      } while (this.pending.some(run => !this.held.has(run.run_id) && !deferred.has(run.run_id))
        || this.registeredNickname !== this.identity.nickname);
      this.state = deferred.size ? 'error' : 'saved';
      // A preserved historical rejection is developer state, not a permanent
      // connection warning. Notify a new save failure; clear it on healthy
      // refresh/reopen or a subsequent successfully saved latest round.
      this.saveIssue = deferred.size ? 'temporary' : newlyRejected ? 'rejected' : null;
      if (!deferred.size) this.retryAttempts = 0;
      this.retryNeeded = deferred.size > 0;
      this.diagnostic('sync_complete');
    } catch (error) {
      this.state = 'error';
      this.error = error.message || '서버에 연결할 수 없습니다.';
      this.retryNeeded = error.retryable === true;
      this.saveIssue = this.pending.some(run => !this.held.has(run.run_id)) ? 'temporary'
        : newlyRejected ? 'rejected' : null;
      this.diagnostic('sync_failed', { stage: 'sync', status: error.status,
        reason: error.reason ?? 'invalid_response' });
      // Keep the last successful server board visible during failed refreshes.
      // null means no server response yet; [] is a valid empty server board.
    }
    this.notify();
    return this.snapshot;
  }
}

// Reuse the existing queue/retry protocol for each browser-owned ranking UUID.
// Switching users never mutates a client's identity, bearer or queued payloads.
export class BrowserServerSync {
  constructor({ identity, profiles = [identity], onChange = () => {}, ...options }) {
    this.options = options;
    this.enabled = options.enabled ?? false;
    this.online = options.online ?? globalThis.navigator?.onLine !== false;
    this.onChange = onChange;
    this.clients = new Map();
    this.lastBoard = null;
    this.boardSequence = 0;
    this.lastBoardSequence = 0;
    this.active = this.client(identity);
    if (!this.enabled) return;
    try {
      const storage = options.storage === undefined ? globalThis.localStorage : options.storage;
      const key = options.cloud ? CLOUD_PENDING_KEY : PENDING_KEY;
      const pending = JSON.parse(storage?.getItem(key) ?? '[]');
      if (Array.isArray(pending)) {
        for (const profile of profiles) {
          if (pending.some(run => run?.player_id === profile.player_id)) this.client(profile);
        }
      }
    } catch { /* Each existing client reports its own persistence failures. */ }
  }

  client(identity) {
    if (!this.clients.has(identity.player_id)) {
      let previousBoard = null;
      let boardSequence = 0;
      const fetch = (this.options.fetch ?? globalThis.fetch).bind(globalThis);
      const client = new LocalServerSync({ ...this.options,
        fetch: (url, options) => {
          if (url.endsWith('/api/leaderboard?limit=5')) boardSequence = ++this.boardSequence;
          return fetch(url, options);
        },
        identity: { ...identity }, online: this.online,
        onChange: snapshot => {
          if (client.leaderboard !== null && client.leaderboard !== previousBoard) {
            previousBoard = client.leaderboard;
            if (boardSequence >= this.lastBoardSequence) {
              this.lastBoardSequence = boardSequence;
              this.lastBoard = snapshot.leaderboard;
            }
          }
          this.onChange(this.snapshot);
        } });
      this.clients.set(identity.player_id, client);
    }
    return this.clients.get(identity.player_id);
  }

  get snapshot() {
    const current = this.active.snapshot;
    const states = [...this.clients.values()].map(client => client.snapshot);
    const sum = key => states.reduce((total, state) => total + state[key], 0);
    return Object.freeze({ ...current, leaderboard: this.lastBoard?.map(row => ({ ...row })) ?? null,
      pendingCount: sum('pendingCount'), retryableCount: sum('retryableCount'), rejectedCount: sum('rejectedCount'),
      persistent: states.every(state => state.persistent), retryScheduled: states.some(state => state.retryScheduled),
      saveIssue: states.some(state => state.saveIssue === 'storage') ? 'storage'
        : states.find(state => state.saveIssue === 'temporary')?.saveIssue
          ?? current.saveIssue });
  }

  targets() {
    return [...this.clients.values()].filter(client => client !== this.active && client.pending.length)
      .concat(this.active);
  }

  beginRun(options) { return this.active.beginRun(options); }

  async submit(run) {
    // Only identities already owned by this browser may drain the shared queue.
    await this.clients.get(run?.player_id)?.submit(run);
    return this.snapshot;
  }

  async retry(options) {
    for (const client of this.targets()) await client.retry(options);
    return this.snapshot;
  }

  syncIdentity(identity) {
    this.active = this.client(identity);
    this.onChange(this.snapshot);
    return this.retry();
  }

  async setOnline(online) {
    this.online = Boolean(online);
    for (const client of this.targets()) await client.setOnline(this.online);
    return this.snapshot;
  }

  dispose() { for (const client of this.clients.values()) client.dispose(); }
}
