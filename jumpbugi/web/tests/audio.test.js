import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUDIO_FILES, AUDIO_SETTINGS, EVENT_AUDIO, MUTED_KEY, GameAudio, prepareAmbienceLoop } from '../src/audio.js';

const filename = value => String(value).split('/').at(-1).split('?')[0];
const settle = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

class MemoryStorage {
  constructor() { this.data = new Map(); this.writes = []; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.writes.push(key); this.data.set(key, String(value)); }
}

class FakeMedia extends EventTarget {
  constructor(url) {
    super();
    this.src = String(url);
    this.paused = true;
    this.currentTime = 0;
    this.loop = false;
    this.volume = 1;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.behavior = null;
  }
  play() {
    this.playCalls++;
    const result = this.behavior?.(this.playCalls);
    return Promise.resolve(result).then(() => {
      this.paused = false;
      this.dispatchEvent(new Event('playing'));
    });
  }
  pause() {
    this.pauseCalls++;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  load() {}
  removeAttribute(name) { if (name === 'src') this.src = ''; }
}

class FakeSource extends EventTarget {
  constructor(context) {
    super();
    this.context = context;
    this.buffer = null;
    this.started = false;
    this.stopped = false;
  }
  connect(target) { this.target = target; return target; }
  disconnect() { this.disconnected = true; }
  start(when = 0, offset = 0) { this.started = true; this.offset = offset; this.context.starts.push(this); }
  stop(when = 0) {
    if (when > this.context.currentTime) { this.stopAt = when; return; }
    if (this.stopped) return;
    this.stopped = true;
    this.onended?.();
    this.dispatchEvent(new Event('ended'));
  }
}

class FakeBuffer {
  constructor(name, length = 700, sampleRate = 100, channels = 1) {
    Object.assign(this, { name, length, sampleRate, numberOfChannels: channels, duration: length / sampleRate });
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }
  getChannelData(index) { return this.channels[index]; }
}

class FakeContext extends EventTarget {
  constructor() {
    super();
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
    this.starts = [];
    this.resumeCalls = 0;
    this.suspendCalls = 0;
    this.closeCalls = 0;
    this.decodeFailure = false;
  }
  decodeAudioData(bytes, success, failure) {
    const name = new TextDecoder().decode(bytes);
    const buffer = new FakeBuffer(name, name.includes('rain') || name.includes('cold') || name.includes('wind') ? 700 : 20);
    const operation = this.decodeFailure ? Promise.reject(new Error('decode failed')) : Promise.resolve(buffer);
    if (success || failure) operation.then(success, failure);
    return operation;
  }
  createBufferSource() { return new FakeSource(this); }
  createBuffer(channels, length, rate) { return new FakeBuffer('loop', length, rate, channels); }
  createGain() {
    const events = [];
    return { gain: { value: 1, events,
      setValueAtTime(value, time) { events.push(['set', value, time]); },
      linearRampToValueAtTime(value, time) { events.push(['ramp', value, time]); },
      cancelScheduledValues(time) { events.push(['cancel', time]); } }, connect() {}, disconnect() {} };
  }
  resume() { this.resumeCalls++; this.state = 'running'; this.dispatchEvent(new Event('statechange')); return Promise.resolve(); }
  suspend() { this.suspendCalls++; this.state = 'suspended'; this.dispatchEvent(new Event('statechange')); return Promise.resolve(); }
  close() { this.closeCalls++; this.state = 'closed'; return Promise.resolve(); }
}

function setup(t, options = {}) {
  const media = new FakeMedia(AUDIO_FILES.title);
  const context = new FakeContext();
  const storage = options.storage ?? new MemoryStorage();
  const requests = [];
  const logger = { warn() {}, debug() {}, error() {} };
  const fetch = async url => {
    requests.push(String(url));
    await options.gate;
    if (options.fetchFailure) throw new TypeError('offline');
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(filename(url)).buffer };
  };
  const audio = new GameAudio({
    mediaFactory: () => media, contextFactory: () => context,
    fetch, storage, logger, ...options,
  });
  t.after(() => audio.dispose());
  return { audio, media, context, storage, requests };
}

