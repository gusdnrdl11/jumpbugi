// Visual state is independent from gameplay randomness, collisions and scoring.
// The app calls this from its existing animation loop; all times are seconds.
export const SEASONAL_ARTWORK = Object.freeze({
  SPRING_COLD_SNAP: 'assets/v2/runtime/spring_cold_wind.png',
  SPRING_UPDRAFT: 'assets/v2/runtime/spring_updraft.png',
  SPRING_RAIN: 'assets/v2/runtime/spring_rain_puddle.png',
  SUMMER_HEAT: 'assets/v2/runtime/heat_icon.png',
  SUMMER_MONSOON: 'assets/v2/runtime/summer_monsoon.png',
  AUTUMN_LEAF_PILE: 'assets/v2/runtime/autumn_leaf_pile.png',
  AUTUMN_GUST: 'assets/v2/runtime/autumn_wind.png',
  WINTER_ICE: 'assets/v2/runtime/ice_patch.png',
  WINTER_COLD_WIND: 'assets/v2/runtime/winter_wind.png',
});

export const SEASONAL_ASSETS = Object.freeze(Object.values(SEASONAL_ARTWORK));

export const VFX_SETTINGS = Object.freeze({
  width: 640, height: 360, fadeInSeconds: 0.35, fadeOutSeconds: 0.5,
  windInterval: 1.7, windLifetime: 1.15, windOpacity: 0.32,
  leafLifetime: 3.2, snowLifetime: 3.5,
  desktop: Object.freeze({ rain: 110, airborne: 42, transient: 40, wind: 2, total: 190, rainRate: 145 }),
  compact: Object.freeze({ rain: 65, airborne: 26, transient: 28, wind: 2, total: 125, rainRate: 95 }),
});

const NAMES = Object.freeze({
  SPRING_COLD_SNAP: '꽃샘추위', SPRING_UPDRAFT: '봄 상승기류', SPRING_RAIN: '봄비',
  SUMMER_HEAT: '폭염', SUMMER_MONSOON: '장마', AUTUMN_LEAF_PILE: '낙엽 더미',
  AUTUMN_GUST: '가을 돌풍', WINTER_ICE: '빙판길', WINTER_COLD_WIND: '한파',
});
const LEAF_COLORS = ['#f6c54b', '#ef913d', '#df5941', '#e5ad3b'];
const SPRING_COLORS = ['#ffaac8', '#ffd1df', '#a9d96c', '#d0e88b'];
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const isWind = id => ['SPRING_COLD_SNAP', 'SPRING_UPDRAFT', 'AUTUMN_GUST', 'WINTER_COLD_WIND'].includes(id);
const isRain = id => id === 'SPRING_RAIN' || id === 'SUMMER_MONSOON';
const groundLine = engine => engine.groundY + engine.manifest.player.height - 8;

export class SeasonalVFX {
  constructor({ images = new Map(), random = Math.random, compact = false } = {}) {
    this.images = images;
    this.random = random;
    this.limits = compact ? VFX_SETTINGS.compact : VFX_SETTINGS.desktop;
    this.reset();
  }

  reset() {
    this.particles = [];
    this.gusts = [];
    this.revision = null;
    this.lastState = '';
    this.eventId = null;
    this.emission = 0;
    this.windClock = 0;
    this.age = 0;
    this.cleanupAge = 0;
    this.heatDisplay = 0;
    this.contacted = new Set();
    this.iceContacted = new Set();
  }

  range(min, max) { return min + this.random() * (max - min); }
  choose(items) { return items[Math.min(items.length - 1, Math.floor(this.random() * items.length))]; }

  add(particle) {
    const group = particle.type === 'rain' ? 'rain'
      : ['leaf', 'petal', 'snow'].includes(particle.type) ? 'airborne' : 'transient';
    if (this.particles.length >= this.limits.total
      || this.particles.filter(item => item.group === group).length >= this.limits[group]) return;
    this.particles.push({
      age: 0, rotation: this.range(0, Math.PI * 2), spin: this.range(-3, 3),
      phase: this.range(0, Math.PI * 2), wobble: 0, gravity: 0,
      alpha: 0.8, size: 3, ...particle, group,
    });
  }

