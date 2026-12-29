(() => {
  'use strict';

  const BANDS = [
    { name: 'Celadon', nm: 505, color: '#5eead4', glow: 'rgba(94, 234, 212, 0.55)', freq: 523.25 },
    { name: 'Emerald', nm: 545, color: '#34d399', glow: 'rgba(52, 211, 153, 0.55)', freq: 587.33 },
    { name: 'Amber', nm: 590, color: '#fbbf24', glow: 'rgba(251, 191, 36, 0.55)', freq: 659.25 },
    { name: 'Cobalt', nm: 465, color: '#60a5fa', glow: 'rgba(96, 165, 250, 0.55)', freq: 783.99 },
  ];

  const STORAGE_KEY = 'jadespectroscope_best_v1';
  const MAX_LIVES = 3;
  const TAU = Math.PI * 2;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function normalizeAngle(angle) {
    let a = angle % TAU;
    if (a < 0) a += TAU;
    return a;
  }

  function angularDiff(a, b) {
    let diff = normalizeAngle(a - b);
    if (diff > Math.PI) diff -= TAU;
    return Math.abs(diff);
  }

  function safeReadBestScore() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = Number.parseInt(raw || '0', 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  function safeWriteBestScore(score) {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(score));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    unlock() {
      if (this.muted) return;
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      } catch {
        this.ctx = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone(freq, duration = 0.14, type = 'sine', volume = 0.08) {
      if (this.muted || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch {
        // Ignore audio scheduling errors.
      }
    }

    playSwitch(bandIndex) {
      const band = BANDS[bandIndex] || BANDS[0];
      this.playTone(band.freq * 0.75, 0.08, 'triangle', 0.05);
    }

    playResonance(bandIndex, combo) {
      const band = BANDS[bandIndex] || BANDS[0];
      const boost = 1 + Math.min(combo - 1, 8) * 0.04;
      this.playTone(band.freq * boost, 0.22, 'sine', 0.09);
      this.playTone(band.freq * boost * 1.5, 0.18, 'triangle', 0.04);
    }

    playMiss() {
      this.playTone(170, 0.22, 'sawtooth', 0.06);
    }
  }

  class JadespectroscopeGame {
    constructor() {
      this.canvas = document.getElementById('gameCanvas');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.scoreEl = document.getElementById('scoreVal');
      this.bestEl = document.getElementById('bestVal');
      this.comboEl = document.getElementById('comboVal');
      this.livesEl = document.getElementById('livesVal');
      this.overlayEl = document.getElementById('overlay');
      this.overlayTitleEl = document.getElementById('overlayTitle');
      this.overlayDescEl = document.getElementById('overlayDesc');
      this.finalStatsEl = document.getElementById('finalStats');
      this.finalScoreEl = document.getElementById('finalScore');
      this.finalBestEl = document.getElementById('finalBest');
      this.finalHitsEl = document.getElementById('finalHits');
      this.startBtn = document.getElementById('startBtn');
      this.pauseBtn = document.getElementById('pauseBtn');
      this.muteBtn = document.getElementById('muteBtn');
      this.bandButtons = Array.from(document.querySelectorAll('.band-btn'));

      if (!this.canvas || !this.ctx) {
        return;
      }

      this.sound = new SoundEngine();
      this.width = 800;
      this.height = 500;
      this.dpr = 1;
      this.cx = 400;
      this.cy = 250;
      this.ringRadius = 175;

      this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
      this.score = 0;
      this.bestScore = safeReadBestScore();
      this.combo = 1;
      this.hits = 0;
      this.lives = MAX_LIVES;
      this.elapsed = 0;
      this.spawnTimer = 0.8;

      this.aimAngle = -Math.PI / 4;
      this.targetAngle = this.aimAngle;
      this.activeBand = 0;
      this.keys = new Set();

      this.crystals = [];
      this.particles = [];
      this.rings = [];
      this.wavePhase = 0;
      this.shakeTime = 0;
      this.shakeMag = 0;

      this.lastTimestamp = 0;
      this.rafId = null;

      this.bindEvents();
      this.resize();
      this.updateHUD();
      this.syncBandButtons();
      this.startLoop();
    }

    bindEvents() {
      window.addEventListener('resize', () => this.resize());

      if (this.startBtn) {
        this.startBtn.addEventListener('click', () => {
          this.sound.unlock();
          this.startGame();
        });
      }

      if (this.pauseBtn) {
        this.pauseBtn.addEventListener('click', () => this.togglePause());
      }

      if (this.muteBtn) {
        this.muteBtn.addEventListener('click', () => {
          const muted = this.sound.toggleMute();
          this.muteBtn.textContent = muted ? '🔇' : '🔊';
        });
      }

      this.bandButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          const idx = Number.parseInt(btn.dataset.band || '0', 10);
          if (Number.isInteger(idx) && idx >= 0 && idx < BANDS.length) {
            this.setBand(idx);
          }
        });
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (this.state !== 'playing') return;
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.targetAngle = Math.atan2(y - this.cy, x - this.cx);
      });

      this.canvas.addEventListener('pointerdown', (e) => {
        this.sound.unlock();
        if (this.state !== 'playing') return;
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.targetAngle = Math.atan2(y - this.cy, x - this.cx);
        if (e.button === 2) {
          this.cycleBand(1);
        }
      });

      this.canvas.addEventListener('wheel', (e) => {
        if (this.state !== 'playing') return;
        e.preventDefault();
        this.cycleBand(e.deltaY > 0 ? 1 : -1);
      }, { passive: false });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      window.addEventListener('keydown', (e) => {
        const key = e.key.toLowerCase();
        if (key === 'arrowleft' || key === 'arrowright' || key === 'a' || key === 'd' || key === ' ') {
          if (this.state === 'playing') e.preventDefault();
        }
        this.keys.add(key);

        if (key === 'p') {
          this.togglePause();
          return;
        }
        if (key === 'm') {
          const muted = this.sound.toggleMute();
          if (this.muteBtn) this.muteBtn.textContent = muted ? '🔇' : '🔊';
          return;
        }
        if (key === 'enter' && (this.state === 'menu' || this.state === 'gameover')) {
          this.sound.unlock();
          this.startGame();
          return;
        }

        if (this.state !== 'playing') return;

        if (key === '1') this.setBand(0);
        else if (key === '2') this.setBand(1);
        else if (key === '3') this.setBand(2);
        else if (key === '4') this.setBand(3);
        else if (key === ' ') this.cycleBand(1);
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.key.toLowerCase());
      });
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      this.width = Math.max(280, Math.floor(rect.width));
      this.height = Math.max(220, Math.floor(rect.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.cx = this.width / 2;
      this.cy = this.height / 2 - 10;
      this.ringRadius = Math.max(85, Math.min(this.width, this.height) * 0.34);
    }

    setBand(index) {
      if (this.activeBand === index) return;
      this.activeBand = index;
      this.syncBandButtons();
      this.sound.playSwitch(index);
    }

    cycleBand(step) {
      const next = (this.activeBand + step + BANDS.length) % BANDS.length;
      this.setBand(next);
    }

    syncBandButtons() {
      this.bandButtons.forEach((btn, idx) => {
        btn.classList.toggle('active', idx === this.activeBand);
      });
    }

    startGame() {
      this.state = 'playing';
      this.score = 0;
      this.combo = 1;
      this.hits = 0;
      this.lives = MAX_LIVES;
      this.elapsed = 0;
      this.spawnTimer = 0.5;
      this.crystals = [];
      this.particles = [];
      this.rings = [];
      this.shakeTime = 0;
      this.activeBand = 0;
      this.syncBandButtons();
      this.updateHUD();
      this.setOverlay(false);
      this.spawnCrystal();
    }

    togglePause() {
      if (this.state === 'playing') {
        this.state = 'paused';
        this.setOverlay(true, 'Paused', 'Alignment held steady. Press P or click resume to continue.', 'Resume', false);
        if (this.pauseBtn) this.pauseBtn.textContent = '▶';
      } else if (this.state === 'paused') {
        this.state = 'playing';
        this.setOverlay(false);
        if (this.pauseBtn) this.pauseBtn.textContent = '⏸';
        this.lastTimestamp = performance.now();
      }
    }

    gameOver() {
      this.state = 'gameover';
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        safeWriteBestScore(this.bestScore);
      }
      this.updateHUD();
      if (this.finalScoreEl) this.finalScoreEl.textContent = String(this.score);
      if (this.finalBestEl) this.finalBestEl.textContent = String(this.bestScore);
      if (this.finalHitsEl) this.finalHitsEl.textContent = String(this.hits);
      this.setOverlay(
        true,
        'Lenses Depleted',
        'The spectroscope drifted out of calibration. Ready for another pass?',
        'Play Again',
        true
      );
    }

    setOverlay(visible, title, desc, btnLabel, showStats = false) {
      if (!this.overlayEl) return;
      this.overlayEl.classList.toggle('visible', visible);
      if (title && this.overlayTitleEl) this.overlayTitleEl.textContent = title;
      if (desc && this.overlayDescEl) this.overlayDescEl.textContent = desc;
      if (btnLabel && this.startBtn) this.startBtn.textContent = btnLabel;
      if (this.finalStatsEl) this.finalStatsEl.classList.toggle('hidden', !showStats);
    }

    updateHUD() {
      if (this.scoreEl) this.scoreEl.textContent = String(this.score);
      if (this.bestEl) this.bestEl.textContent = String(this.bestScore);
      if (this.comboEl) this.comboEl.textContent = `×${this.combo}`;
      if (this.livesEl) {
        this.livesEl.textContent = '◆'.repeat(Math.max(0, this.lives)) + '◇'.repeat(Math.max(0, MAX_LIVES - this.lives));
      }
    }

    spawnCrystal() {
      const bandIndex = Math.floor(Math.random() * BANDS.length);
      let angle = Math.random() * TAU;

      // Keep new crystals separated from existing ones.
      for (let attempt = 0; attempt < 10; attempt++) {
        const tooClose = this.crystals.some((c) => angularDiff(c.angle, angle) < 0.55);
        if (!tooClose) break;
        angle = Math.random() * TAU;
      }

      const speedScale = Math.min(this.elapsed / 90, 1);
      const maxLife = Math.max(4.6, 8.2 - speedScale * 2.8);
      const drift = (Math.random() < 0.5 ? -1 : 1) * (0.08 + speedScale * 0.22);

      this.crystals.push({
        angle,
        drift,
        bandIndex,
        life: maxLife,
        maxLife,
        charge: 0,
        radius: clamp(this.ringRadius * 0.11, 14, 22),
      });
    }

    emitBurst(x, y, color, count = 18) {
      for (let i = 0; i < count; i++) {
        const ang = (TAU * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = 60 + Math.random() * 160;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          size: 2 + Math.random() * 3.5,
          color,
        });
      }
      this.rings.push({
        x,
        y,
        r: 12,
        maxR: 62,
        life: 0.45,
        maxLife: 0.45,
        color,
      });
    }

    startLoop() {
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
        this.lastTimestamp = now;

        this.update(dt);
        this.render();
        this.rafId = window.requestAnimationFrame(tick);
      };
      this.rafId = window.requestAnimationFrame(tick);
    }

    update(dt) {
      this.wavePhase += dt * 3.2;

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
      }

      if (this.state !== 'playing') {
        this.aimAngle += dt * 0.35;
        this.updateEffects(dt);
        return;
      }

      this.elapsed += dt;

      // Keyboard aiming
      const turnSpeed = 3.1;
      if (this.keys.has('arrowleft') || this.keys.has('a')) {
        this.targetAngle -= turnSpeed * dt;
      }
      if (this.keys.has('arrowright') || this.keys.has('d')) {
        this.targetAngle += turnSpeed * dt;
      }

      // Smooth prism rotation
      let diff = normalizeAngle(this.targetAngle - this.aimAngle);
      if (diff > Math.PI) diff -= TAU;
      this.aimAngle += diff * Math.min(1, dt * 16);

      // Spawning
      this.spawnTimer -= dt;
      const maxActive = Math.min(6, 2 + Math.floor(this.elapsed / 18));
      if (this.spawnTimer <= 0 && this.crystals.length < maxActive) {
        this.spawnCrystal();
        const interval = Math.max(1.25, 2.7 - this.elapsed * 0.015);
        this.spawnTimer = interval;
      }

      // Update crystals
      for (let i = this.crystals.length - 1; i >= 0; i--) {
        const c = this.crystals[i];
        c.angle = normalizeAngle(c.angle + c.drift * dt);
        c.life -= dt;

        const isAimedAt = angularDiff(this.aimAngle, c.angle) < 0.19;
        if (isAimedAt && c.bandIndex === this.activeBand) {
          c.charge += dt * 2.15;
          if (c.charge >= 1) {
            const px = this.cx + Math.cos(c.angle) * this.ringRadius;
            const py = this.cy + Math.sin(c.angle) * this.ringRadius;
            this.emitBurst(px, py, BANDS[c.bandIndex].color, 20);
            this.sound.playResonance(c.bandIndex, this.combo);

            this.hits += 1;
            this.score += 100 * this.combo;
            this.combo = Math.min(12, this.combo + 1);
            if (this.score > this.bestScore) {
              this.bestScore = this.score;
              safeWriteBestScore(this.bestScore);
            }
            this.updateHUD();
            this.crystals.splice(i, 1);
            continue;
          }
        } else {
          c.charge = Math.max(0, c.charge - dt * 0.65);
        }

        if (c.life <= 0) {
          const px = this.cx + Math.cos(c.angle) * this.ringRadius;
          const py = this.cy + Math.sin(c.angle) * this.ringRadius;
          this.emitBurst(px, py, '#fb7185', 14);
          this.sound.playMiss();
          this.lives -= 1;
          this.combo = 1;
          this.shakeTime = 0.24;
          this.shakeMag = 7;
          this.updateHUD();
          this.crystals.splice(i, 1);

          if (this.lives <= 0) {
            this.gameOver();
            return;
          }
        }
      }

      this.updateEffects(dt);
    }

    updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        const progress = 1 - r.life / r.maxLife;
        r.r = 12 + (r.maxR - 12) * progress;
        if (r.life <= 0) this.rings.splice(i, 1);
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.clearRect(0, 0, this.width, this.height);

      if (this.shakeTime > 0) {
        const sx = (Math.random() - 0.5) * 2 * this.shakeMag;
        const sy = (Math.random() - 0.5) * 2 * this.shakeMag;
        ctx.translate(sx, sy);
      }

      this.drawReticle(ctx);
      this.drawBeam(ctx);
      this.drawCrystals(ctx);
      this.drawPrism(ctx);
      this.drawEffects(ctx);
      this.drawSpectrumWave(ctx);

      ctx.restore();
    }

    drawReticle(ctx) {
      ctx.save();
      ctx.translate(this.cx, this.cy);

      // Subtle concentric optical rings
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.12)';
      ctx.lineWidth = 1;
      for (const mult of [0.45, 0.72, 1.0]) {
        ctx.beginPath();
        ctx.arc(0, 0, this.ringRadius * mult, 0, TAU);
        ctx.stroke();
      }

      // Degree ticks along outer ring
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.22)';
      for (let i = 0; i < 36; i++) {
        const a = (TAU * i) / 36;
        const inner = this.ringRadius * (i % 3 === 0 ? 0.94 : 0.97);
        const outer = this.ringRadius * 1.03;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawBeam(ctx) {
      const band = BANDS[this.activeBand];
      const beamLen = this.ringRadius * 1.08;
      const ex = this.cx + Math.cos(this.aimAngle) * beamLen;
      const ey = this.cy + Math.sin(this.aimAngle) * beamLen;

      ctx.save();
      ctx.lineCap = 'round';

      // Outer glow
      ctx.strokeStyle = band.glow;
      ctx.lineWidth = 16;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Core beam
      ctx.strokeStyle = band.color;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Bright center filament
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.restore();
    }

    drawPrism(ctx) {
      const band = BANDS[this.activeBand];
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.rotate(this.aimAngle);

      const s = 22;
      ctx.shadowColor = band.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#0d2921';
      ctx.strokeStyle = band.color;
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.moveTo(s * 1.15, 0);
      ctx.lineTo(-s * 0.75, -s * 0.8);
      ctx.lineTo(-s * 0.45, 0);
      ctx.lineTo(-s * 0.75, s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e6f7f1';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, TAU);
      ctx.fill();

      ctx.restore();
    }

    drawCrystals(ctx) {
      for (const c of this.crystals) {
        const band = BANDS[c.bandIndex];
        const x = this.cx + Math.cos(c.angle) * this.ringRadius;
        const y = this.cy + Math.sin(c.angle) * this.ringRadius;
        const lifeRatio = clamp(c.life / c.maxLife, 0, 1);

        ctx.save();
        ctx.translate(x, y);

        // Life arc
        ctx.strokeStyle = lifeRatio < 0.28 ? '#fb7185' : band.color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius + 9, -Math.PI / 2, -Math.PI / 2 + TAU * lifeRatio);
        ctx.stroke();

        // Charge arc
        if (c.charge > 0) {
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = 0.95;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, c.radius + 14, -Math.PI / 2, -Math.PI / 2 + TAU * c.charge);
          ctx.stroke();
        }

        // Diamond crystal body
        ctx.globalAlpha = 1;
        ctx.shadowColor = band.color;
        ctx.shadowBlur = c.charge > 0 ? 22 : 12;
        ctx.fillStyle = band.color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;

        const r = c.radius;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.78, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.78, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Key label
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#05110d';
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(c.bandIndex + 1), 0, 1);

        ctx.restore();
      }
    }

    drawEffects(ctx) {
      for (const r of this.rings) {
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      for (const p of this.particles) {
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    drawSpectrumWave(ctx) {
      const band = BANDS[this.activeBand];
      const baseY = this.height - 18;
      const amp = this.state === 'playing' ? 7 : 3;

      ctx.save();
      ctx.strokeStyle = band.color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 2;
      ctx.beginPath();

      const freq = 0.018 + this.activeBand * 0.008;
      for (let x = 0; x <= this.width; x += 6) {
        const envelope = Math.sin((x / this.width) * Math.PI);
        const y = baseY + Math.sin(x * freq + this.wavePhase) * amp * envelope;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function init() {
    try {
      new JadespectroscopeGame();
    } catch (err) {
      console.error('Jadespectroscope initialization error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
