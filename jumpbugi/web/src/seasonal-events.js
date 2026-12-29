// Environmental rules use the engine's season window, never a second season clock.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const SEASONAL_CONFIG = Object.freeze({
  protectedSeasons: 4, seasonEventProbability: 0.5,
  minEventDuration: 5, durationStep: 0.5, warningSeconds: 2, cleanupSeconds: 0.5,
  contactSeconds: 0.8, iceTransitionSeconds: 0.4, maxObjects: 5, summaryLimit: 64,
});
export const SEASONAL_EVENTS = Object.freeze({
  // 0.90 makes the existing low-jumping cats impossible to clear. 0.95 keeps
  // the cold/heat penalty while preserving their original masks and paths.
  SPRING_COLD_SNAP: { season: 'spring', name: '꽃샘추위', weight: 1, enabled: true, jump: 0.95 },
  SPRING_UPDRAFT: { season: 'spring', name: '봄 상승기류', weight: 1, enabled: true, gravity: 0.85 },
  SPRING_RAIN: { season: 'spring', name: '봄비', weight: 1, enabled: true,
    object: 'puddle', speed: 0.9, width: [90, 125], interval: [2.3, 3.6] },
  SUMMER_HEAT: { season: 'summer', name: '폭염', weight: 1, enabled: true,
    heatGround: 18, heatAir: 24, heatEnter: 70, heatExit: 35, jump: 0.95 },
  SUMMER_MONSOON: { season: 'summer', name: '장마', weight: 1, enabled: true,
    object: 'puddle', speed: 0.85, width: [115, 155], interval: [2, 3.2] },
  AUTUMN_LEAF_PILE: { season: 'autumn', name: '낙엽 더미', weight: 1, enabled: true,
    object: 'leaves', width: [105, 140], interval: [1.7, 2.8] },
  AUTUMN_GUST: { season: 'autumn', name: '가을 돌풍', weight: 1, enabled: true,
    tailwind: 1.15, headwind: 0.85 },
  WINTER_ICE: { season: 'winter', name: '빙판길', weight: 1, enabled: true,
    object: 'ice', speed: 1.18, width: [175, 235], interval: [2.8, 4.2] },
  WINTER_COLD_WIND: { season: 'winter', name: '한파', weight: 1, enabled: true,
    speed: 0.85, gravity: 1.1 },
});

export class SeasonalEvents {
  constructor({ random = Math.random, config = {}, debug = false } = {}) {
    this.random = random;
    this.config = { ...SEASONAL_CONFIG, ...config };
    this.definitions = Object.fromEntries(Object.entries(SEASONAL_EVENTS).map(([id, rule]) =>
      [id, { ...rule, ...config.events?.[id] }]));
    this.debug = debug;
    this.visualRevision = 0;
    this.reset();
  }

  roll() { return clamp(Number(this.random()) || 0, 0, 1 - Number.EPSILON); }
  range(low, high) { return low + this.roll() * (high - low); }
  reset(window = null) {
    this.visualRevision++;
    this.seasonOrdinal = 0;
    this.summary = [];
    this.record = null;
    this.state = 'RUN_FIRST_CYCLE';
    this.eventId = null;
    this.schedule = null;
    this.direction = -1;
    this.night = false;
    this.objectId = 0;
    // Presentation signal only; never controls ice speed or contact duration.
    this.iceContactCount = 0;
    this.clearPhysics();
    if (window) this.synchronize(window);
  }

  clearPhysics() {
    this.objects = [];
    this.heat = 0;
    this.overheated = false;
    this.slowRemaining = 0;
    this.iceFactor = 1;
    this.spawnRemaining = 0;
    this.decoratedObstacle = null;
  }

  finish(now, reason = 'completed', obstacle = null) {
    const ice = reason === 'completed' && this.eventId === 'WINTER_ICE' ? this.iceFactor : 1;
    if (this.record && this.record.actualStart !== null && this.record.actualEnd === null) {
      this.record.actualEnd = now;
      this.record.endReason = reason;
      this.record.diedDuringEvent = reason === 'death';
      this.record.deathObstacle = obstacle;
    }
    this.clearPhysics();
    this.iceFactor = ice;
  }