const starts = (context, name) => context.starts.filter(source => filename(source.buffer.name) === name);
const prepareRun = async (fixture, previousBest = 10, hasPreviousRecord = true) => {
  await fixture.audio.ready;
  await fixture.audio.unlock();
  fixture.audio.beginRun({ hasPreviousRecord, previousBest });
};

test('jump uses the cleaned derivative and other supplied audio paths are preserved', () => {
  assert.equal(filename(AUDIO_FILES.title), 'titlemugic.mp3');
  assert.equal(filename(AUDIO_FILES.jump), 'bugijump-clean.wav');
  assert.equal(filename(AUDIO_FILES.gameover), 'gameover.mp3');
  assert.equal(filename(AUDIO_FILES.highscore), 'highscore.mp3');
  assert.equal(MUTED_KEY, 'jumpbugi.web.v1.sound-muted');
});

test('the shipped jump WAV is short, unclipped PCM with silent boundaries', () => {
  const bytes = readFileSync(new URL(AUDIO_FILES.jump));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.readUInt16LE(20), 1, 'PCM format');
  assert.equal(bytes.readUInt16LE(22), 2, 'Stereo channels');
  assert.equal(bytes.readUInt32LE(24), 44100);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  const size = bytes.readUInt32LE(40);
  assert.equal(size, bytes.length - 44);
  const duration = size / (44100 * 2 * 2);
  assert.ok(duration >= 0.2 && duration <= 0.25, 'Only the first jump sweep is shipped');
  assert.equal(bytes.readInt16LE(44), 0);
  assert.equal(bytes.readInt16LE(46), 0);
  assert.equal(bytes.readInt16LE(bytes.length - 4), 0);
  assert.equal(bytes.readInt16LE(bytes.length - 2), 0);
  let peak = 0;
  for (let offset = 44; offset < bytes.length; offset += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(offset)));
  assert.ok(peak > 1000 && peak < 23000, 'The effect is audible with mixing headroom');
});

test('intro music loops across intro phases without seeking or starting a duplicate playback', async t => {
  const { audio, media } = setup(t);
  audio.setIntro(true);
  await settle();
  assert.equal(media.loop, true);
  assert.equal(media.paused, false);
  assert.equal(media.playCalls, 1);
  media.currentTime = 7;
  audio.setIntro(true);
  await settle();
  assert.equal(media.currentTime, 7);
  assert.equal(media.playCalls, 1);
  audio.setIntro(false);
  assert.equal(media.paused, true, 'Game start must stop the title track');
});

test('an autoplay rejection is contained and only a later gesture retries the intro', async t => {
  const { audio, media, context } = setup(t);
  media.behavior = count => {
    if (count === 1) throw new DOMException('User activation required', 'NotAllowedError');
  };
  audio.setIntro(true);
  await settle();
  assert.equal(audio.snapshot.blocked, true);
  assert.equal(media.playCalls, 1);
  await settle();
  assert.equal(media.playCalls, 1, 'Autoplay blocking must not create an automatic retry loop');
  await audio.unlock();
  await settle();
  assert.equal(context.state, 'running');
  assert.equal(media.paused, false);
  assert.equal(media.playCalls, 2);
  assert.equal(audio.snapshot.blocked, false);
});

test('a slow title play promise cannot leak music after game start', async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { audio, media } = setup(t);
  media.behavior = () => gate;
  audio.setIntro(true);
  audio.setIntro(false);
  release();
  await settle();
  assert.equal(media.paused, true);
  assert.equal(audio.snapshot.titlePlaying, false);
});

