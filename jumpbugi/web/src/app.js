import { GameEngine } from './engine.js?v=20261229-audio-intro-1';
import { PlayerStore, GAME_VERSION } from './storage.js?v=20261229-audio-intro-1';
import { serverConfiguration, BrowserServerSync } from './api.js?v=20261229-audio-intro-1';
import { GameAudio } from './audio.js?v=20261229-audio-intro-1';
import { SwipeInput } from './parry.js?v=20261229-audio-intro-1';
import { PARRY_MANIFEST_PATH, parryImagePaths, drawShell, drawDeflections } from './parry-renderer.js?v=20261229-audio-intro-1';
import { SEASONAL_EVENTS } from './seasonal-events.js?v=20261229-audio-intro-1';
import { SeasonalVFX, SEASONAL_ASSETS } from './seasonal-vfx.js?v=20261229-audio-intro-1';

const WIDTH = 640;
const HEIGHT = 360;
const $ = id => document.getElementById(id);
const canvas = $('game-canvas');
const context = canvas.getContext('2d', { alpha: false });
const store = new PlayerStore();
const images = new Map();
// A practice session has no server client, beginRun, result or pending queue.
const seasonalDebug = new URLSearchParams(location.search).get('seasonDebug') === '1';
const overlays = ['loading', 'ready', 'pause', 'result'];
let engine;
let manifest;
let parryAssets;
const gesture = new SwipeInput();
const crouchSources = new Set();
let observedParryCount = 0;
let introArtwork;
let phase = 'loading';
let introElapsed = 0;
let transitionElapsed = 0;
let previousTime = null;
let recorded = false;
let currentRunId = null;
let lastUI = '';
let lastRankingListKey = null;
let gameAudio;
let seasonalVfx;
let lastSeasonalStatus = '';
gameAudio = new GameAudio({ onChange: () => refreshAudioButton() });
const serverSync = new BrowserServerSync({
  ...serverConfiguration(window.location), ...(seasonalDebug ? { enabled: false } : {}),
  identity: store.identity, profiles: store.profiles,
  onChange: () => renderLeaderboard(),
});

// Read-only access to the running instance for local browser verification.
Object.defineProperty(window, '__JUMPBUGI__', {
  value: Object.freeze({ get engine() { return engine; }, get phase() { return phase; },
    get server() { return serverSync.snapshot; }, get audio() { return gameAudio.snapshot; },
    get vfx() { return seasonalVfx; }, get practice() { return seasonalDebug; } }),
});

function refreshAudioButton() {
  if (!gameAudio) return;
  const state = gameAudio.snapshot;
  const button = $('sound-button');
  const enable = state.muted || state.blocked || (!state.titlePlaying && !state.unlocked);
  const label = enable ? '소리 켜기' : '소리 끄기';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(!enable));
  button.title = label;
  $('sound-off-mark').toggleAttribute('hidden', !enable);
}

function beginAudioRun() {
  gameAudio.beginRun({
    hasPreviousRecord: store.results.some(result => result.player_id === store.identity.player_id),
    previousBest: store.best,
  });
}

