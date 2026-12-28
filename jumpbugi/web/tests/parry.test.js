import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameEngine, RULES, masksOverlap } from '../src/engine.js';
import { ShellParry, SwipeInput, PARRY_CONFIG, PARRYABLE } from '../src/parry.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
const parryAssets = JSON.parse(readFileSync(new URL('../assets/parry/manifest.json', import.meta.url)));
const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
const part = { name: 'sj.png', frame: 0, x: 90, y: 300 };
const asset = manifest.obstacles[part.name];

function game(options = {}) {
  const value = new GameEngine(manifest, { random: () => 0.9, seasonalRandom: () => 0.9,
    seasonalConfig: { seasonEventProbability: 0 }, parryAssets, ...options });
  value.obstacle.x = 1e6;
  return value;
}

function advance(value, seconds, hz = 120) {
  for (let remaining = seconds; remaining > 1e-9;) {
    const dt = Math.min(remaining, 1 / hz);
    value.update(dt);
    remaining -= dt;
  }
}

function placeContact(value, name = 'sj.png') {
  value.spawnObstacle(name);
  const body = value.playerBody;
  const obstacle = value.obstacle;
  const mask = manifest.obstacles[name].frames[0].mask;
  let contact = null;
  for (let x = value.playerX + manifest.player.width; x > value.playerX - obstacle.width; x--) {
    if (masksOverlap(body.mask, body.x, body.y, mask, x, obstacle.y)) { contact = x; break; }
  }
  assert.notEqual(contact, null, `${name} has an actual alpha-mask contact with the current player body`);
  obstacle.x = contact - 2;
  return obstacle;
}

test('five yaw frames and the valid parry interval use the same 250 ms clock', () => {
  const shell = new ShellParry();
  assert.equal(shell.press(), true);
  const samples = [];
  for (let frame = 0; frame < 5; frame++) {
    samples.push(shell.frame);
    assert.equal(shell.rotating, true);
    assert.equal(shell.canParry(), true);
    shell.advance(PARRY_CONFIG.duration / 5);
  }
  assert.deepEqual(samples, [0, 1, 2, 3, 4]);
  assert.equal(shell.rotating, false);
  assert.equal(shell.canParry(), false);
  assert.equal(shell.frame, 4, 'a held crouch retains the last supplied pose');
  assert.equal(shell.remaining, 0);
});

test('held input and rapid release/repress cannot extend or repeat a parry window', () => {
  const shell = new ShellParry();
  shell.press();
  shell.advance(0.1);
  assert.equal(shell.press(), false);
  near(shell.elapsed, 0.1);
  shell.release();
  assert.equal(shell.canParry(), false);
  shell.press();
  assert.equal(shell.rotating, false, 'a new held crouch inside cooldown has no parry window');
  shell.advance(PARRY_CONFIG.cooldown + 0.1);
  assert.equal(shell.rotating, false, 'holding past cooldown never automatically rearms');
  shell.release();
  shell.press();
  assert.equal(shell.canParry(), true);
  assert.equal(shell.attempts, 2);
});

test('a successful deflection consumes one input and travels right/up with gravity and rotation', () => {
  const shell = new ShellParry({}, () => 0.75);
  shell.press();
  shell.deflect(part, asset, 700);
  assert.equal(shell.canParry(), false);
  assert.equal(shell.successes, 1);
  const initial = { ...shell.deflections[0] };
  assert.equal(initial.isParried, true);
  assert.ok(initial.velocityX > 0 && initial.velocityY < 0);
  shell.advance(0.1);
  const flying = shell.deflections[0];
  assert.ok(flying.x > initial.x && flying.y < initial.y);
  assert.ok(flying.velocityY > initial.velocityY);
  assert.ok(flying.rotation > initial.rotation);
});

test('deflection physics agrees at 30/60/120 Hz and old effects expire', () => {
  const snapshots = [30, 60, 120].map(hz => {
    const shell = new ShellParry({}, () => 0.75);
    shell.press(); shell.deflect(part, asset, 440);
    for (let n = 0; n < hz / 2; n++) shell.advance(1 / hz);
    return shell.deflections[0];
  });
  for (const value of snapshots) {
    near(value.x, snapshots[0].x);
    near(value.y, snapshots[0].y);
    near(value.rotation, snapshots[0].rotation);
  }
  const shell = new ShellParry();
  shell.press(); shell.deflect(part, asset, 440);
  shell.advance(PARRY_CONFIG.deflectionLifetime + 0.01);
  assert.equal(shell.deflections.length, 0);
});