test('a new visit attempts intro playback again without changing player or pending data', async t => {
  const storage = new MemoryStorage();
  storage.data.set('jumpbugi.web.v1.identity', '{"player_id":"keep"}');
  storage.data.set('jumpbugi.web.v1.results', '[{"score":20}]');
  storage.data.set('jumpbugi.web.v1.cloud-pending', '[{"run_id":"keep"}]');
  const original = new Map(storage.data);
  const first = setup(t, { storage });
  first.audio.setIntro(true);
  await settle();
  first.audio.dispose();
  const second = setup(t, { storage });
  second.audio.setIntro(true);
  await settle();
  assert.equal(first.media.playCalls, 1);
  assert.equal(second.media.playCalls, 1);
  assert.equal(second.media.paused, false);
  for (const [key, value] of original) assert.equal(storage.getItem(key), value);
  assert.ok(storage.writes.every(key => key === MUTED_KEY));
});

test('effects and ambience are cached independently from title streaming', async t => {
  const { audio, requests } = setup(t);
  await audio.ready;
  assert.deepEqual(requests.map(filename).sort(), Object.entries(AUDIO_FILES)
    .filter(([name]) => name !== 'title').map(([, url]) => filename(url)).sort());
  assert.equal(audio.snapshot.effectsReady, true);
  assert.equal(audio.snapshot.ambienceReady, true);
});

test('jump effects require an active, unpaused and unfinished run', async t => {
  const fixture = setup(t);
  await fixture.audio.ready;
  await fixture.audio.unlock();
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 0);
  fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: 10 });
  fixture.audio.jump();
  fixture.audio.setPaused(true);
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 1);
  fixture.audio.setPaused(false);
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 2);
  fixture.audio.gameOver();
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 2);
});

test('collision game over sounds once and stops the old jump voice', async t => {
  const fixture = setup(t);
  await prepareRun(fixture);
  fixture.audio.jump();
  const jump = starts(fixture.context, 'bugijump-clean.wav')[0];
  fixture.audio.gameOver();
  fixture.audio.gameOver();
  fixture.audio.gameOver();
  assert.equal(starts(fixture.context, 'gameover.mp3').length, 1);
  assert.equal(jump.stopped, true);
});

test('a first result or a tied prior best never plays the high-score effect', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, false);
  fixture.audio.observeScore(1);
  fixture.audio.observeScore(100);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 0);
  fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: 10 });
  fixture.audio.observeScore(9);
  fixture.audio.observeScore(10);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 0);
});

test('a previous zero-point result qualifies and the strict crossing sounds only once per run', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, true);
  fixture.audio.observeScore(0);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 0);
  fixture.audio.observeScore(1);
  fixture.audio.observeScore(2);
  fixture.audio.observeScore(500);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 1);
});

test('the previous best is a run-start snapshot rather than a mutable live record', async t => {
  const fixture = setup(t);
  await prepareRun(fixture);
  const previous = { hasPreviousRecord: true, previousBest: 10 };
  fixture.audio.beginRun(previous);
  previous.previousBest = 999;
  fixture.audio.observeScore(11);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 1);
});

test('a record crossing and collision in the same update each sound once', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, true);
  fixture.audio.observeScore(1);
  const high = starts(fixture.context, 'highscore.mp3')[0];
  fixture.audio.gameOver();
  fixture.audio.observeScore(2);
  fixture.audio.gameOver();
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 1);
  assert.equal(starts(fixture.context, 'gameover.mp3').length, 1);
  assert.equal(high.stopped, false, 'A same-update achievement must not be cancelled by the game-over effect');
});

test('a restart resets the once-per-run game-over and record notifications', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, true);
  for (let round = 0; round < 2; round++) {
    fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: round });
    fixture.audio.observeScore(round + 1);
    fixture.audio.observeScore(round + 2);
    fixture.audio.gameOver();
    fixture.audio.gameOver();
  }
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 2);
  assert.equal(starts(fixture.context, 'gameover.mp3').length, 2);
});

test('mute suppresses sounds without replaying a missed record crossing when unmuted', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, true);
  fixture.audio.setMuted(true);
  fixture.audio.jump();
  fixture.audio.observeScore(1);
  assert.equal(fixture.context.starts.length, 0);
  fixture.audio.setMuted(false);
  await fixture.audio.unlock();
  fixture.audio.observeScore(2);
  assert.equal(starts(fixture.context, 'highscore.mp3').length, 0);
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 1);
});

