import test from 'node:test';
import assert from 'node:assert/strict';
import { SeasonalVFX, SEASONAL_ASSETS, SEASONAL_ARTWORK, VFX_SETTINGS } from '../src/seasonal-vfx.js';

function fixture(id, state = 'ACTIVE') {
  return { manifest: { player: { width: 126, height: 120 } },
    groundY: 242, playerX: 25, playerY: 242, slot: 0, paused: false, gameOver: false,
    seasonal: { visualRevision: 1, eventId: id, state, direction: -1,
      heat: 0, overheated: false, objects: [] } };
}

function advance(vfx, engine, seconds, hz = 60) {
  for (let index = 0; index < Math.round(seconds * hz); index++) vfx.update(1 / hz, engine);
}

function randomSequence() {
  let seed = 11;
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

test('rain falls continuously for three seconds, creates ground ripples and respects compact limits', () => {
  const engine = fixture('SUMMER_MONSOON');
  const vfx = new SeasonalVFX({ random: randomSequence(), compact: true });
  advance(vfx, engine, 0.2);
  const first = vfx.particles.find(item => item.type === 'rain');
  const firstY = first.y;
  vfx.update(1 / 60, engine);
  assert.ok(first.y > firstY);
  advance(vfx, engine, 3);
  assert.ok(vfx.particles.some(item => item.type === 'rain' && item.y > 100));
  assert.ok(vfx.particles.some(item => item.type === 'ripple'));
  assert.ok(!vfx.particles.includes(first), 'old drops have landed and been removed');
  assert.ok(vfx.particles.filter(item => item.type === 'rain').length <= VFX_SETTINGS.compact.rain);
  assert.ok(vfx.particles.length <= VFX_SETTINGS.compact.total);
});

test('spring rain is lighter than monsoon, with density independent of display refresh rate', () => {
  const run = (id, hz) => {
    const engine = fixture(id);
    const vfx = new SeasonalVFX({ random: randomSequence() });
    advance(vfx, engine, 3, hz);
    return vfx.particles.filter(item => item.type === 'rain').length;
  };
  assert.ok(run('SUMMER_MONSOON', 60) > run('SPRING_RAIN', 60));
  // Landing times differ by one display step; splash randomness can also
  // interleave with later drops. Density should remain within ten percent.
  const slow = run('SUMMER_MONSOON', 30), fast = run('SUMMER_MONSOON', 120);
  assert.ok(Math.abs(slow - fast) / Math.max(slow, fast) < 0.1);
});

test('gust sprites travel across screen and obey the selected wind direction', () => {
  const right = fixture('AUTUMN_GUST');
  right.seasonal.direction = 1;
  const left = fixture('WINTER_COLD_WIND');
  const a = new SeasonalVFX({ random: randomSequence() });
  const b = new SeasonalVFX({ random: randomSequence() });
  advance(a, right, 0.1);
  advance(b, left, 0.1);
  const firstRight = a.gusts[0];
  const firstLeft = b.gusts[0];
  const x1 = firstRight.x, x2 = firstLeft.x;
  advance(a, right, 0.4);
  advance(b, left, 0.4);
  assert.ok(firstRight.x > x1 && firstLeft.x < x2);
  assert.ok(a.particles.every(item => item.vx > 0));
  assert.ok(b.particles.every(item => item.vx < 0));
  advance(a, right, 3);
  assert.ok(!a.gusts.includes(firstRight));
  assert.ok(a.gusts.length <= VFX_SETTINGS.desktop.wind);
});

test('updraft rises and individual petals and snow have distinct motion', () => {
  for (const id of ['SPRING_UPDRAFT', 'SPRING_COLD_SNAP', 'WINTER_COLD_WIND']) {
    const engine = fixture(id);
    const vfx = new SeasonalVFX({ random: randomSequence() });
    advance(vfx, engine, 0.5);
    assert.ok(vfx.particles.length > 2);
    assert.ok(new Set(vfx.particles.map(item => item.vy)).size > 1);
    assert.ok(new Set(vfx.particles.map(item => item.rotation)).size > 1);
    if (id === 'SPRING_UPDRAFT') assert.ok(vfx.gusts[0].vy < 0 && vfx.particles.every(item => item.vy < 0));
    if (id === 'WINTER_COLD_WIND') assert.ok(vfx.particles.every(item => item.type === 'snow'));
  }
});

test('pause freezes all visual ages, cleanup stops emission, and a season revision removes remnants', () => {
  const engine = fixture('WINTER_COLD_WIND');
  const vfx = new SeasonalVFX({ random: randomSequence() });
  advance(vfx, engine, 0.5);
  engine.paused = true;
  const before = JSON.stringify([vfx.particles, vfx.gusts]);
  advance(vfx, engine, 3);
  assert.equal(JSON.stringify([vfx.particles, vfx.gusts]), before);
  engine.paused = false;
  engine.seasonal.state = 'CLEANUP';
  advance(vfx, engine, 0.7);
  assert.equal(vfx.particles.length, 0);
  assert.equal(vfx.gusts.length, 0);
  engine.seasonal.state = 'ACTIVE';
  advance(vfx, engine, 0.3);
  assert.ok(vfx.particles.length > 0);
  engine.seasonal.visualRevision++;
  engine.seasonal.state = 'RUN_FIRST_CYCLE';
  vfx.update(1 / 60, engine);
  assert.equal(vfx.particles.length, 0);
  assert.equal(vfx.gusts.length, 0);
});

test('contact particles occur once per puddle; the renderer leaves gameplay objects unchanged', () => {
  const engine = fixture('SPRING_RAIN');
  const object = { id: 1, type: 'puddle', x: 30, width: 90, triggered: true };
  engine.seasonal.objects = [object];
  const vfx = new SeasonalVFX({ random: randomSequence() });
  vfx.update(1 / 60, engine);
  const splashes = vfx.particles.filter(item => item.type === 'splash');
  assert.equal(splashes.length, 5);
  vfx.update(1 / 60, engine);
  assert.equal(vfx.particles.filter(item => item.type === 'splash').length, 5);
  assert.deepEqual(object, { id: 1, type: 'puddle', x: 30, width: 90, triggered: true });
});

test('all nine artwork paths are unique preloaded images, and each layer restores Canvas state', () => {
  assert.equal(SEASONAL_ASSETS.length, 9);
  assert.equal(new Set(SEASONAL_ASSETS).size, 9);
  let depth = 0;
  const drawings = [];
  const context = new Proxy({
    save() { depth++; }, restore() { depth--; assert.ok(depth >= 0); },
    measureText(text) { return { width: text.length * 8 }; },
    drawImage(...args) { drawings.push(args); },
  }, { get(target, name) { return name in target ? target[name] : () => {}; } });
  const images = new Map(SEASONAL_ASSETS.map(path => [path, { path }]));
  for (const id of Object.keys(SEASONAL_ARTWORK)) {
    const engine = fixture(id);
    engine.seasonal.objects = [{ id: 1,
      type: id === 'WINTER_ICE' ? 'ice' : id === 'AUTUMN_LEAF_PILE' ? 'leaves' : 'puddle',
      x: 100, width: 100, dangerous: true }];
    const vfx = new SeasonalVFX({ images, random: randomSequence() });
    advance(vfx, engine, 0.5);
    vfx.drawGround(context, engine);
    vfx.drawForeground(context, engine);
    vfx.drawHUD(context, engine);
    assert.equal(depth, 0, id);
  }
  assert.ok(SEASONAL_ASSETS.every(path => drawings.some(args => args[0].path === path)));
});
