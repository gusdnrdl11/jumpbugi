// Native browser audio only. These files are static assets, never API requests.
export const AUDIO_FILES = Object.freeze({
  title: new URL('../assets/audio/bgm/titlemugic.mp3', import.meta.url).href,
  jump: new URL('../assets/audio/sfx/bugijump-clean.wav', import.meta.url).href,
  gameover: new URL('../assets/audio/sfx/gameover.mp3', import.meta.url).href,
  highscore: new URL('../assets/audio/sfx/highscore.mp3', import.meta.url).href,
  parry: new URL('../assets/audio/sfx/jumpbugi_parry_flight.mp3', import.meta.url).href,
  ice: new URL('../assets/audio/sfx/jumpbugi_ice_slip.mp3', import.meta.url).href,
  springRain: new URL('../assets/audio/ambience/jumpbugi_spring_rain.mp3', import.meta.url).href,
  springCold: new URL('../assets/audio/ambience/jumpbugi_spring_cold.mp3', import.meta.url).href,
  summerRain: new URL('../assets/audio/ambience/jumpbugi_summer_rain.mp3', import.meta.url).href,
  autumnWind: new URL('../assets/audio/ambience/jumpbugi_autumn_wind.mp3', import.meta.url).href,
});
export const MUTED_KEY = 'jumpbugi.web.v1.sound-muted';
export const AUDIO_SETTINGS = Object.freeze({
  fadeIn: 0.45, fadeOut: 0.6, loopCrossfade: 0.06,
  volumes: Object.freeze({ parry: 0.7, ice: 0.5, springRain: 0.15,
    springCold: 0.15, summerRain: 0.25, autumnWind: 0.2 }),
});
export const EVENT_AUDIO = Object.freeze({ SPRING_RAIN: 'springRain',
  SPRING_COLD_SNAP: 'springCold', SUMMER_MONSOON: 'summerRain', AUTUMN_GUST: 'autumnWind' });
const EFFECTS = ['jump', 'gameover', 'highscore', 'parry', 'ice'];
const AMBIENCE = [...new Set(Object.values(EVENT_AUDIO))];

// Decode MP3 once, then overlap the tail/head in memory. BufferSource loops have
// no media-element restart/download gap. The supplied MP3 bytes stay untouched.
export function prepareAmbienceLoop(context, buffer, seconds) {
  const overlap = Math.min(Math.round(seconds * buffer.sampleRate), Math.floor(buffer.length / 4));
  if (overlap < 2) return buffer;
  const length = buffer.length - overlap;
  const loop = context.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const original = buffer.getChannelData(channel), samples = loop.getChannelData(channel);
    samples.set(original.subarray(0, length));
    for (let frame = 0; frame < overlap; frame++) {
      const angle = frame / (overlap - 1) * Math.PI / 2;
      samples[frame] = original[length + frame] * Math.cos(angle) + original[frame] * Math.sin(angle);
    }
  }
  return loop;
}