  synchronize(window) {
    this.night = window.night;
    if (window.ordinal !== this.seasonOrdinal) {
      this.finish(window.start, 'season_change');
      this.visualRevision++;
      this.seasonOrdinal = window.ordinal;
      this.window = window;
      this.eventId = null;
      this.schedule = null;
      this.record = { season: window.season, seasonOrdinal: window.ordinal,
        eventId: null, night: window.night, actualStart: null, actualEnd: null,
        warningAt: null, activeAt: null, duration: null, diedDuringEvent: false };
      this.summary.push(this.record);
      if (this.summary.length > this.config.summaryLimit) this.summary.shift();
      this.state = window.ordinal <= this.config.protectedSeasons
        ? 'RUN_FIRST_CYCLE' : 'NO_EVENT_FOR_SEASON';
      if (this.state !== 'RUN_FIRST_CYCLE') this.plan(window);
    }
    this.window = window;
    if (!this.schedule) return;
    const now = window.now;
    if (now + 1e-9 >= this.schedule.endAt) {
      if (!['CLEANUP', 'NO_EVENT_FOR_SEASON'].includes(this.state)) {
        this.finish(Math.min(now, this.schedule.endAt));
      }
      this.state = now < this.schedule.cleanupEnd ? 'CLEANUP' : 'NO_EVENT_FOR_SEASON';
    } else if (now + 1e-9 >= this.schedule.activeAt) {
      if (this.state !== 'ACTIVE') {
        this.record.actualStart = this.schedule.activeAt;
        this.record.night = window.night;
      }
      this.state = 'ACTIVE';
    } else if (now + 1e-9 >= this.schedule.warningAt) this.state = 'WARNING';
  }

  plan(window) {
    const c = this.config;
    const maximum = window.end - window.start - c.warningSeconds - c.cleanupSeconds;
    if (maximum < c.minEventDuration || this.roll() >= clamp(c.seasonEventProbability, 0, 1)) return;
    const candidates = Object.entries(this.definitions).filter(([, d]) =>
      d.enabled && d.season === window.season && d.weight > 0);
    if (!candidates.length) return;
    let ticket = this.roll() * candidates.reduce((sum, [, d]) => sum + d.weight, 0);
    let selected = candidates.at(-1)[0];
    for (const [id, definition] of candidates) {
      ticket -= definition.weight;
      if (ticket < 0) { selected = id; break; }
    }
    // Equal chance per half-second duration, with the exact upper boundary
    // included even if the source season length is not a multiple of 0.5 s.
    const step = Math.max(0.05, c.durationStep);
    const count = Math.floor((maximum - c.minEventDuration) / step + 1e-9) + 1;
    const last = c.minEventDuration + (count - 1) * step;
    const extra = maximum - last > 1e-9 ? 1 : 0;
    const choice = Math.floor(this.roll() * (count + extra));
    const duration = choice === count ? maximum : c.minEventDuration + choice * step;
    const latest = window.end - c.cleanupSeconds - c.warningSeconds - duration;
    const warningAt = this.range(window.start, Math.max(window.start, latest));
    this.eventId = selected;
    this.direction = selected === 'AUTUMN_GUST' && this.roll() < 0.5 ? 1 : -1;
    this.schedule = { warningAt, activeAt: warningAt + c.warningSeconds,
      endAt: warningAt + c.warningSeconds + duration, duration,
      cleanupEnd: warningAt + c.warningSeconds + duration + c.cleanupSeconds };
    Object.assign(this.record, { eventId: selected, warningAt,
      activeAt: this.schedule.activeAt, duration, direction: this.direction });
    this.state = 'SCHEDULED';
  }

  force(id, window, { duration = 12, direction } = {}) {
    if (!this.debug || !this.definitions[id]) return false;
    this.synchronize(window);
    this.finish(window.now, 'debug_replaced');
    this.visualRevision++;
    this.eventId = id;
    this.direction = direction === 1 ? 1 : direction === -1 ? -1 : (this.roll() < 0.5 ? 1 : -1);
    const endAt = Math.min(window.end - this.config.cleanupSeconds, window.now + Math.max(0.1, duration));
    if (endAt <= window.now) { this.clear(window); return false; }
    this.schedule = { warningAt: window.now, activeAt: window.now, endAt,
      duration: endAt - window.now, cleanupEnd: Math.min(window.end, endAt + this.config.cleanupSeconds) };
    this.record = { season: window.season, seasonOrdinal: window.ordinal, eventId: id,
      night: window.night, actualStart: window.now, actualEnd: null,
      duration: endAt - window.now, direction: this.direction, debug: true };
    this.summary.push(this.record);
    if (this.summary.length > this.config.summaryLimit) this.summary.shift();
    this.state = 'ACTIVE';
    return true;
  }

  clear(window) {
    this.finish(window.now, 'cleared');
    this.visualRevision++;
    this.eventId = null;
    this.schedule = null;
    this.state = window.ordinal <= this.config.protectedSeasons ? 'RUN_FIRST_CYCLE' : 'NO_EVENT_FOR_SEASON';
  }

  stop(window, obstacle) {
    this.finish(window.now, 'death', obstacle);
    this.visualRevision++;
    this.eventId = null;
    this.schedule = null;
    this.state = 'NO_EVENT_FOR_SEASON';
  }