test('the mute preference survives a new visit and uses only its own storage key', async t => {
  const storage = new MemoryStorage();
  storage.data.set('jumpbugi.web.v1.cloud-pending', '[{"run_id":"keep"}]');
  const first = setup(t, { storage });
  first.audio.setMuted(true);
  const second = setup(t, { storage });
  assert.equal(second.audio.snapshot.muted, true);
  second.audio.setIntro(true);
  await settle();
  assert.equal(second.media.playCalls, 0);
  assert.equal(storage.getItem('jumpbugi.web.v1.cloud-pending'), '[{"run_id":"keep"}]');
  assert.ok(storage.writes.every(key => key === MUTED_KEY));
});

test('hidden pages stop sounds and only resume title music when still in the intro', async t => {
  const fixture = setup(t);
  await fixture.audio.ready;
  await fixture.audio.unlock();
  fixture.audio.setIntro(true);
  await settle();
  fixture.media.currentTime = 6;
  fixture.audio.setVisible(false);
  assert.equal(fixture.media.paused, true);
  assert.equal(fixture.media.currentTime, 6);
  fixture.audio.setVisible(true);
  await settle();
  assert.equal(fixture.media.paused, false);
  assert.equal(fixture.media.currentTime, 6);
  fixture.audio.setIntro(false);
  fixture.audio.setVisible(false);
  fixture.audio.setVisible(true);
  await settle();
  assert.equal(fixture.media.paused, true, 'Returning to a game must not restart the intro track');
});

test('an effect that was not ready at its event never starts later in another run', async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const fixture = setup(t, { gate });
  await fixture.audio.unlock();
  fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: 0 });
  fixture.audio.jump();
  fixture.audio.observeScore(1);
  fixture.audio.gameOver();
  assert.equal(fixture.context.starts.length, 0);
  fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: 0 });
  release();
  await fixture.audio.ready;
  assert.equal(fixture.context.starts.length, 0, 'Old effects may not be queued behind decoding');
  fixture.audio.jump();
  assert.equal(starts(fixture.context, 'bugijump-clean.wav').length, 1);
});

test('effect download or decoder failure does not prevent title music or gameplay calls', async t => {
  for (const failing of ['fetch', 'decode']) {
    await t.test(failing, async t => {
      const context = new FakeContext();
      context.decodeFailure = failing === 'decode';
      const fixture = setup(t, { fetchFailure: failing === 'fetch', contextFactory: () => context });
      await fixture.audio.ready;
      await fixture.audio.unlock();
      fixture.audio.setIntro(true);
      await settle();
      assert.equal(fixture.media.paused, false);
      assert.doesNotThrow(() => {
        fixture.audio.beginRun({ hasPreviousRecord: true, previousBest: 0 });
        fixture.audio.jump();
        fixture.audio.observeScore(1);
        fixture.audio.gameOver();
      });
      assert.equal(fixture.audio.snapshot.effectsReady, false);
    });
  }
});

test('denied local storage does not stop sound controls', async t => {
  const storage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const fixture = setup(t, { storage });
  await fixture.audio.ready;
  assert.doesNotThrow(() => fixture.audio.setMuted(true));
  assert.equal(fixture.audio.snapshot.muted, true);
  assert.doesNotThrow(() => fixture.audio.setMuted(false));
  await fixture.audio.unlock();
  fixture.audio.setIntro(true);
  await settle();
  assert.equal(fixture.media.paused, false);
});

test('the replaced legacy parry preview stays outside the deployed web directory', () => {
  const wav = readFileSync(new URL('../../tools/fixtures/audio/parry-legacy.wav', import.meta.url));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(20), 1);
  const channels = wav.readUInt16LE(22), rate = wav.readUInt32LE(24);
  assert.equal(wav.readUInt16LE(34), 16);
  let peak = 0;
  for (let offset = 44; offset + 1 < wav.length; offset += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(offset)));
  const duration = (wav.length - 44) / (channels * rate * 2);
  assert.ok(duration >= 0.2 && duration <= 0.6);
  assert.ok(peak > 1000 && peak < 32767);
});