export class GameAudio {
  constructor({ mediaFactory = url => new Audio(url),
    contextFactory = () => {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      return Context ? new Context() : null;
    }, fetch = globalThis.fetch, storage, onChange = () => {}, logger = globalThis.console,
    settings = {} } = {}) {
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
    this.settings = { ...AUDIO_SETTINGS, ...settings,
      volumes: { ...AUDIO_SETTINGS.volumes, ...settings.volumes } };
    this.ambienceVoices = new Set();
    this.failedAmbience = new Set();
    this.ambience = null;
    this.desiredAmbience = null;
    this.ambienceOffset = 0;
    this.observedIceContacts = 0;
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
      effectsReady: EFFECTS.every(name => this.buffers.has(name)),
      ambienceReady: AMBIENCE.every(name => this.buffers.has(name)),
      ambience: this.ambience?.name ?? null, ambienceVoices: this.ambienceVoices.size,
      contextState: this.context?.state ?? 'unavailable' });
  }

  notify() { if (!this.disposed) this.onChange(this.snapshot); }

  warn(reason) {
    try { this.logger?.warn?.('[점프부기 소리]', { reason }); } catch { /* Optional diagnostics. */ }
  }

  async prepareEffects() {
    if (!this.context || !this.fetch) return;
    await Promise.all([...EFFECTS, ...AMBIENCE].map(async name => {
      try {
        const response = await this.fetch(AUDIO_FILES[name]);
        if (!response.ok) throw new Error('Audio request failed');
        const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
        if (!this.disposed) this.buffers.set(name, AMBIENCE.includes(name)
          ? prepareAmbienceLoop(this.context, buffer, this.settings.loopCrossfade) : buffer);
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
    if (this.intro) { this.clearEnvironment(); this.runActive = false; void this.playTitle(); }
    else { this.blocked = false; this.pauseTitle(true); }
    this.notify();
  }

  resumeContext() {
    try { return Promise.resolve(this.context?.resume()).then(() => this.syncAmbience())
      .catch(() => this.warn('effects_resume_failed')); }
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
    if (this.muted) { this.pauseTitle(); this.stopEffects(); this.stopAmbience(true); }
    else this.syncAmbience();
    this.notify();
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    if (!this.visible) {
      this.pauseTitle();
      this.stopEffects();
      this.stopAmbience(true);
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
      const gain = this.context.createGain();
      gain.gain.value = this.settings.volumes[name] ?? 1;
      const voice = { name, source, gain };
      source.buffer = this.buffers.get(name);
      source.connect(gain);
      gain.connect(this.context.destination);
      source.onended = () => { this.sources.delete(voice); source.disconnect(); gain.disconnect(); };
      this.sources.add(voice);
      source.start();
      return true;
    } catch { this.warn(name + '_playback_failed'); return false; }
  }

  beginRun({ hasPreviousRecord = false, previousBest = 0 } = {}) {
    this.stopEffects();
    this.clearEnvironment();
    this.runActive = true;
    this.paused = false;
    this.hasPreviousRecord = Boolean(hasPreviousRecord);
    this.previousBest = Number.isFinite(previousBest) && previousBest >= 0 ? previousBest : 0;
    this.highscoreNotified = false;
    this.overNotified = false;
  }

  jump() { return this.runActive && !this.overNotified ? this.effect('jump') : false; }
  parry() { return this.runActive && !this.overNotified ? this.effect('parry') : false; }

  updateEnvironment(event) {
    const name = this.runActive && !this.overNotified && event?.state === 'ACTIVE'
      ? EVENT_AUDIO[event.eventId] : null;
    const key = name ? `${event.seasonOrdinal}:${event.eventId}:${event.record?.actualStart}` : null;
    if (key !== this.desiredAmbience?.key) {
      this.desiredAmbience = name ? { name, key } : null;
      this.ambienceOffset = 0;
    }
    const count = event?.iceContactCount ?? 0;
    if (count > this.observedIceContacts && this.runActive && !this.overNotified) this.effect('ice');
    this.observedIceContacts = count;
    this.syncAmbience();
  }

  stopAmbience(preserveOffset = false, fade = false) {
    const voice = this.ambience;
    if (voice && preserveOffset) this.ambienceOffset =
      (voice.offset + this.context.currentTime - voice.startedAt) % voice.source.buffer.duration;
    this.ambience = null;
    for (const item of [...this.ambienceVoices]) {
      if (fade) {
        if (item.retiring) continue;
        item.retiring = true;
        const now = this.context.currentTime;
        try {
          const level = this.settings.volumes[item.name]
            * Math.min(1, Math.max(0, (now - item.startedAt) / this.settings.fadeIn));
          item.gain.gain.cancelScheduledValues(now);
          item.gain.gain.setValueAtTime(level, now);
          item.gain.gain.linearRampToValueAtTime(0, now + this.settings.fadeOut);
          item.source.stop(now + this.settings.fadeOut);
        } catch { this.endAmbienceVoice(item); }
      } else this.endAmbienceVoice(item);
    }
  }

  endAmbienceVoice(voice) {
    try { voice.source.stop(); } catch { /* Already ended. */ }
    try { voice.source.disconnect(); voice.gain.disconnect(); } catch { /* Unavailable graph. */ }
    this.ambienceVoices.delete(voice);
  }

  syncAmbience() {
    if (!this.runActive || this.overNotified || this.disposed || this.muted || !this.visible
        || this.paused || this.context?.state !== 'running') return;
    if (this.ambience?.key === this.desiredAmbience?.key) return;
    this.stopAmbience(false, true);
    const desired = this.desiredAmbience;
    if (!desired || !this.buffers.has(desired.name) || this.failedAmbience.has(desired.name)) return;
    // At most one active loop plus one fading loop, even during rapid changes.
    while (this.ambienceVoices.size >= 2) this.endAmbienceVoice(this.ambienceVoices.values().next().value);
    let voice;
    try {
      const source = this.context.createBufferSource(), gain = this.context.createGain();
      source.buffer = this.buffers.get(desired.name);
      source.loop = true;
      source.connect(gain);
      gain.connect(this.context.destination);
      const now = this.context.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(this.settings.volumes[desired.name], now + this.settings.fadeIn);
      voice = { ...desired, source, gain, offset: this.ambienceOffset, startedAt: now, retiring: false };
      source.onended = () => {
        this.ambienceVoices.delete(voice);
        source.disconnect(); gain.disconnect();
        if (this.ambience === voice) this.ambience = null;
      };
      this.ambienceVoices.add(voice);
      this.ambience = voice;
      source.start(0, voice.offset);
    } catch {
      if (voice) this.endAmbienceVoice(voice);
      this.ambience = null;
      this.failedAmbience.add(desired.name);
      this.warn('ambience_playback_failed');
    }
  }

  clearEnvironment() {
    this.stopAmbience();
    this.desiredAmbience = null;
    this.ambienceOffset = 0;
    this.observedIceContacts = 0;
  }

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
    this.clearEnvironment();
    this.stopEffects('jump');
    return this.effect('gameover');
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.stopEffects();
    if (this.paused) this.stopAmbience(true);
    else this.syncAmbience();
  }

  dispose() {
    this.disposed = true;
    this.pauseTitle(true);
    this.stopEffects();
    this.clearEnvironment();
    try { this.context?.close()?.catch?.(() => {}); } catch { /* Already closed. */ }
  }
}
