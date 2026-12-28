// The supplied five poses already describe a yaw turn. Do not spin the player
// canvas as a wheel: only deflected obstacles rotate in the screen plane.
export const PARRY_MANIFEST_PATH = 'assets/parry/manifest.json';

export function parryImagePaths(assets) {
  return [...new Set([assets.base.file, ...assets.frames.map(frame => frame.file)])];
}

export function drawShell(context, engine, images, assets) {
  if (!assets || !['PARRY', 'CROUCH'].includes(engine.playerState)) return false;
  const frame = engine.parryFrame === null ? assets.base
    : assets.frames[Math.max(0, Math.min(assets.frames.length - 1, Math.trunc(engine.parryFrame) || 0))];
  const image = images.get(frame.file);
  if (!image) return false;
  context.save();
  context.drawImage(image, engine.shellPosition.x, engine.shellPosition.y, assets.width, assets.height);
  context.restore();
  return true;
}

export function drawDeflections(context, engine, images) {
  for (const item of engine.deflections || []) {
    const asset = engine.manifest.obstacles[item.name];
    if (!asset) continue;
    const frame = asset.frames[((Math.trunc(item.frame) || 0) % asset.frames.length + asset.frames.length) % asset.frames.length];
    const image = images.get(frame.file);
    if (!image) continue;
    const width = item.width ?? asset.width;
    const height = item.height ?? asset.height;
    context.save();
    context.translate(item.x + width / 2, item.y + height / 2);
    context.rotate(item.rotation || 0);
    context.drawImage(image, -width / 2, -height / 2, width, height);
    context.restore();
  }
}