test('parry playback obeys active-run, pause, mute and game-over controls', async t => {
  const fixture = setup(t);
  const { audio, context } = fixture;
  await audio.ready;
  await audio.unlock();
  assert.equal(audio.parry(), false);
  audio.beginRun();
  assert.equal(audio.parry(), true);
  assert.equal(starts(context, 'jumpbugi_parry_flight.mp3').length, 1);
  audio.setPaused(true);
  assert.equal(audio.parry(), false);
  audio.setPaused(false);
  audio.setMuted(true);
  assert.equal(audio.parry(), false);
  audio.setMuted(false);
  audio.gameOver();
  assert.equal(audio.parry(), false);
  assert.equal(starts(context, 'jumpbugi_parry_flight.mp3').length, 1);
});

const weather = (eventId, extra = {}) => ({ state: 'ACTIVE', eventId, seasonOrdinal: 5,
  record: { actualStart: 200 }, iceContactCount: 0, ...extra });

test('all supplied event loops start only in ACTIVE and fade out completely on event end', async t => {
  const fixture = setup(t);
  const { audio, context, requests } = fixture;
  await prepareRun(fixture);
  for (const [id, name] of Object.entries(EVENT_AUDIO)) {
    audio.updateEnvironment(weather(id, { state: 'WARNING' }));
    assert.equal(audio.snapshot.ambience, null);
    audio.updateEnvironment(weather(id));
    const voice = audio.ambience;
    assert.equal(voice.name, name);
    assert.equal(voice.source.loop, true);
    assert.deepEqual(voice.gain.gain.events.at(-1), ['ramp', AUDIO_SETTINGS.volumes[name], context.currentTime + .45]);
    for (let i = 0; i < 60; i++) audio.updateEnvironment(weather(id));
    assert.equal(audio.ambience, voice, 'No duplicate loops per frame');
    context.currentTime += .2;
    audio.updateEnvironment(weather(id, { state: 'CLEANUP' }));
    assert.equal(audio.snapshot.ambience, null);
    assert.equal(voice.source.stopAt, context.currentTime + .6);
    assert.deepEqual(voice.gain.gain.events.at(-1), ['ramp', 0, context.currentTime + .6]);
    context.currentTime += .6;
    voice.source.stop();
    assert.equal(audio.snapshot.ambienceVoices, 0);
  }
  assert.equal(requests.length, Object.keys(AUDIO_FILES).length - 1, 'No per-event downloads');
});

test('rapid weather changes keep at most two voices and stop all retiring loops on pause', async t => {
  const fixture = setup(t);
  await prepareRun(fixture);
  for (let i = 0; i < 30; i++) {
    fixture.audio.updateEnvironment(weather(Object.keys(EVENT_AUDIO)[i % 4]));
    assert.ok(fixture.audio.snapshot.ambienceVoices <= 2);
  }
  fixture.audio.setPaused(true);
  assert.equal(fixture.audio.snapshot.ambienceVoices, 0);
});

test('pause, visibility and mute resume only the still active loop at its saved offset', async t => {
  const fixture = setup(t);
  const { audio, context } = fixture;
  await prepareRun(fixture);
  audio.updateEnvironment(weather('SPRING_RAIN'));
  context.currentTime = 2;
  audio.setPaused(true);
  assert.equal(audio.snapshot.ambienceVoices, 0);
  audio.setPaused(false);
  assert.equal(audio.ambience.source.offset, 2);
  audio.setVisible(false);
  audio.setVisible(true);
  await settle();
  assert.equal(audio.snapshot.ambience, 'springRain');
  audio.setMuted(true);
  assert.equal(audio.snapshot.ambienceVoices, 0);
  audio.updateEnvironment(weather('SPRING_RAIN', { state: 'NO_EVENT_FOR_SEASON' }));
  audio.setMuted(false);
  assert.equal(audio.snapshot.ambience, null);
  audio.updateEnvironment(weather('SUMMER_HEAT'));
  assert.equal(audio.snapshot.ambience, null, 'Unmapped events remain silent');
});