  emitRain(engine, monsoon) {
    this.add({ type: 'rain', x: this.range(-10, 770), y: -18,
      vx: monsoon ? this.range(-230, -180) : this.range(-100, -75),
      vy: monsoon ? this.range(500, 680) : this.range(350, 440),
      life: 1.3, size: monsoon ? this.range(9, 15) : this.range(5, 9),
      alpha: monsoon ? 0.65 : 0.45, ground: groundLine(engine) });
  }

  emitAir(engine, id, direction) {
    const updraft = id === 'SPRING_UPDRAFT';
    const winter = id === 'WINTER_COLD_WIND';
    const autumn = id === 'AUTUMN_GUST' || id === 'AUTUMN_LEAF_PILE';
    const snow = winter || (id === 'SPRING_COLD_SNAP' && this.random() < 0.16);
    const type = snow ? 'snow' : autumn ? 'leaf' : 'petal';
    this.add({ type,
      x: updraft ? this.range(40, 610) : direction > 0 ? -12 : 652,
      y: updraft ? groundLine(engine) - 8 : this.range(48, 285),
      vx: updraft ? this.range(-12, 12) : direction * this.range(winter ? 105 : 160, winter ? 210 : 290),
      vy: updraft ? this.range(-155, -95) : this.range(5, winter ? 42 : 28),
      wobble: this.range(5, 14), life: snow ? VFX_SETTINGS.snowLifetime : VFX_SETTINGS.leafLifetime,
      size: this.range(snow ? 1.4 : 2.7, snow ? 3.6 : 5),
      color: snow ? '#e0f5ff' : this.choose(autumn ? LEAF_COLORS
        : id === 'SPRING_COLD_SNAP' ? SPRING_COLORS.slice(0, 2) : SPRING_COLORS),
      alpha: winter ? 0.76 : 0.85,
    });
  }

  emitGust(engine, id, direction) {
    if (this.gusts.length >= this.limits.wind) return;
    const updraft = id === 'SPRING_UPDRAFT';
    const width = updraft ? 88 : 380;
    this.gusts.push({ id, age: 0, life: VFX_SETTINGS.windLifetime, direction,
      x: updraft ? this.range(80, 540) : direction > 0 ? -width : 640,
      y: updraft ? groundLine(engine) - 18 : this.range(70, 208),
      width, height: updraft ? 147 : 118,
      vx: updraft ? 0 : direction * (640 + width) / VFX_SETTINGS.windLifetime,
      vy: updraft ? -245 : this.range(-8, 8),
    });
  }

  burst(x, y, type, amount = 6) {
    for (let index = 0; index < amount; index++) {
      this.add({ type, x: x + this.range(-12, 12), y,
        vx: this.range(-65, 75), vy: this.range(-95, -35), gravity: 190,
        life: this.range(0.35, 0.7), size: this.range(2, 4.2),
        color: type === 'leaf' ? this.choose(LEAF_COLORS) : '#d8f5ff' });
    }
  }

