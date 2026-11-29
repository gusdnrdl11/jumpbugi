export const PENDING_KEY = 'jumpbugi.web.v1.pending';
export const MAX_PENDING_RUNS = 50;
export const CLOUD_PENDING_KEY = 'jumpbugi.web.v1.cloud-pending';
export const CLOUD_API_BASE = 'https://140.83.82.104';
export const CLOUD_ORIGINS = Object.freeze([
  'https://gusdnrdl11.github.io',
]);
const CREDENTIAL_PREFIX = 'jumpbugi.web.v1.api-credential.';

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
    crypto = globalThis.crypto } = {}) {
    this.enabled = enabled;
    this.cloud = cloud;
    this.apiBase = apiBase;
    this.crypto = crypto;
    this.pendingKey = cloud ? CLOUD_PENDING_KEY : PENDING_KEY;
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
      }).slice(0, MAX_PENDING_RUNS);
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
    return Object.freeze({ enabled: this.enabled, cloud: this.cloud, state: this.state,
      pendingCount: this.pending.length, persistent: this.persistent,
      localOnlyCount: this.localOnlyCount, lastSavedRunId: this.lastSavedRunId,
      latestRunId: this.latestRunId,
      latestPending: this.pending.some(run => run.run_id === this.latestRunId),
      registeredNickname: this.registeredNickname,
      nicknamePending: this.enabled && this.registeredNickname !== this.identity.nickname,
      error: this.error,
      leaderboard: this.leaderboard?.map(row => ({ ...row })) ?? null });
  }

  notify() { this.onChange(this.snapshot); }

  persist() {
    try {
      if (!this.storage) this.persistent = false;
      else this.storage.setItem(this.pendingKey, JSON.stringify(this.pending));
    } catch { this.persistent = false; }
  }

  async request(path, method = 'GET', body) {
    if (this.cloud && this.credentialError) throw new Error(this.credentialError);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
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
        const error = new Error(response.status === 403 && this.cloud
          ? '이 브라우저의 서버 식별을 확인할 수 없습니다. 기존 로컬 기록은 유지됩니다.'
          : `서버 응답 ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw new Error('서버 응답 시간이 초과되었습니다.');
      throw error;
    } finally { clearTimeout(timer); }
  }

  beginRun() {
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
    this.activeRun = round;
    round.started = (async () => {
      try {
        if (this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
        const started = await this.request('/api/run-start', 'POST', {
          player_id: this.identity.player_id, run_id: round.runId,
        });
        if (started.run_id !== round.runId) throw new Error('서버 시작 응답이 다릅니다.');
        return true;
      } catch {
        this.state = 'error';
        this.error = '이번 판의 서버 시작을 확인하지 못했습니다. 기록은 이 브라우저에 보관됩니다.';
        this.notify();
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
      if (this.pending.length >= MAX_PENDING_RUNS) {
        this.runStarts.delete(run.run_id);
        this.localOnlyCount++;
        this.state = 'error';
        this.error = '전송 대기열이 가득 찼습니다.';
        this.notify();
        return Promise.resolve(this.snapshot);
      }
      // Persist the exact run_id and payload before making any network request.
      this.pending.push({ ...run });
      this.persist();
    }
    return this.retry();
  }

  retry() {
    if (!this.enabled) return Promise.resolve(this.snapshot);
    if (this.inFlight) return this.inFlight;
    this.state = 'syncing';
    this.error = '';
    this.notify();
    this.inFlight = this.flush().finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  syncIdentity() { return this.retry(); }

  async registerIdentity() {
    do {
      // A name can change while this request is in flight. Acknowledge only
      // its snapshot, then register the latest identity before finishing.
      const identity = { ...this.identity };
      const player = await this.request('/api/players', 'POST', identity);
      if (player.player_id !== identity.player_id || player.nickname !== identity.nickname) {
        throw new Error('서버 사용자 응답이 다릅니다.');
      }
      this.registeredNickname = identity.nickname;
    } while (this.registeredNickname !== this.identity.nickname);
  }

  async flush() {
    const rejected = new Set();
    try {
      if (!this.cloud || this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
      do {
        if (this.registeredNickname !== this.identity.nickname) await this.registerIdentity();
        let run;
        while ((run = this.pending.find(item => !rejected.has(item.run_id)))) {
          // An unsuccessful start is never invented later during retries. A lost
          // response may still have reached the server, so let the result decide.
          if (this.runStarts.has(run.run_id)) await this.runStarts.get(run.run_id);
          let saved;
          try { saved = await this.request('/api/runs', 'POST', run); }
          catch (error) {
            if (!this.cloud || ![409, 422].includes(error.status)) throw error;
            // Keep rejected results intact, but allow subsequent valid rounds
            // to sync instead of trapping the whole queue behind one round.
            rejected.add(run.run_id);
            this.runStarts.delete(run.run_id);
            continue;
          }
          if (saved.run_id !== run.run_id || saved.player_id !== run.player_id) {
            throw new Error('서버 저장 응답이 다릅니다.');
          }
          this.pending.splice(this.pending.indexOf(run), 1);
          this.runStarts.delete(run.run_id);
          this.lastSavedRunId = run.run_id;
          this.persist();
        }
        if (this.registeredNickname !== this.identity.nickname) continue;
        const board = await this.request('/api/leaderboard?limit=5');
        if (!Array.isArray(board.items) || !board.items.every(validLeader)) {
          throw new Error('서버 기록 형식이 올바르지 않습니다.');
        }
        if (this.registeredNickname === this.identity.nickname) this.leaderboard = board.items.slice(0, 5);
        // A game can finish or a name can change while the board is loading.
      } while (this.pending.some(run => !rejected.has(run.run_id))
        || this.registeredNickname !== this.identity.nickname);
      this.state = rejected.size ? 'error' : 'saved';
      if (rejected.size) this.error = `${rejected.size}개 기록의 서버 검증을 통과하지 못했습니다. 전송 대기와 로컬 기록을 유지합니다.`;
    } catch (error) {
      this.state = 'error';
      this.error = error.message || '서버에 연결할 수 없습니다.';
      // Keep the last successful server board visible during failed refreshes.
      // null means no server response yet; [] is a valid empty server board.
    }
    this.notify();
    return this.snapshot;
  }
}
