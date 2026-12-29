import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameEngine, RULES, speedForSlot } from '../src/engine.js';
import { SeasonalEvents, SEASONAL_CONFIG, SEASONAL_EVENTS } from '../src/seasonal-events.js';

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
const seasons = ['spring', 'summer', 'autumn', 'winter'];
const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
function windowFor(ordinal, { length = 2 * RULES.slotSeconds, offset = 0, night = false } = {}) {
  const start = (ordinal - 1) * length;
  return { ordinal, season: seasons[(ordinal - 1) % 4], start, end: start + length, now: start + offset, night };
}
function game(options = {}) {
  return new GameEngine(manifest, { random: () => 0.9, seasonalRandom: () => 0.9,
    seasonalConfig: { seasonEventProbability: 0 }, ...options });
}
function forced(id, options = {}) {
  const value = game({ seasonalDebug: true });
  value.obstacle.x = 1e6;
  assert.equal(value.forceSeasonalEvent(id, { duration: 12, ...options }), true);
  return value;
}
function seed(value) {
  let state = value >>> 0;
  return () => { state = (1664525 * state + 1013904223) >>> 0; return state / 2 ** 32; };
}

test('the existing two day/night slots define each complete season window', () => {
  const value = game();
  for (const ordinal of [1, 2, 4, 5, 9]) {
    const expected = windowFor(ordinal);
    value.elapsed = expected.start;
    assert.deepEqual(value.seasonWindow, expected);
    value.elapsed += RULES.slotSeconds;
    assert.deepEqual(value.seasonWindow, { ...expected, now: expected.start + RULES.slotSeconds, night: true });
  }
});

test('the first four full seasons produce no event, warning, random draw or physics change', () => {
  let draws = 0;
  const events = new SeasonalEvents({ random: () => { draws++; return 0; }, config: { seasonEventProbability: 1 } });
  for (let ordinal = 1; ordinal <= 4; ordinal++) {
    for (const offset of [0, RULES.slotSeconds, 2 * RULES.slotSeconds - 0.01]) {
      events.synchronize(windowFor(ordinal, { offset, night: offset >= RULES.slotSeconds }));
      assert.equal(events.state, 'RUN_FIRST_CYCLE');
      assert.equal(events.eventId, null);
      assert.equal(events.schedule, null);
      assert.deepEqual(events.objects, []);
      assert.deepEqual(events.jumpModifiers, { jump: 1, gravity: 1 });
      assert.equal(events.speedFactor, 1);
    }
  }
  assert.equal(draws, 0);
  events.synchronize(windowFor(5));
  assert.ok(events.schedule);
  assert.equal(events.seasonOrdinal, 5);
  assert.equal(events.state, 'WARNING');
});

test('day/night changes and repeated synchronization never reroll a season schedule', () => {
  let draws = 0;
  const events = new SeasonalEvents({ random: () => { draws++; return 0.3; }, config: { seasonEventProbability: 1 } });
  events.synchronize(windowFor(5));
  const schedule = { ...events.schedule };
  const selected = events.eventId;
  const before = draws;
  for (const offset of [0.1, 5, RULES.slotSeconds, 2 * RULES.slotSeconds - 0.01]) {
    events.synchronize(windowFor(5, { offset, night: offset >= RULES.slotSeconds }));
    assert.deepEqual(events.schedule, schedule);
    assert.equal(events.eventId, selected);
  }
  assert.equal(draws, before);
  events.synchronize(windowFor(6));
  assert.ok(draws > before);
});

test('zero probability stays empty and full probability selects one candidate per eligible season', () => {
  for (const probability of [0, 1]) {
    const events = new SeasonalEvents({ random: seed(71), config: { seasonEventProbability: probability } });
    for (let ordinal = 1; ordinal <= 20; ordinal++) {
      events.synchronize(windowFor(ordinal));
      assert.equal(Boolean(events.schedule), ordinal > 4 && probability === 1);
      if (events.schedule) assert.equal(SEASONAL_EVENTS[events.eventId].season, seasons[(ordinal - 1) % 4]);
    }
  }
});