test('visual effect storage stays bounded and stop removes old deflections', () => {
  const shell = new ShellParry({ maxDeflections: 3 });
  for (let n = 0; n < 10; n++) shell.deflect({ ...part, x: n }, asset, 440);
  assert.equal(shell.deflections.length, 3);
  shell.stop();
  assert.equal(shell.deflections.length, 0);
  assert.equal(shell.held, false);
  assert.equal(shell.canParry(), false);
});

test('a short touch produces a jump only on release', () => {
  const input = new SwipeInput();
  assert.equal(input.begin({ pointerId: 1, x: 20, y: 20, time: 100 }), true);
  assert.equal(input.move({ pointerId: 1, x: 24, y: 26 }), 'none');
  assert.equal(input.end({ pointerId: 1, x: 24, y: 26, time: 220 }), 'jump');
  assert.equal(input.end({ pointerId: 1, x: 24, y: 26, time: 221 }), 'none');
});

test('25 CSS pixels down starts crouching once and release cannot become a jump', () => {
  const input = new SwipeInput();
  input.begin({ pointerId: 1, x: 100, y: 100, time: 0 });
  assert.equal(input.move({ pointerId: 1, x: 102, y: 124 }), 'none');
  assert.equal(input.move({ pointerId: 1, x: 102, y: 125 }), 'crouch');
  assert.equal(input.move({ pointerId: 1, x: 106, y: 180 }), 'none');
  assert.equal(input.end({ pointerId: 1, x: 106, y: 180, time: 200 }), 'release');
});

test('upward, horizontal, dominant diagonal drags and long holds do not trigger either action', () => {
  for (const [x, y] of [[140, 100], [100, 50], [140, 130]]) {
    const input = new SwipeInput();
    input.begin({ pointerId: 1, x: 100, y: 100, time: 0 });
    assert.equal(input.move({ pointerId: 1, x, y }), 'none');
    assert.equal(input.end({ pointerId: 1, x, y, time: 200 }), 'none');
  }
  const input = new SwipeInput();
  input.begin({ pointerId: 1, x: 100, y: 100, time: 0 });
  assert.equal(input.end({ pointerId: 1, x: 100, y: 100, time: PARRY_CONFIG.tapMilliseconds + 1 }), 'none');
});

test('secondary pointers are ignored and cancellation clears a held swipe', () => {
  const input = new SwipeInput();
  input.begin({ pointerId: 1, x: 20, y: 20, time: 0 });
  assert.equal(input.begin({ pointerId: 2, x: 20, y: 20, time: 0 }), false);
  assert.equal(input.move({ pointerId: 2, x: 20, y: 60 }), 'none');
  assert.equal(input.end({ pointerId: 2, x: 20, y: 20, time: 30 }), 'none');
  assert.equal(input.move({ pointerId: 1, x: 20, y: 60 }), 'crouch');
  assert.equal(input.cancel(), true);
  assert.equal(input.end({ pointerId: 1, x: 20, y: 60, time: 100 }), 'none');
  assert.equal(input.begin({ pointerId: 3, x: 20, y: 20, time: 100 }), true);
});

test('a coalesced final downward position never falls back to a tap', () => {
  const input = new SwipeInput();
  input.begin({ pointerId: 1, x: 100, y: 100, time: 0 });
  assert.equal(input.end({ pointerId: 1, x: 100, y: 140, time: 100 }), 'release');
});

test('engine states expose the nonrepeating yaw animation and return to running on release', () => {
  const value = game();
  assert.equal(value.playerState, 'RUNNING');
  assert.equal(value.setCrouching(true), true);
  assert.equal(value.playerState, 'PARRY');
  assert.equal(value.parryFrame, 0);
  advance(value, PARRY_CONFIG.duration);
  assert.equal(value.playerState, 'CROUCH');
  assert.equal(value.parryFrame, 4);
  advance(value, 0.5);
  assert.equal(value.playerState, 'CROUCH');
  assert.equal(value.setCrouching(false), true);
  assert.equal(value.playerState, 'RUNNING');
});