  get definition() { return this.definitions[this.eventId]; }
  get eventName() {
    if (this.eventId === 'SUMMER_HEAT') return this.night ? '열대야' : '폭염';
    if (this.eventId === 'AUTUMN_GUST') return `가을 ${this.direction === 1 ? '순풍 →' : '역풍 ←'}`;
    return this.definition?.name ?? '';
  }
  get jumpModifiers() {
    if (this.state !== 'ACTIVE') return { jump: 1, gravity: 1 };
    const d = this.definition;
    return { jump: this.eventId === 'SUMMER_HEAT' && !this.overheated ? 1 : (d.jump ?? 1),
      gravity: d.gravity ?? 1 };
  }
  get speedFactor() {
    if (this.state === 'CLEANUP' && this.eventId === 'WINTER_ICE') return this.iceFactor;
    if (this.state !== 'ACTIVE') return 1;
    const d = this.definition;
    if (this.eventId === 'AUTUMN_GUST') return this.direction === 1 ? d.tailwind : d.headwind;
    if (this.eventId === 'WINTER_COLD_WIND') return d.speed;
    if (this.eventId === 'WINTER_ICE') return this.iceFactor;
    return this.slowRemaining > 0 ? d.speed : 1;
  }

  spawnObject(engine) {
    const d = this.definition;
    if (!d.object || this.objects.length >= this.config.maxObjects) return;
    const o = engine.obstacle;
    // Dangerous piles decorate an existing eligible ground obstacle. Its
    // original mask, movement and pass bonus remain the sole dangerous object.
    if (d.object === 'leaves' && this.decoratedObstacle !== o && !o.flightLevel
        && !o.jump && !o.members.length && !o.name.startsWith('sj_')
        && o.x > engine.playerX + engine.manifest.player.width + 150
        && this.roll() < 0.5) {
      this.decoratedObstacle = o;
      this.objects.push({ id: ++this.objectId, type: 'leaves', x: o.x - 10,
        width: o.width + 20, dangerous: true, obstacle: o, triggered: false });
      return;
    }
    const width = this.range(...d.width);
    if (this.objects.some(item => !item.dangerous)) return;
    let x = engine.worldWidth + 20;
    const speed = engine.baseWorldPixelsPerSecond;
    const gap = speed * engine.recoverySeconds;
    // Reuse the game's recovery-time constraint; ice's extra speed is included.
    const safety = gap * (d.object === 'ice' ? d.speed : 1);
    x = Math.max(x, o.x + o.width + safety);
    for (const item of this.objects) x = Math.max(x, item.x + item.width + safety);
    this.objects.push({ id: ++this.objectId, type: d.object, x, width,
      dangerous: false, triggered: false, touching: false });
  }

  update(dt, engine) {
    if (this.state === 'CLEANUP' && this.eventId === 'WINTER_ICE' && dt > 0) {
      this.iceFactor = Math.max(1, this.iceFactor
        - Math.abs(this.definition.speed - 1) * dt / this.config.iceTransitionSeconds);
      return;
    }
    if (this.state !== 'ACTIVE' || dt <= 0) return;
    const d = this.definition;
    this.slowRemaining = Math.max(0, this.slowRemaining - dt);
    if (this.eventId === 'SUMMER_HEAT') {
      this.heat = clamp(this.heat + dt * (engine.isJumping ? -d.heatAir : d.heatGround), 0, 100);
      if (this.heat >= d.heatEnter) this.overheated = true;
      else if (this.heat <= d.heatExit) this.overheated = false;
    }
    this.spawnRemaining -= dt;
    if (d.object && this.spawnRemaining <= 0) {
      this.spawnObject(engine);
      this.spawnRemaining = this.range(...d.interval);
    }
    let onIce = false;
    const footLeft = engine.playerX + engine.manifest.player.width * 0.28;
    const footRight = engine.playerX + engine.manifest.player.width * 0.72;
    for (const item of this.objects) {
      const touching = !engine.isJumping && footRight > item.x && footLeft < item.x + item.width;
      if (touching && !item.touching && item.type === 'ice') this.iceContactCount++;
      item.touching = touching;
      if (touching && item.type === 'ice') onIce = true;
      if (touching && !item.triggered) {
        item.triggered = true;
        if (item.type === 'puddle') this.slowRemaining = this.config.contactSeconds;
      }
    }
    this.objects = this.objects.filter(item => item.x + item.width > -10
      && (!item.dangerous || item.obstacle === engine.obstacle));
    const target = onIce ? (d.speed ?? 1) : 1;
    const change = Math.abs((d.speed ?? 1) - 1) * dt / this.config.iceTransitionSeconds;
    this.iceFactor += clamp(target - this.iceFactor, -change, change);
  }

  scrollObjects(displacement, engine) {
    for (const item of this.objects) {
      item.x = item.dangerous ? item.obstacle.x - 10 : item.x - displacement;
    }
    this.objects = this.objects.filter(item => item.x + item.width > -10
      && (!item.dangerous || item.obstacle === engine.obstacle));
  }
}