test('seeded independent draws include missed seasons, consecutive events, early/late and short/long events', () => {
  const events = new SeasonalEvents({ random: seed(5721) });
  const schedules = [];
  const occurred = [];
  for (let ordinal = 1; ordinal <= 200; ordinal++) {
    const window = windowFor(ordinal);
    events.synchronize(window);
    if (ordinal <= 4) continue;
    occurred.push(Boolean(events.schedule));
    if (!events.schedule) continue;
    const s = events.schedule;
    assert.ok(s.warningAt >= window.start);
    assert.ok(s.activeAt >= s.warningAt);
    near(s.activeAt - s.warningAt, SEASONAL_CONFIG.warningSeconds);
    assert.ok(s.duration >= SEASONAL_CONFIG.minEventDuration);
    near(s.endAt - s.activeAt, s.duration);
    assert.ok(s.cleanupEnd <= window.end + 1e-9);
    schedules.push({ start: s.warningAt - window.start, duration: s.duration });
  }
  assert.ok(occurred.includes(true) && occurred.includes(false));
  assert.ok(occurred.some((value, index) => index > 0 && value && occurred[index - 1]));
  assert.ok(occurred.some((value, index) => index > 0 && !value && !occurred[index - 1]));
  assert.ok(schedules.some(s => s.duration <= 10));
  assert.ok(schedules.some(s => s.duration > 40));
  assert.ok(schedules.some(s => s.start > 15));
  assert.ok(schedules.some(s => s.start < 1));
});

test('schedule accepts source season lengths, exact upper duration boundaries and short-window skipping', () => {
  const rolls = [0, 0, 1 - Number.EPSILON, 0.5];
  const events = new SeasonalEvents({ random: () => rolls.shift() ?? 0, config: { seasonEventProbability: 1 } });
  const window = windowFor(5, { length: 37.3 });
  events.synchronize(window);
  near(events.schedule.duration, 37.3 - SEASONAL_CONFIG.warningSeconds - SEASONAL_CONFIG.cleanupSeconds);
  near(events.schedule.warningAt, window.start);
  near(events.schedule.cleanupEnd, window.end);
  const tooShort = new SeasonalEvents({ random: () => 0, config: { seasonEventProbability: 1 } });
  tooShort.synchronize(windowFor(5, { length: 3 }));
  assert.equal(tooShort.schedule, null);
});

test('disabled event candidates are excluded and enabled weights are used only inside their season', () => {
  const events = new SeasonalEvents({ random: () => 0.1, config: {
    seasonEventProbability: 1,
    events: { SPRING_COLD_SNAP: { enabled: false }, SPRING_UPDRAFT: { weight: 0 }, SPRING_RAIN: { weight: 4 } },
  } });
  events.synchronize(windowFor(5));
  assert.equal(events.eventId, 'SPRING_RAIN');
});

test('warning leaves physics neutral, active effect ends once and season boundaries clear all residue', () => {
  const events = new SeasonalEvents({ random: () => 0, config: { seasonEventProbability: 1 } });
  const window = windowFor(5);
  events.synchronize(window);
  assert.equal(events.state, 'WARNING');
  assert.deepEqual(events.jumpModifiers, { jump: 1, gravity: 1 });
  events.synchronize({ ...window, now: events.schedule.activeAt });
  assert.equal(events.state, 'ACTIVE');
  assert.equal(events.jumpModifiers.jump, 0.95);
  const end = events.schedule.endAt;
  events.objects.push({ x: 100, width: 100 });
  events.synchronize({ ...window, now: end });
  assert.equal(events.state, 'CLEANUP');
  assert.deepEqual(events.objects, []);
  assert.deepEqual(events.jumpModifiers, { jump: 1, gravity: 1 });
  events.synchronize({ ...window, now: end + SEASONAL_CONFIG.cleanupSeconds });
  assert.equal(events.state, 'NO_EVENT_FOR_SEASON');
  const originalSchedule = { ...events.schedule };
  events.synchronize({ ...window, now: window.end - 0.1 });
  assert.deepEqual(events.schedule, originalSchedule);
  const revision = events.visualRevision;
  events.synchronize(windowFor(6));
  assert.ok(events.visualRevision > revision);
  assert.equal(events.heat, 0);
  assert.equal(events.iceFactor, 1);
});