test('shell collision shape is fixed through all five frames and shares the running ground line', () => {
  const value = game();
  const running = value.playerBody;
  const bottom = running.y + running.mask.height;
  value.setCrouching(true);
  const first = value.playerBody;
  assert.ok(first.mask.height < running.mask.height);
  for (let frame = 0; frame < 5; frame++) {
    const body = value.playerBody;
    assert.deepEqual(body, first);
    near(body.y + body.mask.height, value.groundY + parryAssets.groundOffset);
    advance(value, PARRY_CONFIG.duration / 5);
  }
  assert.ok(Math.abs(bottom - (first.y + first.mask.height)) <= 1, 'same visible foot line');
});

test('jumping rejects crouch and crouching rejects jump without changing the original trajectory', () => {
  const value = game();
  value.jump();
  const gravity = value.jumpGravity;
  assert.equal(value.setCrouching(true), false);
  assert.equal(value.playerState, 'JUMPING');
  assert.equal(value.jumpGravity, gravity);
  advance(value, 1);
  value.setCrouching(true);
  assert.equal(value.jump(), false);
  assert.equal(value.playerY, value.groundY);
});

test('one real alpha-mask collision awards exactly twenty and never the normal pass bonus', () => {
  const value = game();
  value.setCrouching(true);
  placeContact(value);
  value.update(1 / 120);
  assert.equal(value.gameOver, false);
  assert.equal(value.parryCount, 1);
  assert.equal(value.score, PARRY_CONFIG.bonus);
  assert.equal(value.deflections.length, 1);
  value.obstacle.x = 1e6;
  advance(value, 2);
  assert.equal(value.parryCount, 1);
  assert.equal(value.score - Math.floor(value.elapsed + 1e-9), PARRY_CONFIG.bonus);
  assert.equal(value.deflections.length, 0);
});

test('an early expired parry and early release leave ground collisions lethal', () => {
  for (const release of [false, true]) {
    const value = game();
    value.setCrouching(true);
    if (release) value.setCrouching(false);
    else advance(value, PARRY_CONFIG.duration + 0.01);
    placeContact(value);
    value.update(1 / 120);
    assert.equal(value.gameOver, true);
    assert.equal(value.parryCount, 0);
  }
});

test('nonparryable hole obstacles do not become invulnerable shell targets', () => {
  const value = game();
  assert.equal(PARRYABLE.sj_escape, false);
  value.setCrouching(true);
  placeContact(value, 'sj_escape');
  value.update(1 / 120);
  assert.equal(value.gameOver, true);
  assert.equal(value.parryCount, 0);
});

test('the unchanged low flying placement requires a jump or timed parry, not an ordinary held crouch', () => {
  for (const name of ['chicken_white_flying', 'chicken_brown_flying']) {
    const run = game(); run.random = () => 0;
    run.spawnObstacle(name); run.obstacle.x = run.playerX + 90;
    for (let frame = 0; frame < 60 && !run.gameOver; frame++) run.update(1 / 120);
    assert.equal(run.gameOver, true, `${name} still requires a response when running`);
    const crouch = game(); crouch.random = () => 0;
    crouch.setCrouching(true); advance(crouch, PARRY_CONFIG.duration + 0.01);
    crouch.spawnObstacle(name); crouch.obstacle.x = crouch.playerX + 90;
    for (let frame = 0; frame < 60 && !crouch.gameOver; frame++) crouch.update(1 / 120);
    assert.equal(crouch.gameOver, true, `${name} remains dangerous to an ordinary crouch`);
    assert.equal(crouch.parryCount, 0);
    const parry = game(); parry.random = () => 0;
    parry.setCrouching(true); placeContact(parry, name); parry.update(1 / 120);
    assert.equal(parry.gameOver, false, `${name} can be parried with its original position`);
    assert.equal(parry.parryCount, 1);
    let jumpWorks = false;
    for (let threshold = 100; threshold <= 400 && !jumpWorks; threshold += 10) {
      const jump = game(); jump.random = () => 0;
      const obstacle = jump.spawnObstacle(name); let jumped = false;
      for (let frame = 0; frame < 240 && !jump.gameOver && !obstacle.passed; frame++) {
        if (!jumped && obstacle.x <= jump.playerX + threshold) { jump.jump(); jumped = true; }
        jump.update(1 / 120);
      }
      jumpWorks = !jump.gameOver && obstacle.passed;
    }
    assert.equal(jumpWorks, true, `${name} retains a valid original jump response`);
  }
});