test('ice contact edges sound once, never catch up after mute or game over', async t => {
  const fixture = setup(t);
  const { audio, context } = fixture;
  await prepareRun(fixture);
  audio.updateEnvironment(weather('WINTER_ICE'));
  assert.equal(starts(context, 'jumpbugi_ice_slip.mp3').length, 0);
  for (let i = 0; i < 60; i++) audio.updateEnvironment(weather('WINTER_ICE', { iceContactCount: 1 }));
  assert.equal(starts(context, 'jumpbugi_ice_slip.mp3').length, 1);
  audio.updateEnvironment(weather('WINTER_ICE', { iceContactCount: 2 }));
  assert.equal(starts(context, 'jumpbugi_ice_slip.mp3').length, 2);
  audio.setMuted(true);
  audio.updateEnvironment(weather('WINTER_ICE', { iceContactCount: 3 }));
  audio.setMuted(false);
  audio.updateEnvironment(weather('WINTER_ICE', { iceContactCount: 3 }));
  audio.gameOver();
  audio.updateEnvironment(weather('WINTER_ICE', { iceContactCount: 4 }));
  assert.equal(starts(context, 'jumpbugi_ice_slip.mp3').length, 2);
});

test('death, restart, intro and disposal clear active and fading weather without changing gameplay', async t => {
  const fixture = setup(t);
  const { audio } = fixture;
  await prepareRun(fixture);
  for (const clear of [() => audio.gameOver(), () => audio.beginRun(),
    () => audio.setIntro(true), () => audio.dispose()]) {
    audio.beginRun();
    audio.updateEnvironment(weather('SPRING_RAIN'));
    audio.updateEnvironment(weather('AUTUMN_GUST'));
    clear();
    assert.equal(audio.snapshot.ambienceVoices, 0);
    assert.equal(audio.desiredAmbience, null);
  }
});

test('late decoding never replays finished weather or contact effects', async t => {
  let release;
  const fixture = setup(t, { gate: new Promise(resolve => { release = resolve; }) });
  const { audio, context } = fixture;
  await audio.unlock();
  audio.beginRun();
  audio.updateEnvironment(weather('SPRING_RAIN', { iceContactCount: 1 }));
  audio.gameOver();
  audio.beginRun();
  release();
  await audio.ready;
  audio.updateEnvironment(weather(null, { state: 'NO_EVENT_FOR_SEASON' }));
  assert.equal(context.starts.length, 0, 'No unavailable effect or finished weather may replay');
});

test('loop crossfade joins adjacent samples at its cyclic boundary and keeps duration independent of game time', () => {
  const context = new FakeContext();
  const buffer = new FakeBuffer('test', 1000, 1000, 2);
  for (const channel of buffer.channels) for (let i = 0; i < channel.length; i++) channel[i] = Math.sin(i / 27) * .3;
  const loop = prepareAmbienceLoop(context, buffer, .06);
  assert.equal(loop.length, 940);
  assert.equal(loop.numberOfChannels, 2);
  for (let c = 0; c < 2; c++) {
    const samples = loop.getChannelData(c);
    assert.ok(Math.abs(samples[0] - samples.at(-1)) < .012);
    assert.ok(Math.abs(samples[59] - samples[60]) < .012);
  }
});

test('dispose prevents later title or effect playback', async t => {
  const fixture = setup(t);
  await prepareRun(fixture, 0, true);
  fixture.audio.jump();
  fixture.audio.dispose();
  const effects = fixture.context.starts.length;
  const titlePlays = fixture.media.playCalls;
  fixture.audio.setIntro(true);
  await fixture.audio.unlock();
  fixture.audio.jump();
  fixture.audio.observeScore(1);
  fixture.audio.gameOver();
  await settle();
  assert.equal(fixture.context.starts.length, effects);
  assert.equal(fixture.media.playCalls, titlePlays);
  assert.equal(fixture.media.paused, true);
});