test('all nine events can be forced only on a debug engine and preserve base speed contract', () => {
  assert.equal(Object.keys(SEASONAL_EVENTS).length, 9);
  const normal = game();
  assert.equal(normal.forceSeasonalEvent('SPRING_UPDRAFT'), false);
  for (const id of Object.keys(SEASONAL_EVENTS)) {
    const value = forced(id);
    assert.equal(value.seasonal.eventId, id);
    assert.equal(value.seasonal.state, 'ACTIVE');
    assert.equal(value.speedMultiplier, speedForSlot(value.totalSlots));
    assert.equal(value.forceSeasonalEvent('MISSING'), false);
    value.clearSeasonalEvent();
    assert.equal(value.seasonal.eventId, null);
    assert.equal(value.seasonal.speedFactor, 1);
  }
});

test('event jump coefficients are captured at takeoff and stay fixed until landing', () => {
  for (const [id, expectedJump, expectedGravity] of [
    ['SPRING_COLD_SNAP', 0.95, 1], ['SPRING_UPDRAFT', 1, 0.85], ['WINTER_COLD_WIND', 1, 1.1],
  ]) {
    const value = forced(id);
    assert.equal(value.jump(), true);
    near(value.velocityY, RULES.jumpSpeed * expectedJump);
    near(value.jumpGravity, RULES.gravity * expectedGravity);
    const gravity = value.jumpGravity;
    value.clearSeasonalEvent();
    near(value.jumpGravity, gravity);
    value.update(0.1);
    near(value.jumpGravity, gravity);
    for (let frame = 0; frame < 150 && value.isJumping; frame++) value.update(1 / 120);
    assert.equal(value.isJumping, false);
    assert.equal(value.jump(), true);
    near(value.velocityY, RULES.jumpSpeed);
    near(value.jumpGravity, RULES.gravity);
  }
});

test('an event beginning during a jump cannot alter the existing trajectory', () => {
  const value = game({ seasonalDebug: true });
  value.obstacle.x = 1e6;
  value.jump();
  value.update(0.1);
  const gravity = value.jumpGravity;
  const velocity = value.velocityY;
  value.forceSeasonalEvent('WINTER_COLD_WIND');
  near(value.jumpGravity, gravity);
  near(value.velocityY, velocity);
});

test('heat is time based, clamps, keeps hysteresis and survives a day/night change', () => {
  const value = forced('SUMMER_HEAT');
  const events = value.seasonal;
  events.update(4, value);
  near(events.heat, 72);
  assert.equal(events.overheated, true);
  assert.equal(events.jumpModifiers.jump, 0.95);
  value.isJumping = true;
  events.update(1, value);
  near(events.heat, 48);
  assert.equal(events.overheated, true);
  events.synchronize({ ...value.seasonWindow, night: true });
  assert.equal(events.eventName, '열대야');
  near(events.heat, 48);
  events.update(0.6, value);
  near(events.heat, 33.6);
  assert.equal(events.overheated, false);
  assert.equal(events.jumpModifiers.jump, 1);
  events.update(100, value);
  assert.equal(events.heat, 0);
  value.isJumping = false;
  events.update(100, value);
  assert.equal(events.heat, 100);
  value.clearSeasonalEvent();
  assert.equal(events.heat, 0);
  assert.equal(events.overheated, false);
});