export function formatTime(seconds) {
  const whole = Math.floor(Math.max(0, seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function showOverlay(name) {
  for (const value of overlays) $(value + '-overlay').hidden = value !== name;
}

function syncCanvasResolution() {
  if (!context) return;
  const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
}

function changePhase(next) {
  phase = next;
  document.body.dataset.phase = next;
  gameAudio.setIntro(next === 'splash' || next === 'ready');
  refreshUI(true);
}

function renderLeaderboard() {
  const server = serverSync.snapshot;
  const shared = server.enabled && server.leaderboard !== null;
  const busy = server.enabled && !server.offline && (server.state === 'idle' || server.state === 'syncing');
  const list = $('ranking-list');
  const note = $('ranking-note');
  const status = $('ranking-status');
  const retry = $('server-retry-button');
  $('nickname').textContent = store.identity.nickname;
  $('ranking-mode').textContent = server.enabled ? (server.cloud ? '공동 기록' : '로컬 서버 공동 기록')
    : store.isDemo ? '예시 기록' : '이 브라우저의 기록';
  $('personal-best-label').textContent = '현재 사용자 최고';
  let message = store.isDemo
    ? '첫 플레이 후 내 기록이 표시됩니다.'
    : '이 브라우저에 저장된 기록입니다.';
  if (server.enabled) {
    message = '';
    if (server.offline) message = '오프라인 모드';
    else if (server.saveIssue === 'storage') message = '기록을 이 기기에 저장하지 못했어요.';
    else if (server.saveIssue === 'rejected') message = '일부 기록은 이 기기에만 보관돼요.';
    else if (server.saveIssue === 'temporary') message = '기록을 저장하지 못했어요. 연결되면 다시 시도할게요.';
    else if (server.state === 'error' && shared) message = '공동 기록을 불러오지 못했어요.';
  }
  note.classList.toggle('server-note', server.enabled);
  note.dataset.state = server.enabled ? (server.offline ? 'offline' : server.state) : 'local';
  if (status.textContent !== message) status.textContent = message;
  retry.hidden = !server.enabled;
  const needsRetry = server.state === 'error' || server.retryableCount > 0;
  const retryLabel = needsRetry ? '다시 시도' : '새로고침';
  if (retry.textContent !== retryLabel) retry.textContent = retryLabel;
  // Keep the focused control in the DOM and tab order while an in-flight retry
  // is ignored. Replacing or natively disabling it can drop keyboard focus.
  retry.setAttribute('aria-disabled', String(busy || server.offline));
  retry.setAttribute('aria-label', needsRetry ? '기록 저장 및 공동 기록 다시 시도' : '공동 기록 새로고침');
  $('ranking-best').textContent = store.currentResults.length ? `${store.best.toLocaleString('ko-KR')}점` : '기록 없음';
  const temporaryStorage = !store.persistent || (server.enabled && !server.persistent
    && (server.pendingCount > 0 || server.nicknamePending || server.saveIssue === 'storage'));
  $('storage-note').hidden = !temporaryStorage;
  if (temporaryStorage) $('storage-note').textContent = !store.persistent
    ? '브라우저 저장소를 사용할 수 없어 닉네임과 기록은 이번 접속 동안만 보관해요.'
    : '일부 저장은 이번 접속 동안만 유지돼요. 창을 닫기 전에 연결을 확인해 주세요.';
  list.setAttribute('aria-busy', String(busy));
  list.dataset.state = !server.enabled ? 'local' : server.offline ? 'offline' : busy ? 'loading'
    : server.state === 'error' ? 'error' : shared && server.leaderboard.length ? 'ready' : 'empty';

  // Server mode never presents browser-only results as a temporary shared board.
  // null means no successful response yet; [] is a successfully loaded empty board.
  const entries = shared ? server.leaderboard : server.enabled ? null : store.leaderboard();
  const kind = entries === null ? (server.state === 'error' || server.offline ? 'error' : 'loading')
    : entries.length ? (server.enabled ? 'shared' : 'local') : 'empty';
  const rows = entries?.map(entry => ({ ...entry,
    displayName: !server.enabled && entry.player_id === store.identity.player_id
      ? store.identity.nickname : entry.nickname,
  }));
  const key = JSON.stringify([kind, rows?.map(entry => [entry.displayName, entry.score, formatTime(entry.survival_time)])]);
  if (key === lastRankingListKey) return;
  lastRankingListKey = key;
  const scrollTop = list.scrollTop;
  if (kind === 'loading') {
    list.replaceChildren(...Array.from({ length: 5 }, () => {
      const item = document.createElement('li');
      item.className = 'ranking-skeleton';
      item.setAttribute('aria-hidden', 'true');
      const number = document.createElement('span');
      number.className = 'rank-number';
      const numberLine = document.createElement('span');
      numberLine.className = 'skeleton-line';
      number.append(numberLine);
      const name = document.createElement('div');
      name.className = 'rank-name';
      for (const className of ['skeleton-name', 'skeleton-time']) {
        const line = document.createElement('span');
        line.className = `skeleton-line ${className}`;
        name.append(line);
      }
      const score = document.createElement('span');
      score.className = 'rank-score';
      const scoreLine = document.createElement('span');
      scoreLine.className = 'skeleton-line skeleton-score';
      score.append(scoreLine);
      item.append(number, name, score);
      return item;
    }));
  } else if (kind === 'empty' || kind === 'error') {
    const item = document.createElement('li');
    item.className = kind === 'error' ? 'ranking-error' : 'ranking-empty';
    item.textContent = kind === 'error' ? '공동 기록을 불러오지 못했어요.'
      : server.enabled ? '아직 공동 기록이 없어요.' : '아직 플레이 기록이 없어요.';
    list.replaceChildren(item);
  } else list.replaceChildren(...rows.map((entry, index) => {
    const item = document.createElement('li');
    const number = document.createElement('span');
    number.className = 'rank-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const name = document.createElement('div');
    name.className = 'rank-name';
    const nickname = document.createElement('strong');
    nickname.textContent = entry.displayName;
    nickname.title = entry.displayName;
    const time = document.createElement('span');
    time.textContent = `달린 시간 ${formatTime(entry.survival_time)}`;
    name.append(nickname, time);
    const score = document.createElement('span');
    score.className = 'rank-score';
    score.textContent = entry.score.toLocaleString('ko-KR');
    item.append(number, name, score);
    return item;
  }));
  list.scrollTop = scrollTop;
}

function canEditNickname() {
  return phase === 'ready' || phase === 'gameover';
}

function closeNicknameEditor() {
  $('nickname-form').hidden = true;
  $('nickname-edit-button').setAttribute('aria-expanded', 'false');
  if (!$('nickname-edit-button').disabled) $('nickname-edit-button').focus({ preventScroll: true });
}

function editNickname() {
  if (!canEditNickname() || !$('nickname-form').hidden) return;
  $('nickname-input').value = store.identity.nickname;
  $('nickname-input').removeAttribute('aria-invalid');
  $('nickname-error').textContent = '';
  $('nickname-form').hidden = false;
  $('nickname-edit-button').setAttribute('aria-expanded', 'true');
  $('nickname-input').focus({ preventScroll: true });
  $('nickname-input').select();
}

function saveNickname(event) {
  event.preventDefault();
  if (!canEditNickname() || $('nickname-form').hidden) return;
  const result = store.setNickname($('nickname-input').value);
  if (!result.ok) {
    $('nickname-error').textContent = result.error;
    $('nickname-input').setAttribute('aria-invalid', 'true');
    $('nickname-input').focus({ preventScroll: true });
    return;
  }
  closeNicknameEditor();
  if (result.changed) void serverSync.syncIdentity(store.identity);
  renderLeaderboard();
}

function refreshUI(force = false) {
  const paused = !!engine?.paused;
  const score = engine?.score ?? 0;
  const elapsed = engine?.elapsed ?? 0;
  const key = `${phase}:${paused}:${score}:${Math.floor(elapsed)}`;
  if (!force && key === lastUI) return;
  lastUI = key;
  document.body.dataset.paused = String(paused);
  const nicknameEnabled = canEditNickname();
  for (const id of ['nickname-edit-button', 'nickname-input', 'nickname-save-button', 'nickname-cancel-button']) {
    $(id).disabled = !nicknameEnabled;
  }
  if (!nicknameEnabled && !$('nickname-form').hidden) closeNicknameEditor();
  $('score').textContent = score.toLocaleString('ko-KR');
  $('elapsed').textContent = formatTime(elapsed);
  if (phase === 'loading') showOverlay('loading');
  else if (phase === 'ready') showOverlay('ready');
  else if (phase === 'transition') showOverlay('ready');
  else if (phase === 'gameover') showOverlay('result');
  else if (paused) showOverlay('pause');
  else showOverlay(null);
}

function start() {
  if (phase !== 'ready') return;
  beginAudioRun();
  currentRunId = seasonalDebug ? null : serverSync.beginRun({ gameVersion: GAME_VERSION });
  transitionElapsed = 0;
  changePhase('transition');
  canvas.focus({ preventScroll: true });
}

function restart() {
  if (phase !== 'gameover') return;
  engine.reset();
  resetPlayerInput();
  observedParryCount = 0;
  seasonalVfx.reset();
  beginAudioRun();
  currentRunId = seasonalDebug ? null : serverSync.beginRun({ gameVersion: GAME_VERSION });
  recorded = false;
  changePhase('playing');
  canvas.focus({ preventScroll: true });
}

function jump() {
  if (phase === 'ready') start();
  else if (phase === 'playing' && !engine.paused && !engine.gameOver && engine.jump()) gameAudio.jump();
}

function togglePause() {
  if (phase !== 'playing' || engine.gameOver) return;
  engine.togglePause();
  gameAudio.setPaused(engine.paused);
  refreshUI(true);
  if (!engine.paused) canvas.focus({ preventScroll: true });
}

function pauseForBackground() {
  previousTime = null;
  resetPlayerInput();
  if (phase === 'playing' && !engine.gameOver) {
    engine.setPaused(true);
    gameAudio.setPaused(true);
    refreshUI(true);
  }
}

function finishRun() {
  if (recorded) return;
  recorded = true;
  resetPlayerInput();
  gameAudio.gameOver();
  if (seasonalDebug) {
    changePhase('gameover');
    canvas.focus({ preventScroll: true });
    return;
  }
  const result = store.recordRun({
    score: engine.score, survival_time: engine.elapsed,
    death_obstacle: engine.obstacle?.name,
    max_speed: engine.speedMultiplier,
    ...(currentRunId ? { run_id: currentRunId } : {}),
    device_type: matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop',
  });
  renderLeaderboard();
  changePhase('gameover');
  // Keyboard users can immediately restart; canvas retains focus for Enter.
  canvas.focus({ preventScroll: true });
  if (result) void serverSync.submit(result);
}

function drawBackground(index, x, alpha = 1) {
  if (alpha <= 0) return;
  const asset = manifest.backgrounds[index];
  const image = images.get(asset.file);
  context.globalAlpha = alpha;
  const offset = Math.floor(x);
  context.drawImage(image, offset, 0, asset.width, HEIGHT);
  context.drawImage(image, offset + asset.width, 0, asset.width, HEIGHT);
  context.globalAlpha = 1;
}

function drawFrame(frame, x, y) {
  context.drawImage(images.get(frame.file), Math.trunc(x), Math.trunc(y));
}

function prepareIntroArtwork(image) {
  const surface = document.createElement('canvas');
  surface.width = image.naturalWidth;
  surface.height = image.naturalHeight;
  const introContext = surface.getContext('2d', { willReadFrequently: true });
  if (!introContext) return image;
  introContext.fillStyle = '#fff';
  introContext.fillRect(0, 0, surface.width, surface.height);
  introContext.drawImage(image, 0, 0);
  const pixels = introContext.getImageData(0, 0, surface.width, surface.height);
  const { data } = pixels;
  const { width, height } = surface;
  const visited = new Uint8Array(width * height);
  const queue = new Uint32Array(width * height);
  let head = 0;
  let tail = 0;
  const visit = index => {
    if (visited[index]) return;
    visited[index] = 1;
    const offset = index * 4;
    const minimum = Math.min(data[offset], data[offset + 1], data[offset + 2]);
    const maximum = Math.max(data[offset], data[offset + 1], data[offset + 2]);
    if (minimum < 220 || maximum - minimum > 35) return;
    const progress = Math.min(1, (minimum - 220) / 25);
    const blend = progress * progress * (3 - 2 * progress);
    for (let channel = 0; channel < 3; channel++) {
      data[offset + channel] += (255 - data[offset + channel]) * blend;
    }
    queue[tail++] = index;
  };
  // Only flatten near-white background connected to the outside edge. Keep
  // the original PNG and the enclosed artwork, highlights and proportions.
  for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  introContext.putImageData(pixels, 0, 0);
  return surface;
}

function draw() {
  context.fillStyle = '#fff';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  if (phase === 'splash') {
    const image = introArtwork;
    // Show the entire original 4:3 introduction within the wider game field.
    const scale = Math.min(WIDTH / image.width, HEIGHT / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    context.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
    return;
  }
  if (phase === 'ready') {
    const frame = Math.floor(introElapsed * 60 / 6) % manifest.player.frames.length;
    drawFrame(manifest.player.frames[frame], engine.playerX, engine.playerY);
    return;
  }
  if (phase === 'transition') {
    const progress = Math.min(transitionElapsed / 1.25, 1);
    const alpha = progress * progress * (3 - 2 * progress);
    drawBackground(0, engine.backgroundX, alpha);
    const frame = Math.floor(introElapsed * 60 / 6) % manifest.player.frames.length;
    drawFrame(manifest.player.frames[frame], engine.playerX, engine.playerY);
    return;
  }
  drawBackground(engine.backgroundFrom, engine.backgroundX);
  drawBackground(engine.backgroundTo, engine.backgroundX, engine.backgroundAlpha);
  seasonalVfx.drawGround(context, engine);
  for (const part of engine.drawParts) {
    const frames = manifest.obstacles[part.name].frames;
    drawFrame(frames[part.frame % frames.length], part.x, part.y);
  }
  drawDeflections(context, engine, images);
  if (!drawShell(context, engine, images, parryAssets)) {
    drawFrame(manifest.player.frames[engine.playerFrame], engine.playerX, engine.playerY);
  }
  seasonalVfx.drawForeground(context, engine);
  seasonalVfx.drawHUD(context, engine);
}

function refreshSeasonalStatus() {
  const event = engine.seasonal;
  const status = ['WARNING', 'ACTIVE'].includes(event.state)
    ? `${event.eventName}${event.state === 'WARNING' ? ' 예고' : ''}` : '';
  if (status !== lastSeasonalStatus) {
    $('seasonal-status').textContent = status;
    lastSeasonalStatus = status;
  }
  if (seasonalDebug) {
    $('seasonal-debug-status').textContent = `${event.seasonOrdinal}번째 계절 · ${event.state}`;
    $('seasonal-force').disabled = phase !== 'playing' || engine.gameOver;
    $('seasonal-clear').disabled = phase !== 'playing' || engine.gameOver;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !engine || phase === 'loading') { previousTime = null; return; }
  const dt = previousTime === null ? 0 : Math.max(0, (now - previousTime) / 1000);
  previousTime = now;
  if (phase === 'splash') {
    introElapsed += dt;
    if (introElapsed >= 2) { introElapsed = 0; changePhase('ready'); }
  } else if (phase === 'ready') introElapsed += dt;
  else if (phase === 'transition') {
    introElapsed += dt;
    transitionElapsed += dt;
    engine.scrollBackground(Math.min(dt, 0.1));
    if (transitionElapsed + 1e-9 >= 1.25) {
      engine.animationTick = (introElapsed * 60) % (manifest.player.frames.length * 6);
      changePhase('playing');
    }
  } else if (phase === 'playing') {
    engine.update(dt);
    if (engine.parryCount > observedParryCount) gameAudio.parry();
    observedParryCount = engine.parryCount;
    gameAudio.updateEnvironment(engine.seasonal);
    seasonalVfx.update(Math.min(dt, 0.1), engine);
    gameAudio.observeScore(engine.score);
    if (engine.gameOver) finishRun();
  }
  draw();
  refreshUI();
  refreshSeasonalStatus();
}

async function load() {
  renderLeaderboard();
  changePhase('loading');
  try {
    if (!context) throw new Error('Canvas를 지원하지 않는 브라우저입니다.');
    syncCanvasResolution();
    const response = await fetch('./assets/manifest.json');
    if (!response.ok) throw new Error(`자산 목록을 읽지 못했어요 (${response.status}).`);
    manifest = await response.json();
    const parryResponse = await fetch(PARRY_MANIFEST_PATH);
    if (!parryResponse.ok) throw new Error('등딱지 이미지를 읽지 못했어요.');
    parryAssets = await parryResponse.json();
    const paths = [...new Set([manifest.intro.file, ...manifest.backgrounds.map(asset => asset.file),
      ...manifest.player.frames.map(asset => asset.file),
      ...Object.values(manifest.obstacles).flatMap(asset => asset.frames.map(frame => frame.file)),
      ...SEASONAL_ASSETS, ...parryImagePaths(parryAssets)])];
    let loaded = 0;
    await Promise.all(paths.map(path => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        images.set(path, image);
        loaded++;
        $('loading-detail').textContent = `이미지 불러오는 중 · ${Math.round(loaded / paths.length * 100)}%`;
        resolve();
      };
      image.onerror = () => reject(new Error(`이미지를 읽지 못했어요: ${path}`));
      image.src = new URL(path, document.baseURI).href;
    })));
    introArtwork = prepareIntroArtwork(images.get(manifest.intro.file));
    engine = new GameEngine(manifest, { seasonalDebug, parryAssets });
    seasonalVfx = new SeasonalVFX({ images,
      compact: matchMedia('(pointer: coarse), (max-width: 700px)').matches });
    if (seasonalDebug) {
      $('seasonal-debug').hidden = false;
      for (const [id, definition] of Object.entries(SEASONAL_EVENTS)) {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = definition.name;
        $('seasonal-select').append(option);
      }
    }
    changePhase('splash');
    draw();
    requestAnimationFrame(frame);
  } catch (error) {
    $('loading-text').textContent = '게임을 불러오지 못했어요';
    $('loading-detail').textContent = location.protocol === 'file:' ? 'web 폴더의 실행 파일이나 로컬 서버로 접속해주세요.' : error.message;
    $('loading-text').classList.remove('visually-hidden');
    $('loading-detail').classList.remove('visually-hidden');
    document.querySelector('.loading-spinner').hidden = true;
    $('reload-button').hidden = false;
    console.error(error);
  }
}

function unlockAudio(event) {
  if (!event.isTrusted || event.target.closest?.('#sound-button')) return;
  if (event.type === 'pointerdown' && (!event.isPrimary || event.button !== 0)) return;
  if (event.type === 'keydown' && (event.repeat || event.ctrlKey || event.metaKey || event.altKey
      || event.isComposing || event.code === 'Tab'
      || ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(event.code))) return;
  void gameAudio.unlock().catch(() => {});
}
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

document.addEventListener('keydown', event => {
  if (!$('nickname-form').hidden) return;
  if (event.repeat) {
    if (phase === 'playing' && event.code === 'ArrowDown') event.preventDefault();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
  if (event.code === 'Tab' || ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(event.code)) return;
  if (event.target.closest('button, a, summary') && event.code !== 'Escape') return;
  if (phase === 'ready') { event.preventDefault(); start(); }
  else if (phase === 'playing' && event.code === 'Escape') { event.preventDefault(); togglePause(); }
  else if (phase === 'playing' && event.code === 'Space') { event.preventDefault(); jump(); }
  else if (phase === 'playing' && event.code === 'ArrowDown') {
    event.preventDefault(); holdCrouch('keyboard');
  }
  else if (phase === 'gameover' && event.code === 'Enter') { event.preventDefault(); restart(); }
  else if (['Space', 'ArrowUp', 'ArrowDown'].includes(event.code) && event.target === canvas) event.preventDefault();
});
document.addEventListener('keyup', event => {
  if (event.code === 'ArrowDown') releaseCrouch('keyboard');
});

function holdCrouch(source) {
  if (phase !== 'playing' || engine.paused || engine.gameOver) return;
  if (crouchSources.has(source)) return;
  if (!crouchSources.size && !engine.setCrouching(true)) return;
  crouchSources.add(source);
}
function releaseCrouch(source) {
  crouchSources.delete(source);
  if (!crouchSources.size) engine?.setCrouching(false);
}
function resetPlayerInput() {
  gesture.cancel();
  crouchSources.clear();
  engine?.setCrouching(false);
}
const pointerData = event => ({ pointerId: event.pointerId,
  x: event.clientX, y: event.clientY, time: event.timeStamp });
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  if (event.pointerType === 'mouse' || phase === 'ready') { jump(); return; }
  if (phase !== 'playing' || engine.paused || engine.gameOver) return;
  if (gesture.begin(pointerData(event))) canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!event.isPrimary || event.pointerType === 'mouse') return;
  if (gesture.move(pointerData(event)) === 'crouch') holdCrouch('touch');
});
canvas.addEventListener('pointerup', event => {
  if (!event.isPrimary || event.pointerType === 'mouse') return;
  const action = gesture.end(pointerData(event));
  releaseCrouch('touch');
  if (action === 'jump') jump();
  if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
});
const cancelPointer = () => { gesture.cancel(); releaseCrouch('touch'); };
canvas.addEventListener('pointercancel', cancelPointer);
canvas.addEventListener('lostpointercapture', cancelPointer);
canvas.addEventListener('contextmenu', event => event.preventDefault());
canvas.addEventListener('dragstart', event => event.preventDefault());
canvas.addEventListener('touchmove', event => event.preventDefault(), { passive: false });
$('start-button').addEventListener('click', start);
$('restart-button').addEventListener('click', restart);
$('seasonal-force').addEventListener('click', () => {
  if (seasonalDebug && phase === 'playing' && !engine.gameOver) {
    engine.forceSeasonalEvent($('seasonal-select').value,
      { direction: Number($('seasonal-direction').value) });
  }
});
$('seasonal-clear').addEventListener('click', () => {
  if (seasonalDebug && phase === 'playing' && !engine.gameOver) engine.clearSeasonalEvent();
});
$('resume-button').addEventListener('click', togglePause);
$('reload-button').addEventListener('click', () => location.reload());
$('sound-button').addEventListener('click', event => {
  event.stopPropagation();
  void gameAudio.toggle().catch(() => {});
});
$('nickname-edit-button').addEventListener('click', editNickname);
$('nickname-form').addEventListener('submit', saveNickname);
$('nickname-cancel-button').addEventListener('click', closeNicknameEditor);
$('server-retry-button').addEventListener('click', () => {
  if (!serverSync.enabled || serverSync.snapshot.offline || ['idle', 'syncing'].includes(serverSync.snapshot.state)) return;
  void serverSync.retry({ manual: true });
});
$('nickname-form').addEventListener('keydown', event => {
  event.stopPropagation();
  if (event.isComposing || event.keyCode === 229) {
    if (event.key === 'Enter') event.preventDefault();
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    closeNicknameEditor();
  }
});
$('nickname-input').addEventListener('input', () => {
  $('nickname-input').removeAttribute('aria-invalid');
  $('nickname-error').textContent = '';
});
document.addEventListener('visibilitychange', () => {
  gameAudio.setVisible(!document.hidden);
  if (document.hidden) { pauseForBackground(); return; }
  previousTime = null;
  const server = serverSync.snapshot;
  if (server.enabled && !server.offline && !server.retryScheduled
      && (server.retryableCount > 0 || server.nicknamePending
        || (server.state === 'error' && !server.rejectedCount))) void serverSync.retry();
});
window.addEventListener('blur', pauseForBackground);
window.addEventListener('pagehide', () => { gameAudio.setVisible(false); });
window.addEventListener('pageshow', () => { gameAudio.setVisible(!document.hidden); });
window.addEventListener('resize', syncCanvasResolution);
if (serverSync.enabled) {
  window.addEventListener('offline', () => { serverSync.setOnline(false); });
  window.addEventListener('online', () => { void serverSync.setOnline(true); });
  if (navigator.onLine === false) serverSync.setOnline(false);
  void serverSync.retry();
}
gameAudio.setVisible(!document.hidden);
refreshAudioButton();
load();
