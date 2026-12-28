import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawDeflections, drawShell, parryImagePaths, PARRY_MANIFEST_PATH } from '../src/parry-renderer.js';

const assets = JSON.parse(readFileSync(new URL('../assets/parry/manifest.json', import.meta.url)));
const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));

function context() {
  return { calls: [], depth: 0,
    save() { this.depth++; }, restore() { this.depth--; },
    drawImage(...args) { this.calls.push(['draw', ...args]); },
    translate(...args) { this.calls.push(['translate', ...args]); },
    rotate(...args) { this.calls.push(['rotate', ...args]); },
  };
}

test('the five aligned parry render copies are real RGBA PNGs with one fixed collider', () => {
  assert.equal(PARRY_MANIFEST_PATH, 'assets/parry/manifest.json');
  assert.equal(assets.frames.length, 5);
  assert.equal(parryImagePaths(assets).length, 6);
  assert.equal(assets.width, 126);
  assert.equal(assets.height, 64);
  for (const file of parryImagePaths(assets)) {
    const bytes = readFileSync(new URL('../' + file, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.equal(bytes.readUInt32BE(16), assets.width);
    assert.equal(bytes.readUInt32BE(20), assets.height);
    assert.equal(bytes[25], 6, 'PNG preserves RGBA transparency');
  }
  assert.equal(assets.mask.width, assets.width);
  assert.equal(assets.mask.height, assets.height);
  assert.equal(assets.mask.rows.length, assets.height);
  for (const row of assets.mask.rows) assert.match(row, /^[01]{126}$/);
  assert.ok(assets.mask.rows.at(-1).includes('1'));
});

test('shell floor matches the measured solid foot height of every existing running frame', () => {
  const bottoms = manifest.player.frames.map(frame => frame.mask.rows
    .reduce((bottom, row, index) => row.includes('1') ? index + 1 : bottom, 0));
  assert.deepEqual(bottoms, [119, 119, 119, 119]);
  assert.equal(assets.groundOffset, bottoms[0]);
  const shellTop = 242 + assets.groundOffset - assets.height;
  assert.equal(shellTop + assets.mask.rows.length, 242 + bottoms[0]);
});

test('shell yaw uses the supplied poses without rotating or shifting the player canvas', () => {
  const images = new Map(parryImagePaths(assets).map(path => [path, { file: path }]));
  const engine = { playerState: 'PARRY', parryFrame: 0, shellPosition: { x: 25, y: 297 } };
  for (let index = 0; index < 5; index++) {
    const ctx = context();
    engine.parryFrame = index;
    assert.equal(drawShell(ctx, engine, images, assets), true);
    assert.deepEqual(ctx.calls, [['draw', images.get(assets.frames[index].file), 25, 297, 126, 64]]);
    assert.equal(ctx.depth, 0);
  }
  const ctx = context();
  engine.playerState = 'CROUCH';
  engine.parryFrame = 4;
  drawShell(ctx, engine, images, assets);
  assert.equal(ctx.calls[0][1], images.get(assets.frames[4].file));
  engine.parryFrame = null;
  drawShell(ctx, engine, images, assets);
  assert.equal(ctx.calls[1][1], images.get(assets.base.file));
  engine.playerState = 'JUMPING';
  assert.equal(drawShell(ctx, engine, images, assets), false);
  assert.equal(ctx.calls.length, 2);
  assert.equal(ctx.depth, 0);
});

test('deflected obstacles reuse each existing frame and rotate around its center', () => {
  const name = 'sj.png';
  const asset = manifest.obstacles[name];
  const image = { file: asset.frames[0].file };
  const engine = { manifest, deflections: [{ name, frame: 0,
    x: 40, y: 120, width: asset.width, height: asset.height, rotation: Math.PI / 2 }] };
  const ctx = context();
  drawDeflections(ctx, engine, new Map([[image.file, image]]));
  assert.deepEqual(ctx.calls, [
    ['translate', 40 + asset.width / 2, 120 + asset.height / 2],
    ['rotate', Math.PI / 2],
    ['draw', image, -asset.width / 2, -asset.height / 2, asset.width, asset.height],
  ]);
  assert.equal(ctx.depth, 0);
  assert.equal(engine.deflections[0].x, 40, 'rendering does not advance or mutate physics');
});