test('puddles trigger once only on ground and spring rain is weaker than monsoon', () => {
  for (const [id, factor] of [['SPRING_RAIN', 0.9], ['SUMMER_MONSOON', 0.85]]) {
    const value = forced(id);
    const events = value.seasonal;
    events.spawnRemaining = 100;
    events.objects = [{ id: 1, x: 0, width: 300, type: 'puddle', triggered: false }];
    value.isJumping = true;
    events.update(0.01, value);
    assert.equal(events.speedFactor, 1);
    assert.equal(events.objects[0].triggered, false);
    value.isJumping = false;
    events.update(0.01, value);
    assert.equal(events.objects[0].triggered, true);
    near(events.slowRemaining, SEASONAL_CONFIG.contactSeconds);
    assert.equal(events.speedFactor, factor);
    events.update(0.1, value);
    near(events.slowRemaining, SEASONAL_CONFIG.contactSeconds - 0.1);
    events.objects = [];
    events.update(1, value);
    assert.equal(events.speedFactor, 1);
  }
});

test('ice accelerates over 0.4 seconds, restores smoothly in air and is nonlethal', () => {
  const value = forced('WINTER_ICE');
  const events = value.seasonal;
  events.spawnRemaining = 100;
  events.objects = [{ id: 1, x: -100, width: 1000, type: 'ice', triggered: false }];
  events.update(0.2, value);
  near(events.speedFactor, 1.09);
  assert.equal(events.iceContactCount, 1);
  events.update(0.2, value);
  near(events.speedFactor, 1.18);
  assert.equal(events.iceContactCount, 1, 'Sustained contact has one sound edge');
  assert.equal(value.gameOver, false);
  value.isJumping = true;
  events.update(0.2, value);
  near(events.speedFactor, 1.09);
  events.update(0.2, value);
  near(events.speedFactor, 1);
  value.isJumping = false;
  events.update(0.2, value);
  assert.equal(events.iceContactCount, 2, 'A new landing on the same ice can sound again');
  value.reset();
  assert.equal(events.iceContactCount, 0);
});

test('gust direction is stable and world/background movement shares its factor without a score multiplier', () => {
  for (const [direction, factor] of [[1, 1.15], [-1, 0.85]]) {
    const value = forced('AUTUMN_GUST', { direction });
    const obstacleX = value.obstacle.x;
    const backgroundX = value.backgroundX;
    value.update(0.1);
    near(obstacleX - value.obstacle.x, RULES.obstacleSpeed * RULES.physicsHz * factor * 0.1);
    near(backgroundX - value.backgroundX, RULES.backgroundSpeed * RULES.physicsHz * factor * 0.1);
    assert.equal(value.score, 0);
    assert.equal(value.seasonal.direction, direction);
    assert.equal(value.speedMultiplier, 1);
    near(value.effectiveSpeedMultiplier, factor);
  }
});

test('pause freezes schedules, heat and objects; reset restores protection and clears run summary', () => {
  const value = forced('SUMMER_MONSOON');
  value.update(0.1);
  value.setPaused(true);
  const before = JSON.stringify({ elapsed: value.elapsed, state: value.seasonal.state,
    objects: value.seasonal.objects, heat: value.seasonal.heat, schedule: value.seasonal.schedule });
  value.update(20);
  assert.equal(JSON.stringify({ elapsed: value.elapsed, state: value.seasonal.state,
    objects: value.seasonal.objects, heat: value.seasonal.heat, schedule: value.seasonal.schedule }), before);
  value.reset();
  assert.equal(value.seasonal.state, 'RUN_FIRST_CYCLE');
  assert.equal(value.seasonal.seasonOrdinal, 1);
  assert.equal(value.seasonal.objects.length, 0);
  assert.equal(value.seasonal.schedule, null);
  assert.equal(value.seasonal.heat, 0);
  assert.equal(value.seasonal.summary.length, 1);
});

test('death records its active event once and clears all physics effects and objects', () => {
  const value = forced('WINTER_COLD_WIND');
  value.collides = () => true;
  const name = value.obstacle.name;
  value.update(1 / 60);
  assert.equal(value.gameOver, true);
  const record = value.seasonal.summary.find(entry => entry.eventId === 'WINTER_COLD_WIND');
  assert.equal(record.diedDuringEvent, true);
  assert.equal(record.deathObstacle, name);
  assert.equal(record.endReason, 'death');
  assert.equal(value.seasonal.eventId, null);
  assert.equal(value.seasonal.speedFactor, 1);
  assert.deepEqual(value.seasonal.objects, []);
});