test('actual early and late contact decisions agree at 30/60/120 Hz under base and tailwind speed', () => {
  for (const hz of [30, 60, 120]) for (const gust of [false, true]) for (const delay of [0.2, 0.3]) {
    const value = game({ seasonalDebug: true });
    value.elapsed = 8 * RULES.slotSeconds;
    if (gust) value.forceSeasonalEvent('AUTUMN_GUST', { direction: 1 });
    value.setCrouching(true);
    const obstacle = placeContact(value);
    obstacle.x += value.worldPixelsPerSecond * delay;
    advance(value, 0.4, hz);
    assert.equal(value.parryCount, delay < PARRY_CONFIG.duration ? 1 : 0,
      `${hz} Hz ${gust ? 'tailwind' : 'base'} ${delay}s contact`);
    assert.equal(value.gameOver, delay > PARRY_CONFIG.duration);
  }
});

test('parry expiry and frame selection agree at 30/60/120 Hz', () => {
  for (const hz of [30, 60, 120]) {
    const value = game();
    value.setCrouching(true);
    advance(value, PARRY_CONFIG.duration - 0.001, hz);
    assert.equal(value.playerState, 'PARRY');
    assert.equal(value.parryFrame, 4);
    advance(value, 0.001, hz);
    assert.equal(value.playerState, 'CROUCH');
    assert.equal(value.parryRemaining, 0);
  }
});

test('pause freezes parry timers and projectiles; restart restores fresh input and state', () => {
  const value = game();
  value.setCrouching(true); placeContact(value); value.update(1 / 120);
  const before = JSON.stringify({ elapsed: value.parryElapsed, frame: value.parryFrame, flying: value.deflections });
  value.setPaused(true); value.update(2);
  assert.equal(JSON.stringify({ elapsed: value.parryElapsed, frame: value.parryFrame, flying: value.deflections }), before);
  value.reset();
  assert.equal(value.playerState, 'RUNNING');
  assert.equal(value.parryCount, 0);
  assert.deepEqual(value.deflections, []);
  assert.equal(value.setCrouching(true), true);
  assert.equal(value.playerState, 'PARRY');
});

test('crouch and successful parry preserve active seasonal event state and heat', () => {
  const value = game({ seasonalDebug: true });
  value.forceSeasonalEvent('SUMMER_HEAT');
  value.seasonal.heat = 80; value.seasonal.overheated = true;
  const event = value.seasonal.eventId;
  value.setCrouching(true); placeContact(value); value.update(1 / 120);
  assert.equal(value.seasonal.eventId, event);
  assert.equal(value.seasonal.state, 'ACTIVE');
  assert.ok(value.seasonal.heat >= 80);
  assert.equal(value.seasonal.overheated, true);
});

test('one input cannot parry two simultaneously colliding group members or make the others harmless', () => {
  const value = game();
  value.elapsed = 8 * RULES.slotSeconds;
  value.setCrouching(true);
  value.spawnObstacle('sj_pair');
  value.obstacle.x = value.playerX + 10;
  value.update(1 / 120);
  assert.equal(value.parryCount, 1);
  assert.equal(value.score, PARRY_CONFIG.bonus);
  assert.equal(value.gameOver, true, 'the other real member remains lethal');
  assert.equal(value.obstacle.members.filter(member => member.isParried).length, 1);
});

test('a stalled frame does not stretch the real-time parry interval', () => {
  const value = game();
  value.setCrouching(true); placeContact(value);
  value.update(0.4);
  assert.equal(value.parryCount, 0);
  assert.equal(value.gameOver, true);
});