  update(dt, engine) {
    const event = engine.seasonal;
    if (!event) return;
    if (this.revision !== event.visualRevision) {
      this.reset();
      this.revision = event.visualRevision;
    }
    if (engine.paused || engine.gameOver || !(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const active = event.state === 'ACTIVE';
    const warning = event.state === 'WARNING';
    const cleanup = event.state === 'CLEANUP';
    if (!active && !warning && !cleanup) {
      this.particles.length = 0;
      this.gusts.length = 0;
      this.lastState = event.state;
      this.eventId = null;
      this.heatDisplay = 0;
      return;
    }
    const id = event.eventId;
    const direction = id === 'AUTUMN_GUST' ? (event.direction || -1) : -1;
    if (id !== this.eventId || this.lastState !== event.state) {
      this.age = 0;
      this.emission = 0;
      if (cleanup) this.cleanupAge = 0;
      if (active) {
        this.windClock = 0;
        if (isWind(id)) this.emitGust(engine, id, direction);
      }
    }
    this.eventId = id;
    this.lastState = event.state;
    this.age += dt;
    if (cleanup) this.cleanupAge += dt;
    this.heatDisplay += ((event.heat || 0) - this.heatDisplay) * (1 - Math.exp(-dt * 10));

    // A rate accumulator keeps density stable at both 30 and 120 display FPS.
    if (active || warning) {
      let rate = isRain(id) ? this.limits.rainRate * (id === 'SPRING_RAIN' ? 0.36 : 1)
        : isWind(id) ? (this.limits.airborne === 26 ? 12 : 18)
          : id === 'SUMMER_HEAT' ? (event.overheated ? 3 : 0.8) : 0;
      if (warning) rate = Math.min(rate * 0.15, 4);
      this.emission += rate * dt;
      while (this.emission >= 1) {
        this.emission--;
        if (isRain(id)) this.emitRain(engine, id === 'SUMMER_MONSOON');
        else if (isWind(id)) this.emitAir(engine, id, direction);
        else if (id === 'SUMMER_HEAT' && active) this.add({ type: 'sweat',
          x: engine.playerX + engine.manifest.player.width * 0.7,
          y: engine.playerY + 35, vx: this.range(8, 24), vy: this.range(-8, 5),
          gravity: 90, size: 2.5, life: 0.6, alpha: 0.65 });
      }
      if (active && isWind(id)) {
        this.windClock += dt;
        if (this.windClock >= VFX_SETTINGS.windInterval) {
          this.windClock %= VFX_SETTINGS.windInterval;
          this.emitGust(engine, id, direction);
        }
      }
    }

    const objectIds = new Set();
    for (const object of event.objects || []) {
      objectIds.add(object.id);
      if (object.triggered && !this.contacted.has(object.id)) {
        this.contacted.add(object.id);
        const leaf = object.type === 'leaves';
        this.burst(engine.playerX + engine.manifest.player.width * 0.55,
          groundLine(engine) - 5, leaf ? 'leaf' : 'splash', leaf ? 7 : 5);
      }
      if (object.type === 'ice' && object.touching && !this.iceContacted.has(object.id)) {
        this.iceContacted.add(object.id);
        this.burst(engine.playerX + engine.manifest.player.width * 0.55,
          groundLine(engine) - 4, 'spark', 6);
      }
      if (!object.touching) this.iceContacted.delete(object.id);
    }
    for (const seen of this.contacted) if (!objectIds.has(seen)) this.contacted.delete(seen);
    for (const seen of this.iceContacted) if (!objectIds.has(seen)) this.iceContacted.delete(seen);

    const additions = [];
    this.particles = this.particles.filter(particle => {
      particle.age += dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += particle.gravity * dt;
      particle.rotation += particle.spin * dt;
      if (particle.type === 'rain' && particle.y >= particle.ground) {
        if (active) additions.push({ type: 'ripple', x: particle.x, y: particle.ground - 2,
          vx: 0, vy: 0, size: this.range(2.5, 5), life: this.range(0.18, 0.32), alpha: 0.6 });
        return false;
      }
      return particle.age < particle.life && particle.x > -80 && particle.x < 800
        && particle.y > -60 && particle.y < 370;
    });
    for (const particle of additions) this.add(particle);
    this.gusts = this.gusts.filter(gust => {
      gust.age += dt;
      gust.x += gust.vx * dt;
      gust.y += gust.vy * dt;
      return gust.age < gust.life;
    });
    if (cleanup && this.cleanupAge >= VFX_SETTINGS.fadeOutSeconds) {
      this.particles.length = 0;
      this.gusts.length = 0;
    }
  }

  drawGround(context, engine) {
    const event = engine.seasonal;
    if (event?.state !== 'ACTIVE') return;
    const ground = groundLine(engine);
    context.save();
    for (const object of event.objects || []) {
      if (object.x + object.width < 0 || object.x > 640) continue;
      const leaf = object.type === 'leaves';
      const id = object.type === 'ice' ? 'WINTER_ICE' : leaf ? 'AUTUMN_LEAF_PILE'
        : event.eventId === 'SPRING_RAIN' ? 'SPRING_RAIN' : 'SUMMER_MONSOON';
      const image = this.images.get(SEASONAL_ARTWORK[id]);
      if (!image) continue;
      const height = object.type === 'ice' ? 22 : leaf ? 30 : id === 'SPRING_RAIN' ? 12 : 20;
      context.globalAlpha = (engine.slot % 2 ? 0.92 : 0.84) * clamp(this.age / VFX_SETTINGS.fadeInSeconds);
      context.drawImage(image, object.x, ground - height, object.width, height);
      if (leaf && object.dangerous) {
        // Existing obstacle art remains above this shallow pile; its full
        // collision mask and score are owned only by the original engine.
        context.globalAlpha = 0.65;
        context.strokeStyle = '#ffcf68';
        context.lineWidth = 1.5;
        context.beginPath();
        context.ellipse(object.x + object.width / 2, ground - 3, object.width * 0.45, 3, 0, 0, Math.PI * 2);
        context.stroke();
      }
    }
    context.restore();
  }

  drawForeground(context, engine) {
    const event = engine.seasonal;
    if (!event || !['ACTIVE', 'WARNING', 'CLEANUP'].includes(event.state)) return;
    const fade = event.state === 'CLEANUP'
      ? 1 - clamp(this.cleanupAge / VFX_SETTINGS.fadeOutSeconds)
      : event.state === 'WARNING' ? 0.55 : clamp(this.age / VFX_SETTINGS.fadeInSeconds);
    context.save();
    // Cover only the lowest eight logical pixels of a dangerous pile's
    // original obstacle. Its readable silhouette stays exposed above it.
    if (event.state === 'ACTIVE' && event.eventId === 'AUTUMN_LEAF_PILE') {
      const image = this.images.get(SEASONAL_ARTWORK.AUTUMN_LEAF_PILE);
      if (image) for (const object of event.objects || []) {
        if (object.type !== 'leaves' || !object.dangerous) continue;
        const ground = groundLine(engine);
        context.save();
        context.beginPath();
        context.rect(object.x, ground - 8, object.width, 10);
        context.clip();
        context.globalAlpha = 0.9 * fade;
        context.drawImage(image, object.x, ground - 30, object.width, 30);
        context.restore();
      }
    }
    for (const gust of this.gusts) {
      const image = this.images.get(SEASONAL_ARTWORK[gust.id]);
      if (!image) continue;
      context.save();
      const envelope = Math.sin(Math.PI * clamp(gust.age / gust.life));
      context.globalAlpha = fade * envelope * VFX_SETTINGS.windOpacity * (engine.slot % 2 ? 1.15 : 1);
      context.translate(gust.x + gust.width / 2, gust.y + gust.height / 2);
      // Source wind points left. Positive direction is the runner's right.
      if (gust.direction > 0 && gust.id !== 'SPRING_UPDRAFT') context.scale(-1, 1);
      context.drawImage(image, -gust.width / 2, -gust.height / 2, gust.width, gust.height);
      context.restore();
    }
    for (const particle of this.particles) this.drawParticle(context, particle, fade, engine.slot % 2 === 1);
    context.restore();
  }

  drawParticle(context, particle, fade, night) {
    const progress = clamp(particle.age / particle.life);
    const opacity = particle.alpha * fade * Math.min(1, (1 - progress) * 4);
    const wobble = Math.sin(particle.age * 5 + particle.phase) * particle.wobble;
    context.save();
    context.globalAlpha = opacity;
    context.translate(particle.x + wobble, particle.y);
    context.strokeStyle = night ? '#d5f1ff' : '#a8dbf4';
    context.fillStyle = particle.color || '#b9e7fb';
    context.lineWidth = 1.1;
    const size = particle.size;
    if (particle.type === 'rain') {
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(-particle.vx / particle.vy * size, -size);
      context.stroke();
    } else if (particle.type === 'ripple') {
      context.beginPath();
      context.ellipse(0, 0, size * (1 + progress * 2), size * (0.25 + progress * 0.45), 0, 0, Math.PI * 2);
      context.stroke();
    } else if (particle.type === 'snow' || particle.type === 'spark') {
      context.rotate(particle.rotation);
      context.beginPath();
      context.moveTo(-size, 0); context.lineTo(size, 0);
      context.moveTo(0, -size); context.lineTo(0, size);
      if (particle.type === 'snow') {
        context.moveTo(-size * 0.7, -size * 0.7); context.lineTo(size * 0.7, size * 0.7);
      }
      context.stroke();
    } else if (particle.type === 'leaf') {
      context.rotate(particle.rotation);
      context.beginPath();
      context.moveTo(0, -size);
      context.lineTo(size * 0.3, -size * 0.4);
      context.lineTo(size, -size * 0.5);
      context.lineTo(size * 0.65, size * 0.15);
      context.lineTo(size * 0.75, size * 0.75);
      context.lineTo(0, size * 0.45);
      context.lineTo(-size * 0.75, size * 0.75);
      context.lineTo(-size * 0.65, size * 0.15);
      context.lineTo(-size, -size * 0.5);
      context.lineTo(-size * 0.3, -size * 0.4);
      context.closePath();
      context.fill();
    } else {
      context.rotate(particle.rotation);
      context.beginPath();
      context.ellipse(0, 0, size * 0.6, size, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  drawHUD(context, engine) {
    const event = engine.seasonal;
    if (!event || !['WARNING', 'ACTIVE'].includes(event.state)) return;
    const heat = event.eventId === 'SUMMER_HEAT' && event.state === 'ACTIVE';
    let name = event.eventName || NAMES[event.eventId] || '';
    if (!event.eventName && event.eventId === 'SUMMER_HEAT' && engine.slot % 2) name = '열대야';
    if (!event.eventName && event.eventId === 'AUTUMN_GUST') name += event.direction > 0 ? ' · 순풍 →' : ' · 역풍 ←';
    const label = event.state === 'WARNING' ? `${name} 예고` : name;
    context.save();
    context.font = '600 15px system-ui, sans-serif';
    context.textBaseline = 'middle';
    const width = heat ? 232 : Math.max(112, context.measureText(label).width + 30);
    const height = heat ? 54 : 32;
    context.fillStyle = 'rgba(17, 38, 53, 0.82)';
    context.strokeStyle = heat && event.overheated ? '#ffae75' : 'rgba(218, 240, 249, 0.6)';
    context.lineWidth = 1;
    context.beginPath();
    if (context.roundRect) context.roundRect(12, 10, width, height, 9);
    else context.rect(12, 10, width, height);
    context.fill();
    context.stroke();
    context.fillStyle = '#f3fbff';
    if (heat) {
      const image = this.images.get(SEASONAL_ARTWORK.SUMMER_HEAT);
      const pulse = event.overheated ? 1 + Math.sin(this.age * 4) * 0.04 : 1;
      if (image) context.drawImage(image, 19 - (pulse - 1) * 14, 18 - (pulse - 1) * 17, 30 * pulse, 33 * pulse);
      context.fillText(`${name}${event.overheated ? ' · 과열' : ''}`, 58, 27);
      context.fillStyle = '#334f5e';
      context.fillRect(58, 42, 133, 7);
      context.fillStyle = event.overheated ? '#ff9c67' : '#f2ca69';
      context.fillRect(58, 42, 133 * clamp(this.heatDisplay / 100), 7);
      context.font = '600 12px system-ui, sans-serif';
      context.fillStyle = '#ecf8ff';
      context.fillText(`${Math.round(event.heat || 0)}`, 201, 45);
    } else context.fillText(label, 27, 26);
    context.restore();
  }
}