test('per-run season summaries stay bounded without introducing API writes', () => {
  const events = new SeasonalEvents({ random: () => 0.99 });
  for (let ordinal = 1; ordinal <= 200; ordinal++) events.synchronize(windowFor(ordinal));
  assert.equal(events.summary.length, SEASONAL_CONFIG.summaryLimit);
  assert.equal(events.summary.at(-1).seasonOrdinal, 200);
});

test('ground events actually reach the player in normal scrolling and reserve room for the next obstacle', () => {
  for (const id of ['SPRING_RAIN', 'SUMMER_MONSOON', 'AUTUMN_LEAF_PILE', 'WINTER_ICE']) {
    const value = game({ seasonalDebug: true, seasonalRandom: seed(8) });
    value.elapsed = 2 * RULES.slotSeconds * 4;
    value.collides = () => false;
    value.forceSeasonalEvent(id, { duration: 20 });
    let visible = false;
    let contact = false;
    let lastObstacle = value.obstacle;
    for (let frame = 0; frame < 60 * 15; frame++) {
      value.update(1 / 60);
      visible ||= value.seasonal.objects.some(item => !item.dangerous && item.x < RULES.width);
      contact ||= value.seasonal.objects.some(item => !item.dangerous && item.touching);
      if (value.obstacle !== lastObstacle) {
        for (const item of value.seasonal.objects.filter(item => !item.dangerous)) {
          assert.ok(value.obstacle.x > item.x + item.width,
            `${id}: next obstacle must follow the ground object`);
        }
        lastObstacle = value.obstacle;
      }
    }
    assert.equal(visible, true, `${id}: visible object in 15 seconds`);
    assert.equal(contact, true, `${id}: player can touch a safe ground object`);
  }
});

test('environment objects and the obstacle move by exactly the same world displacement', () => {
  const value = forced('SUMMER_MONSOON');
  const events = value.seasonal;
  events.spawnRemaining = 100;
  const puddle = { id: 1, x: 200, width: 100, type: 'puddle', triggered: true };
  events.objects.push(puddle);
  const before = [value.obstacle.x, puddle.x];
  value.update(0.1);
  near(before[0] - value.obstacle.x, before[1] - puddle.x);
});

test('ice eases out on natural completion but clears immediately at a season boundary', () => {
  const value = forced('WINTER_ICE', { duration: 2 });
  const events = value.seasonal;
  events.spawnRemaining = 100;
  events.objects.push({ id: 1, type: 'ice', x: -100, width: 1000, triggered: false });
  events.update(0.4, value);
  near(events.speedFactor, 1.18);
  const end = events.schedule.endAt;
  events.synchronize({ ...value.seasonWindow, now: end });
  assert.equal(events.state, 'CLEANUP');
  assert.equal(events.objects.length, 0);
  near(events.speedFactor, 1.18);
  events.update(0.2, value);
  near(events.speedFactor, 1.09);
  events.synchronize({ ...value.seasonWindow, now: end + 0.2 });
  near(events.speedFactor, 1.09, 1e-6);
  events.update(0.2, value);
  near(events.speedFactor, 1);
  value.forceSeasonalEvent('WINTER_ICE');
  events.iceFactor = 1.18;
  events.synchronize(windowFor(2));
  assert.equal(events.speedFactor, 1);
  assert.equal(events.iceFactor, 1);
});

test('longer event jumps reserve landing recovery even after the event ends in midair', () => {
  const value = game({ seasonalDebug: true });
  value.elapsed = 8 * RULES.slotSeconds * 2;
  const baseline = value.recoverySeconds;
  value.forceSeasonalEvent('SPRING_UPDRAFT');
  assert.ok(value.recoverySeconds > baseline);
  const activeRecovery = value.recoverySeconds;
  value.jump();
  value.clearSeasonalEvent();
  near(value.recoverySeconds, activeRecovery);
  value.isJumping = false;
  near(value.recoverySeconds, baseline);
});