test('terrain contact stays nonparryable and keeps its original slow effect while crouching', () => {
  const value = game({ seasonalDebug: true });
  value.forceSeasonalEvent('SUMMER_MONSOON');
  value.seasonal.spawnRemaining = 100;
  value.seasonal.objects.push({ id: 100, type: 'puddle', x: 0, width: 300, triggered: false });
  value.setCrouching(true); value.update(1 / 120);
  assert.equal(value.seasonal.eventId, 'SUMMER_MONSOON');
  assert.equal(value.seasonal.objects.length, 1);
  assert.equal(value.seasonal.objects[0].triggered, true);
  assert.equal(value.seasonal.speedFactor, 0.85);
  assert.equal(value.parryCount, 0);
  assert.equal(value.score, 0);
});

test('visual launch samples vary direction, angle, apex and spin only at contact', () => {
  const samples = [0, 0, 0, 0, 0, 0.99, 0.99, 0.99, 0.99, 0.99];
  let calls = 0;
  const shell = new ShellParry({}, () => samples[calls++]);
  shell.deflect(part, asset, 440);
  shell.deflect(part, asset, 440);
  const [left, right] = shell.deflections.map(item => ({ ...item }));
  assert.ok(left.velocityX < 0 && right.velocityX > 0);
  assert.ok(left.rotationSpeed < 0 && right.rotationSpeed > 0);
  assert.notEqual(Math.abs(left.rotationSpeed), Math.abs(right.rotationSpeed));
  const angle = item => Math.atan2(-item.velocityY, Math.abs(item.velocityX));
  assert.notEqual(angle(left), angle(right));
  const apex = item => item.velocityY ** 2 / (2 * item.gravity);
  assert.notEqual(apex(left), apex(right));
  for (const item of [left, right]) {
    assert.ok(Math.abs(item.velocityX) >= PARRY_CONFIG.launchXMin);
    assert.ok(Math.abs(item.velocityX) <= PARRY_CONFIG.launchXMax);
    assert.ok(item.velocityY >= PARRY_CONFIG.launchYMin && item.velocityY <= PARRY_CONFIG.launchYMax);
    assert.ok(apex(item) > 76 && apex(item) < 190);
    assert.equal(item.name, part.name);
    assert.equal(item.frame, part.frame);
  }
  shell.advance(0.1);
  assert.equal(calls, 10, 'updates do not roll new random values');
  assert.ok(shell.deflections.every(item => item.y < part.y), 'both launches initially rise');
});

test('visual ranges remain configurable and retain variation at high world speed', () => {
  const config = { launchXMin: 400, launchXMax: 500, launchYMin: -600, launchYMax: -500,
    leftProbability: 1, spinMin: 7, spinMax: 9 };
  const shell = new ShellParry(config, () => 0.5);
  shell.deflect(part, asset, 700);
  const effect = shell.deflections[0];
  assert.equal(effect.velocityX, -650);
  assert.equal(effect.velocityY, -550);
  assert.equal(Math.abs(effect.rotationSpeed), 8);
  assert.equal(effect.gravity, PARRY_CONFIG.gravity);
});

test('default visual RNG never consumes the shared gameplay Math.random stream', () => {
  const original = Math.random;
  let calls = 0;
  Math.random = () => { calls++; return 0.9; };
  try {
    const shell = new ShellParry();
    for (let n = 0; n < 10; n++) shell.deflect(part, asset, 440);
    shell.advance(0.1);
    assert.equal(calls, 0);
  } finally { Math.random = original; }
});

test('different visual draws leave obstacle patterns, score and seasonal RNG unchanged', () => {
  const make = visualRandom => {
    let draws = 0, seasonalDraws = 0;
    const value = game({ random: () => { draws++; return 0.9; },
      seasonalRandom: () => { seasonalDraws++; return 0.9; }, visualRandom });
    return { value, count: () => [draws, seasonalDraws] };
  };
  const left = make(() => 0), right = make(() => 0.99);
  for (const { value } of [left, right]) {
    value.setCrouching(true); placeContact(value); value.update(1 / 120);
  }
  assert.ok(left.value.deflections[0].velocityX < 0 && right.value.deflections[0].velocityX > 0);
  for (let n = 0; n < 60; n++) {
    for (const { value } of [left, right]) value.spawnObstacle();
    assert.deepEqual(left.value.obstacle, right.value.obstacle);
    assert.deepEqual(left.value.patternQueue, right.value.patternQueue);
  }
  assert.equal(left.value.score, right.value.score);
  assert.equal(left.value.parryCount, right.value.parryCount);
  assert.deepEqual(left.count(), right.count());
});

