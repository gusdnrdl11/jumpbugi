// Actual-mask timing sweep for seasonal modifiers. No API or storage.
// --world checks constant contact speed extremes without changing game code.
import { readFileSync } from 'node:fs';
import { GameEngine, RULES } from '../web/src/engine.js';
import { SEASONAL_EVENTS } from '../web/src/seasonal-events.js';
const manifest = JSON.parse(readFileSync(new URL('../web/assets/manifest.json', import.meta.url)));
const jumpFactor = Number(process.argv[2]) || null;
const phaseCount = process.argv.includes('--phases') ? 8 : 1;
const worldProfiles = {
  AUTUMN_GUST_TAILWIND: { eventId: 'AUTUMN_GUST', direction: 1 },
  AUTUMN_GUST_HEADWIND: { eventId: 'AUTUMN_GUST', direction: -1 },
  WINTER_ICE_MAX: { eventId: 'WINTER_ICE', factor: SEASONAL_EVENTS.WINTER_ICE.speed },
  SPRING_RAIN_CONTACT: { eventId: 'SPRING_RAIN', factor: SEASONAL_EVENTS.SPRING_RAIN.speed },
  SUMMER_MONSOON_CONTACT: { eventId: 'SUMMER_MONSOON', factor: SEASONAL_EVENTS.SUMMER_MONSOON.speed },
};
const cases = [
  ...['hsucat.png', 'chicken.png'].flatMap(name => [null, 'high', 'near', 'low'].map(mode => [name, mode])),
  ...['chicken_white_flying', 'chicken_brown_flying'].flatMap(name => ['low', 'middle', 'high'].map(mode => [name, mode])),
  ['chicken_white_ground', null], ['chicken_brown_ground', null],
  ...['fall', 'high', 'low', 'run'].map(mode => ['hsucat_run.png', mode]),
  ['hsucat_crouch.png', null], ['hsucat_book.png', null],
  ...['sj.png', 'sj_run.png'].flatMap(name => [null, 'high', 'low'].map(mode => [name, mode])),
  ...['sj_burrow', 'sj_escape'].flatMap(name => ['fast', 'slow'].map(mode => [name, mode])),
  ...['sj_pair', 'sj_triple'].flatMap(name => ['allHigh', 'mixed'].map(mode => [name, mode])),
];

function spawn(name, mode, slot, eventId) {
  const profile = worldProfiles[eventId];
  const game = new GameEngine(manifest, { random: () => 0.9, seasonalRandom: () => 0.9,
    seasonalDebug: true, seasonalConfig: { seasonEventProbability: 0,
      events: jumpFactor === null ? {} : {
        SPRING_COLD_SNAP: { jump: jumpFactor }, SUMMER_HEAT: { jump: jumpFactor },
      } } });
  game.elapsed = slot * RULES.slotSeconds;
  const rolls = [];
  if (['hsucat.png', 'chicken.png'].includes(name)) {
    if (mode === null) rolls.push(0.99);
    else rolls.push(0, (['high', 'near', 'low'].indexOf(mode) + 0.5) / 3);
  } else if (name.endsWith('_flying')) rolls.push((['low', 'middle', 'high'].indexOf(mode) + 0.5) / 3);
  else if (name === 'hsucat_run.png') rolls.push((['fall', 'high', 'low', 'run'].indexOf(mode) + 0.5) / 4);
  else if (['sj.png', 'sj_run.png'].includes(name)) rolls.push(mode === 'high' ? 0 : mode === 'low' ? 0.5 : 0.99);
  else if (['sj_burrow', 'sj_escape'].includes(name)) rolls.push(mode === 'fast' ? 0 : 0.9);
  else if (['sj_pair', 'sj_triple'].includes(name)) {
    const count = name === 'sj_pair' ? 2 : 3;
    for (let index = 0; index < count; index++) rolls.push(mode === 'allHigh' || index === 0 ? 0 : 0.5, 0.5);
  }
  game.random = () => rolls.length ? rolls.shift() : 0.9;
  game.forceSeasonalEvent(profile?.eventId || eventId, { duration: 12, direction: profile?.direction });
  if (profile?.factor) {
    // Test only the physical speed bound. A giant contact surface would
    // legitimately move the next obstacle far away under the spawn rules.
    Object.defineProperty(game.seasonal, 'speedFactor', { get: () => profile.factor });
    game.seasonal.spawnRemaining = Infinity;
  }
  if (eventId === 'SUMMER_HEAT') { game.seasonal.heat = 100; game.seasonal.overheated = true; }
  game.spawnObstacle(name);
  return game;
}

function clears(name, mode, slot, eventId, hz, threshold, phase) {
  const game = spawn(name, mode, slot, eventId);
  const obstacle = game.obstacle;
  obstacle.x += game.worldPixelsPerSecond * phase / phaseCount / hz;
  let jumped = false;
  for (let frame = 0; frame < 4 * hz; frame++) {
    if (!jumped && threshold !== null && obstacle.x <= game.playerX + threshold) {
      game.jump(); jumped = true;
    }
    game.update(1 / hz);
    if (game.gameOver) return false;
    if (obstacle.passed) return true;
  }
  return false;
}

const failures = [];
let passed = 0, checked = 0;
const selectedCases = process.argv.includes('--focus')
  ? cases.filter(([name, mode]) => ['hsucat.png', 'hsucat_run.png'].includes(name) && mode === 'low') : cases;
const profiles = process.argv.includes('--world') ? Object.keys(worldProfiles)
  : ['SPRING_COLD_SNAP', 'SUMMER_HEAT', 'WINTER_COLD_WIND', 'SPRING_UPDRAFT'];
for (const eventId of profiles) {
  for (const [name, mode] of selectedCases) for (const slot of [8, 20]) for (const hz of [30, 60, 120]) for (let phase = 0; phase < phaseCount; phase++) {
    checked++;
    let success = clears(name, mode, slot, eventId, hz, null, phase);
    // Search every ten logical pixels first, then every two if needed.
    for (const increment of [10, 2]) {
      if (success) break;
      for (let threshold = 0; threshold <= 440; threshold += increment) {
        if (clears(name, mode, slot, eventId, hz, threshold, phase)) { success = true; break; }
      }
    }
    if (success) passed++;
    else failures.push({ eventId, name, mode, slot, hz, phase });
  }
  console.log(JSON.stringify({ eventId, passed, checked, failures: failures.filter(item => item.eventId === eventId) }));
}
console.log(JSON.stringify({
  jumpFactors: { cold: jumpFactor ?? SEASONAL_EVENTS.SPRING_COLD_SNAP.jump,
    heat: jumpFactor ?? SEASONAL_EVENTS.SUMMER_HEAT.jump },
  phaseCount, passed, checked, failures,
}));
if (failures.length) process.exitCode = 1;
