// Native browser audio only. These files are static assets, never API requests.
export const AUDIO_FILES = Object.freeze({
  title: new URL('../assets/audio/bgm/titlemugic.mp3', import.meta.url).href,
  jump: new URL('../assets/audio/sfx/bugijump-clean.wav', import.meta.url).href,
  gameover: new URL('../assets/audio/sfx/gameover.mp3', import.meta.url).href,
  highscore: new URL('../assets/audio/sfx/highscore.mp3', import.meta.url).href,
  parry: new URL('../assets/audio/sfx/parry.wav', import.meta.url).href,
});
export const MUTED_KEY = 'jumpbugi.web.v1.sound-muted';

export class GameAudio {
  constructor({ mediaFactory = url => new Audio(url),
    contextFactory = () => {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      return Context ? new Context() : null;
    }, fetch = globalThis.fetch, storage, onChange = () => {}, logger = globalThis.console } = {}) {
    this.onChange = onChange;
    this.logger = logger;
    this.fetch = fetch?.bind(globalThis);
    this.storage = null;
    this.muted = false;
    try {
      this.storage = storage === undefined ? globalThis.localStorage : storage;
      this.muted = this.storage?.getItem(MUTED_KEY) === 'true';
    } catch { /* Sound preferences can stay in memory without touching game data. */ }
    this.intro = false;
    this.visible = true;
    this.paused = false;
    this.blocked = false;
    this.unlocked = false;
    this.disposed = false;
    this.titleAttempt = 0;
    this.titlePending = null;
    this.buffers = new Map();
    this.sources = new Set();
    this.runActive = false;
    this.hasPreviousRecord = false;
    this.previousBest = 0;
    this.highscoreNotified = false;
    this.overNotified = false;
    this.title = null;
    this.context = null;
    try {
      this.title = mediaFactory(AUDIO_FILES.title);
      this.title.loop = true;
      this.title.preload = 'metadata';
      this.title.volume = 0.4;
    } catch { this.warn('title_unavailable'); }
    try { this.context = contextFactory(); }
    catch { this.warn('effects_unavailable'); }
    // Decode the small effects asynchronously. Never delay the game or replay
    // an old event when a late download eventually completes.
    this.ready = this.prepareEffects();
  }

  get snapshot() {
    return Object.freeze({ muted: this.muted, blocked: this.blocked,
      unlocked: this.unlocked, titlePlaying: Boolean(this.title && !this.title.paused),
      titleLoop: this.title?.loop ?? false, titleTime: this.title?.currentTime ?? 0,
      effectsReady: this.buffers.size === 4, contextState: this.context?.state ?? 'unavailable' });
  }

  notify() { if (!this.disposed) this.onChange(this.snapshot); }

  warn(reason) {
    try { this.logger?.warn?.('[점프부기 소리]', { reason }); } catch { /* Optional diagnostics. */ }
  }

  async prepareEffects() {
    if (!this.context || !this.fetch) return;
    await Promise.all(['jump', 'gameover', 'highscore', 'parry'].map(async name => {
      try {
        const response = await this.fetch(AUDIO_FILES[name]);
        if (!response.ok) throw new Error('Audio request failed');
        const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
        if (!this.disposed) this.buffers.set(name, buffer);
      } catch { if (!this.disposed) this.warn(name + '_unavailable'); }
    }));
    this.notify();
  }

  shouldPlayTitle() { return this.intro && this.visible && !this.muted && !this.disposed; }

  pauseTitle(reset = false) {
    this.titleAttempt++;
    this.titlePending = null;
    if (!this.title) return;
    this.title.pause();
    if (reset) try { this.title.currentTime = 0; } catch { /* Metadata may not be ready yet. */ }
  }