test('deflections clean up beyond every screen edge and remain bounded in a long simulation', () => {
  for (const outside of [{ x: 761 }, { x: -asset.width - 121 }, { y: 441 }, { y: -asset.height - 161 }]) {
    const shell = new ShellParry({}, () => 0.5);
    shell.deflect(part, asset, 440);
    Object.assign(shell.deflections[0], outside);
    shell.advance(0);
    assert.equal(shell.deflections.length, 0, JSON.stringify(outside));
  }
  const shell = new ShellParry({}, () => 0.5);
  for (let n = 0; n < 36000; n++) {
    shell.deflect(part, asset, 440);
    shell.advance(1 / 60);
    assert.ok(shell.deflections.length <= PARRY_CONFIG.maxDeflections);
  }
  shell.advance(2);
  assert.equal(shell.deflections.length, 0);
});

const pose = value => ({ state: value.playerState, frame: value.playerFrame,
  parryFrame: value.parryFrame, body: value.playerBody,
  x: value.playerX, y: value.playerY, animationTick: value.animationTick,
  clock: value.parry.clock, effects: value.deflections.map(item => ({ ...item })) });

for (const [name, prepare, obstacle, expectedState, expectedFrame] of [
  ['running', value => { value.animationTick = 13; }, 'sj.png', 'RUNNING', null],
  ['jumping', value => { value.jump(); advance(value, 0.01); }, 'sj.png', 'JUMPING', null],
  ['expired held parry', value => { value.setCrouching(true); advance(value, 0.3); }, 'sj.png', 'CROUCH', 4],
  ['ordinary cooldown crouch', value => { value.setCrouching(true); value.setCrouching(false);
    value.setCrouching(true); }, 'sj.png', 'CROUCH', null],
  ['invalid rotating contact', value => { value.setCrouching(true); advance(value, 0.11); }, 'sj_escape', 'PARRY', 2],
]) {
  test(`gameover freezes ${name} through time, key release, cancellation and restart`, () => {
    const value = game();
    prepare(value);
    placeContact(value, obstacle);
    if (expectedState === 'JUMPING') value.obstacle.x -= 20;
    value.update(1 / 120);
    assert.equal(value.gameOver, true);
    assert.equal(value.playerState, expectedState);
    assert.equal(value.parryFrame, expectedFrame);
    const frozen = pose(value);
    assert.equal(value.setCrouching(false), false);
    assert.equal(value.setCrouching(true), false);
    assert.equal(value.jump(), false);
    value.setPaused(true); value.update(10); value.setPaused(false);
    assert.deepEqual(pose(value), frozen);
    value.reset();
    assert.equal(value.gameOver, false);
    assert.equal(value.playerState, 'RUNNING');
    assert.equal(value.playerY, value.groundY);
    assert.equal(value.playerFrame, 0);
    assert.equal(value.parryFrame, null);
    assert.deepEqual(value.deflections, []);
    assert.equal(value.setCrouching(true), true);
    assert.equal(value.playerState, 'PARRY');
  });
}

test('a fatal group collision preserves the consumed parry frame and frozen obstacle rotation', () => {
  const value = game({ visualRandom: () => 0 });
  value.elapsed = 8 * RULES.slotSeconds;
  value.setCrouching(true); value.spawnObstacle('sj_pair');
  value.obstacle.x = value.playerX + 10; value.update(1 / 120);
  assert.equal(value.gameOver, true);
  assert.equal(value.parryCount, 1);
  assert.equal(value.score, PARRY_CONFIG.bonus);
  assert.equal(value.playerState, 'PARRY');
  assert.equal(value.deflections.length, 1);
  const frozen = pose(value);
  value.setCrouching(false); value.update(5);
  assert.deepEqual(pose(value), frozen);
});
