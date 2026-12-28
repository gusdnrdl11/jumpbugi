// Seconds and logical pixels for game rules; gestures use CSS pixels/ms.
export const PARRY_CONFIG = Object.freeze({
  duration: 0.25, cooldown: 0.65, bonus: 20,
  maxDeflections: 12, deflectionLifetime: 1.5,
  launchXMin: 360, launchXMax: 640, launchYMin: -660, launchYMax: -420,
  leftProbability: 0.25, spinMin: 5, spinMax: 12, gravity: 1150,
  swipeDistance: 25, swipeAxisRatio: 1.35, tapDistance: 18, tapMilliseconds: 300,
});
export const PARRYABLE = Object.freeze({
  'hsucat.png': true, 'chicken.png': true, 'sj.png': true,
  chicken_white_ground: true, chicken_brown_ground: true,
  chicken_white_flying: true, chicken_brown_flying: true,
  'hsucat_run.png': true, 'hsucat_crouch.png': true, 'hsucat_book.png': true,
  'sj_run.png': true, sj_pair: true, sj_triple: true,
  sj_burrow: false, sj_escape: false,
});

// Visual-only stream: never consume the gameplay/seasonal Math.random stream.
// Time seeds this small PRNG; it is only used for cosmetic trajectories.
function visualRandom() {
  let seed = (Date.now() ^ Math.trunc((globalThis.performance?.now() ?? 0) * 1000)) || 1;
  return () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
}

export class ShellParry {
  constructor(config = {}, random = visualRandom()) {
    this.config = { ...PARRY_CONFIG, ...config }; this.random = random; this.reset();
  }
  reset() {
    this.clock = 0; this.held = false; this.startedAt = null;
    this.readyAt = 0; this.consumed = false; this.successes = 0;
    this.attempts = 0; this.deflections = [];
  }
  press() {
    if (this.held) return false;
    this.held = true;
    this.startedAt = null;
    this.consumed = false;
    if (this.clock + 1e-9 >= this.readyAt) {
      this.startedAt = this.clock;
      this.readyAt = this.clock + this.config.cooldown;
      this.attempts++;
    }
    return true;
  }
  release() { this.held = false; this.startedAt = null; this.consumed = false; }
  get elapsed() { return this.startedAt === null ? 0 : Math.max(0, this.clock - this.startedAt); }
  get remaining() { return this.rotating ? Math.max(0, this.config.duration - this.elapsed) : 0; }
  get rotating() {
    return this.held && this.startedAt !== null
      && this.clock - this.startedAt < this.config.duration - 1e-9;
  }
  get frame() {
    if (this.startedAt === null) return null;
    return Math.min(4, Math.floor((this.elapsed + 1e-9) / (this.config.duration / 5)));
  }
  canParry(at = this.clock) {
    return this.held && !this.consumed && this.startedAt !== null
      && at - this.startedAt < this.config.duration - 1e-9;
  }
  advance(dt) {
    this.clock += dt;
    for (const item of this.deflections) {
      item.x += item.velocityX * dt;
      item.y += item.velocityY * dt + item.gravity * dt * dt / 2;
      item.velocityY += item.gravity * dt;
      item.rotation += item.rotationSpeed * dt;
      item.age += dt;
    }
    this.deflections = this.deflections.filter(item => item.age < this.config.deflectionLifetime
      && item.x < 760 && item.x + item.width > -120
      && item.y < 440 && item.y + item.height > -160);
  }
  deflect(part, asset, worldSpeed) {
    this.consumed = true;
    this.successes++;
    // Sample once at contact, then let advance() integrate the stored motion.
    const range = (min, max) => min + (max - min) * this.random();
    const direction = this.random() < this.config.leftProbability ? -1 : 1;
    const velocityX = range(this.config.launchXMin, this.config.launchXMax)
      + Math.max(0, worldSpeed - this.config.launchXMax);
    const velocityY = range(this.config.launchYMin, this.config.launchYMax);
    const spinDirection = this.random() < 0.5 ? -1 : 1;
    const rotationSpeed = spinDirection * range(this.config.spinMin, this.config.spinMax);
    this.deflections.push({ name: part.name, frame: part.frame, x: part.x, y: part.y,
      width: asset.width, height: asset.height, rotation: 0, age: 0, isParried: true,
      velocityX: direction * velocityX, velocityY,
      gravity: this.config.gravity, rotationSpeed });
    if (this.deflections.length > this.config.maxDeflections) this.deflections.shift();
  }
  stop() { this.release(); this.deflections = []; }
}

// A single primary pointer produces one action. No timers or DOM listeners.
export class SwipeInput {
  constructor(config = {}) { this.config = { ...PARRY_CONFIG, ...config }; this.cancel(); }
  begin({ pointerId, x, y, time }) {
    if (this.pointer !== null) return false;
    this.pointer = { pointerId, x, y, time, swiped: false, maxDistance: 0 };
    return true;
  }
  move({ pointerId, x, y }) {
    const p = this.pointer;
    if (!p || p.pointerId !== pointerId) return 'none';
    const dx = x - p.x, dy = y - p.y;
    p.maxDistance = Math.max(p.maxDistance, Math.hypot(dx, dy));
    if (!p.swiped && dy >= this.config.swipeDistance
        && dy > Math.abs(dx) * this.config.swipeAxisRatio) {
      p.swiped = true;
      return 'crouch';
    }
    return 'none';
  }
  end({ pointerId, x, y, time }) {
    const p = this.pointer;
    if (!p || p.pointerId !== pointerId) return 'none';
    // Include a final pointer coordinate even if the browser coalesced moves.
    const finalAction = this.move({ pointerId, x, y });
    this.pointer = null;
    if (p.swiped || finalAction === 'crouch') return 'release';
    return p.maxDistance <= this.config.tapDistance
      && time - p.time <= this.config.tapMilliseconds ? 'jump' : 'none';
  }
  cancel() { const swiped = Boolean(this.pointer?.swiped); this.pointer = null; return swiped; }
}