  playTitle(fromGesture = false) {
    if (!this.title || !this.shouldPlayTitle()) return Promise.resolve();
    if (!fromGesture && (!this.title.paused || this.titlePending)) return this.titlePending ?? Promise.resolve();
    const attempt = ++this.titleAttempt;
    let playback;
    try { playback = this.title.play(); }
    catch (error) { playback = Promise.reject(error); }
    const pending = Promise.resolve(playback).then(() => {
      if (!this.shouldPlayTitle()) {
        this.title.pause();
        if (!this.intro) try { this.title.currentTime = 0; } catch { /* Optional rewind. */ }
      } else if (attempt === this.titleAttempt) this.blocked = false;
      this.notify();
    }).catch(error => {
      if (attempt !== this.titleAttempt || !this.shouldPlayTitle()) return;
      if (error?.name === 'NotAllowedError') this.blocked = true;
      else if (error?.name !== 'AbortError') this.warn('title_playback_failed');
      this.notify();
    }).finally(() => {
      if (this.titlePending === pending) this.titlePending = null;
    });
    this.titlePending = pending;
    return pending;
  }

  setIntro(active) {
    this.intro = Boolean(active);
    if (this.intro) void this.playTitle();
    else { this.blocked = false; this.pauseTitle(true); }
    this.notify();
  }

  resumeContext() {
    try { return Promise.resolve(this.context?.resume()).catch(() => this.warn('effects_resume_failed')); }
    catch { this.warn('effects_resume_failed'); return Promise.resolve(); }
  }

  unlock() {
    if (this.disposed || this.muted || !this.visible) return Promise.resolve();
    this.unlocked = true;
    // Both calls happen synchronously in the trusted input handler, before any
    // await. Game-over/record effects can then play from animation callbacks.
    const resumed = this.resumeContext();
    const title = this.playTitle(true);
    this.notify();
    return Promise.all([resumed, title]).then(() => { this.notify(); });
  }

  toggle() {
    if (this.muted || this.blocked || (!this.snapshot.titlePlaying && !this.unlocked)) {
      this.setMuted(false);
      return this.unlock();
    }
    this.setMuted(true);
    return Promise.resolve();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try { this.storage?.setItem(MUTED_KEY, String(this.muted)); } catch { /* Keep session preference. */ }
    if (this.muted) { this.pauseTitle(); this.stopEffects(); }
    this.notify();
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    if (!this.visible) {
      this.pauseTitle();
      this.stopEffects();
      try { this.context?.suspend()?.catch?.(() => {}); } catch { /* Visibility is best effort. */ }
    } else if (!this.muted && !this.disposed) {
      if (this.unlocked) void this.resumeContext();
      void this.playTitle();
    }
    this.notify();
  }

  stopEffects(name = null) {
    for (const voice of [...this.sources]) {
      if (name && voice.name !== name) continue;
      try { voice.source.stop(); } catch { /* Already ended. */ }
      this.sources.delete(voice);
    }
  }

  effect(name) {
    if (this.disposed || this.muted || !this.visible || this.paused
        || this.context?.state !== 'running' || !this.buffers.has(name)) return false;
    try {
      const source = this.context.createBufferSource();
      const voice = { name, source };
      source.buffer = this.buffers.get(name);
      source.connect(this.context.destination);
      source.onended = () => { this.sources.delete(voice); source.disconnect(); };
      this.sources.add(voice);
      source.start();
      return true;
    } catch { this.warn(name + '_playback_failed'); return false; }
  }

  beginRun({ hasPreviousRecord = false, previousBest = 0 } = {}) {
    this.stopEffects();
    this.runActive = true;
    this.paused = false;
    this.hasPreviousRecord = Boolean(hasPreviousRecord);
    this.previousBest = Number.isFinite(previousBest) && previousBest >= 0 ? previousBest : 0;
    this.highscoreNotified = false;
    this.overNotified = false;
  }

  jump() { return this.runActive && !this.overNotified ? this.effect('jump') : false; }
  parry() { return this.runActive && !this.overNotified ? this.effect('parry') : false; }

  observeScore(score) {
    if (!this.runActive || this.paused || !this.hasPreviousRecord || this.highscoreNotified
        || !Number.isFinite(score) || score <= this.previousBest) return false;
    this.highscoreNotified = true;
    return this.effect('highscore');
  }

  gameOver() {
    if (!this.runActive || this.overNotified) return false;
    this.overNotified = true;
    this.runActive = false;
    this.stopEffects('jump');
    return this.effect('gameover');
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.stopEffects();
  }

  dispose() {
    this.disposed = true;
    this.pauseTitle(true);
    this.stopEffects();
    try { this.context?.close()?.catch?.(() => {}); } catch { /* Already closed. */ }
  }
}
