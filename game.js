(() => {
  'use strict';

  const BANDS = [
    { name: 'Celadon', nm: 505, color: '#5eead4', glow: 'rgba(94, 234, 212, 0.55)', freq: 523.25 },
    { name: 'Emerald', nm: 545, color: '#34d399', glow: 'rgba(52, 211, 153, 0.55)', freq: 587.33 },
    { name: 'Amber', nm: 590, color: '#fbbf24', glow: 'rgba(251, 191, 36, 0.55)', freq: 659.25 },
    { name: 'Cobalt', nm: 465, color: '#60a5fa', glow: 'rgba(96, 165, 250, 0.55)', freq: 783.99 },
  ];

  const LEVELS = [
    { name: 'Level 1 · Beginner Spectroscope', lifeBase: 8.6, spawnBase: 2.6, driftBase: 0.08, goalHits: 6, scoreMult: 1 },
    { name: 'Level 2 · Advanced Spectroscope', lifeBase: 6.2, spawnBase: 1.9, driftBase: 0.22, goalHits: 12, scoreMult: 1.5 },
  ];

  const UNLOCK_KEY = 'jadespectroscope_level2_unlocked_v1';

  function safeReadLevel2Unlocked() {
    try {
      return window.localStorage.getItem(UNLOCK_KEY) === '1';
    } catch {
      return false;
    }
  }

  function safeWriteLevel2Unlocked() {
    try {
      window.localStorage.setItem(UNLOCK_KEY, '1');
    } catch {
      // Ignore storage errors.
    }
  }

  const STORY_SLIDES = [
    {
      title: 'The Forgotten Terrace',
      text: 'High above the misty valleys, Imperial Light Researcher Mei-Lin discovers a sealed terrace garden where four ancient jade spectroscopes sleep beneath the moon.',
    },
    {
      title: 'Keys of Living Light',
      text: 'Each spectroscope was forged to split starlight into pure elemental bands—Celadon, Emerald, Amber, and Cobalt—the only keys capable of waking the elemental gates.',
    },
    {
      title: 'Begin the Calibration',
      text: 'Guide the central prism beam, tune each filter band to resonate with orbiting jade crystals, and unlock the imperial gates before the optic lenses fade.',
    },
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
      this.musicTimer = null;
      this.noteStep = 0;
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
        this.startMusic();
      } catch {
        this.ctx = null;
      }
    }

    startMusic() {
      if (this.musicTimer || this.muted || !this.ctx) return;
      // Gentle ancient Chinese pentatonic scale (C, D, E, G, A)
      const melody = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
      this.musicTimer = window.setInterval(() => {
        if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
        const freq = melody[this.noteStep % melody.length];
        this.noteStep += 1;
        this.playTone(freq, 0.9, 'sine', 0.022);
      }, 950);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted && this.musicTimer) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      } else if (!this.muted) {
        this.unlock();
      }
      return this.muted;
    }

    playClick() {
      this.playTone(620, 0.055, 'triangle', 0.045);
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
      this.timerEl = document.getElementById('timerVal');
      this.objectivesEl = document.getElementById('objectivesVal');
      this.dangerEl = document.getElementById('dangerVal');
      this.hudLevelNameEl = document.getElementById('hudLevelName');
      this.restartBtn = document.getElementById('restartBtn');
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
      this.randomModeBtn = document.getElementById('randomModeBtn');
      this.replayLevelBtn = document.getElementById('replayLevelBtn');
      this.randomMode = false;
      this.movesLeft = 0;
      this.pauseBtn = document.getElementById('pauseBtn');
      this.muteBtn = document.getElementById('muteBtn');
      this.bandButtons = Array.from(document.querySelectorAll('.band-btn'));

      this.menuView = document.getElementById('menuView');
      this.levelsView = document.getElementById('levelsView');
      this.instructionsView = document.getElementById('instructionsView');
      this.storyView = document.getElementById('storyView');
      this.exitView = document.getElementById('exitView');
      this.storyTitleEl = document.getElementById('storyTitle');
      this.storyTextEl = document.getElementById('storyText');
      this.storyProgressEl = document.getElementById('storyProgress');
      this.storySkipBtn = document.getElementById('storySkipBtn');
      this.storyContinueBtn = document.getElementById('storyContinueBtn');
      this.storyIndex = 0;
      this.levelsBtn = document.getElementById('levelsBtn');
      this.instructionsBtn = document.getElementById('instructionsBtn');
      this.menuSoundBtn = document.getElementById('menuSoundBtn');
      this.exitBtn = document.getElementById('exitBtn');
      this.levelsBackBtn = document.getElementById('levelsBackBtn');
      this.instructionsBackBtn = document.getElementById('instructionsBackBtn');
      this.returnMenuBtn = document.getElementById('returnMenuBtn');
      this.selectedLevelLabel = document.getElementById('selectedLevelLabel');
      this.level2StatusEl = document.getElementById('level2Status');
      this.levelCards = Array.from(document.querySelectorAll('.level-card'));
      this.selectedLevel = 0;
      this.level2Unlocked = safeReadLevel2Unlocked();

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
      this.selectedCrystalIndex = -1;
      this.draggingCrystal = false;
      this.unlockedGates = [false, false, false, false];
      this.bridgeCount = 0;
      this.counterweights = [];
      this.particles = [];
      this.rings = [];
      this.bridges = [];
      this.fireflies = [];
      this.bambooStalks = [];
      this.lanterns = [];
      this.wavePhase = 0;
      this.shakeTime = 0;
      this.shakeMag = 0;

      this.lastTimestamp = 0;
      this.rafId = null;

      this.bindEvents();
      this.resize();
      this.initGarden();
      this.syncLevelUI();
      this.updateHUD();
      this.syncBandButtons();
      this.startLoop();
    }

    syncLevelUI() {
      this.levelCards.forEach((card, i) => {
        const isLocked = i === 1 && !this.level2Unlocked;
        card.classList.toggle('locked', isLocked);
        card.classList.toggle('active', i === this.selectedLevel);
        card.setAttribute('aria-disabled', String(isLocked));
      });
      if (this.level2StatusEl) {
        this.level2StatusEl.textContent = this.level2Unlocked
          ? 'Unlocked · Goal: 12 resonances · Swift drift'
          : '🔒 Locked — Complete Level 1 to unlock';
      }
      if (this.selectedLevelLabel) {
        this.selectedLevelLabel.textContent = LEVELS[this.selectedLevel].name;
      }
    }

    initGarden() {
      this.fireflies = [];
      for (let i = 0; i < 28; i++) {
        this.fireflies.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.018,
          vy: -0.004 - Math.random() * 0.012,
          phase: Math.random() * TAU,
          size: 1.4 + Math.random() * 2.2,
          tint: i % 3 === 0 ? '#fbbf24' : '#5eead4',
        });
      }

      this.bambooStalks = [
        { side: 'left', offset: 0.035, height: 0.88, width: 8, phase: 0.2 },
        { side: 'left', offset: 0.075, height: 0.72, width: 6, phase: 1.4 },
        { side: 'left', offset: 0.115, height: 0.58, width: 5, phase: 2.6 },
        { side: 'right', offset: 0.035, height: 0.9, width: 8, phase: 0.8 },
        { side: 'right', offset: 0.078, height: 0.7, width: 6, phase: 2.1 },
        { side: 'right', offset: 0.118, height: 0.54, width: 5, phase: 3.3 },
      ];

      this.lanterns = [
        { xRatio: 0.16, yRatio: 0.2, size: 15, phase: 0.3 },
        { xRatio: 0.84, yRatio: 0.2, size: 15, phase: 1.8 },
        { xRatio: 0.25, yRatio: 0.12, size: 11, phase: 2.7 },
        { xRatio: 0.75, yRatio: 0.12, size: 11, phase: 0.9 },
      ];
    }

    bindEvents() {
      window.addEventListener('resize', () => this.resize());

      // Play a crisp click sound on any UI button
      document.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.unlock();
          this.sound.playClick();
        });
      });

      if (this.startBtn) {
        this.startBtn.addEventListener('click', () => {
          this.sound.unlock();
          if (this.state === 'menu') {
            this.openStory();
          } else {
            this.startGame();
          }
        });
      }

      if (this.storySkipBtn) {
        this.storySkipBtn.addEventListener('click', () => {
          this.sound.unlock();
          this.startGame();
        });
      }

      if (this.storyContinueBtn) {
        this.storyContinueBtn.addEventListener('click', () => {
          this.sound.unlock();
          if (this.storyIndex < STORY_SLIDES.length - 1) {
            this.storyIndex += 1;
            this.renderStorySlide();
          } else {
            this.startGame();
          }
        });
      }

      if (this.pauseBtn) {
        this.pauseBtn.addEventListener('click', () => this.togglePause());
      }

      if (this.restartBtn) {
        this.restartBtn.addEventListener('click', () => {
          this.sound.unlock();
          this.startGame();
        });
      }

      if (this.randomModeBtn) {
        this.randomModeBtn.addEventListener('click', () => {
          this.sound.unlock();
          this.randomMode = true;
          this.movesLeft = 18;
          this.startGame();
        });
      }

      if (this.replayLevelBtn) {
        this.replayLevelBtn.addEventListener('click', () => {
          this.sound.unlock();
          this.selectedLevel = this.lastPlayedLevel ?? this.selectedLevel;
          this.syncLevelUI();
          this.startGame();
        });
      }

      if (this.muteBtn) {
        this.muteBtn.addEventListener('click', () => this.toggleSound());
      }

      if (this.menuSoundBtn) {
        this.menuSoundBtn.addEventListener('click', () => this.toggleSound());
      }

      if (this.levelsBtn) {
        this.levelsBtn.addEventListener('click', () => this.showSubView('levels'));
      }

      if (this.instructionsBtn) {
        this.instructionsBtn.addEventListener('click', () => this.showSubView('instructions'));
      }

      if (this.exitBtn) {
        this.exitBtn.addEventListener('click', () => this.showSubView('exit'));
      }

      if (this.levelsBackBtn) {
        this.levelsBackBtn.addEventListener('click', () => this.showSubView('menu'));
      }

      if (this.instructionsBackBtn) {
        this.instructionsBackBtn.addEventListener('click', () => this.showSubView('menu'));
      }

      if (this.returnMenuBtn) {
        this.returnMenuBtn.addEventListener('click', () => this.showSubView('menu'));
      }

      this.levelCards.forEach((card) => {
        card.addEventListener('click', () => {
          const idx = Number.parseInt(card.dataset.level || '0', 10);
          if (!Number.isInteger(idx) || idx < 0 || idx >= LEVELS.length) return;
          if (idx === 1 && !this.level2Unlocked) return;
          this.selectedLevel = idx;
          this.syncLevelUI();
        });
      });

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
        const pointerAngle = Math.atan2(y - this.cy, x - this.cx);

        if (this.draggingCrystal && this.selectedCrystalIndex >= 0 && this.crystals[this.selectedCrystalIndex]) {
          const sel = this.crystals[this.selectedCrystalIndex];
          let target = pointerAngle;

          // Gentle magnetic snap toward nearby opposite-polarity jade blocks
          for (let i = 0; i < this.crystals.length; i++) {
            if (i === this.selectedCrystalIndex) continue;
            const other = this.crystals[i];
            if (other.polarity !== sel.polarity && angularDiff(pointerAngle, other.angle) < 0.32) {
              target = other.angle;
              break;
            }
          }

          // Smooth angular interpolation while dragging
          let delta = normalizeAngle(target - sel.angle);
          if (delta > Math.PI) delta -= TAU;
          sel.angle = normalizeAngle(sel.angle + delta * 0.35);
          this.targetAngle = sel.angle;
        } else {
          this.targetAngle = pointerAngle;
        }
      });

      this.canvas.addEventListener('pointerup', () => {
        this.draggingCrystal = false;
      });

      this.canvas.addEventListener('pointerdown', (e) => {
        this.sound.unlock();
        if (this.state !== 'playing') return;
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        // Check if player clicked directly on a jade crystal block
        let hitIdx = -1;
        for (let i = 0; i < this.crystals.length; i++) {
          const c = this.crystals[i];
          const cx = this.cx + Math.cos(c.angle) * this.ringRadius;
          const cy = this.cy + Math.sin(c.angle) * this.ringRadius;
          if (Math.hypot(x - cx, y - cy) <= c.radius + 16) {
            hitIdx = i;
            break;
          }
        }

        if (hitIdx !== -1) {
          this.selectedCrystalIndex = hitIdx;
          this.draggingCrystal = true;
          this.targetAngle = this.crystals[hitIdx].angle;
          this.sound.playSwitch(this.crystals[hitIdx].bandIndex);
        } else {
          this.draggingCrystal = false;
          this.targetAngle = Math.atan2(y - this.cy, x - this.cx);
        }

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
        else if (key === 'tab' || key === 'arrowdown' || key === 's') {
          e.preventDefault();
          this.cycleSelectedCrystal(1);
        } else if (key === 'arrowup' || key === 'w') {
          e.preventDefault();
          this.cycleSelectedCrystal(-1);
        }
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

    cycleSelectedCrystal(step) {
      if (this.crystals.length === 0) {
        this.selectedCrystalIndex = -1;
        return;
      }
      if (this.selectedCrystalIndex < 0 || this.selectedCrystalIndex >= this.crystals.length) {
        this.selectedCrystalIndex = 0;
      } else {
        this.selectedCrystalIndex = (this.selectedCrystalIndex + step + this.crystals.length) % this.crystals.length;
      }
      const target = this.crystals[this.selectedCrystalIndex];
      this.targetAngle = target.angle;
      this.sound.playSwitch(target.bandIndex);
    }

    syncBandButtons() {
      this.bandButtons.forEach((btn, idx) => {
        btn.classList.toggle('active', idx === this.activeBand);
      });
    }

    startGame() {
      const now = performance.now();
      if (this._lastStartAt && now - this._lastStartAt < 250) return;
      this._lastStartAt = now;

      this.state = 'playing';
      this.lastPlayedLevel = this.selectedLevel;
      this.score = 0;
      this.combo = 1;
      this.hits = 0;
      this.lives = MAX_LIVES;
      this.elapsed = 0;
      this.spawnTimer = 0.5;
      this.crystals = [];
      this.selectedCrystalIndex = -1;
      this.draggingCrystal = false;
      this.unlockedGates = [false, false, false, false];
      this.bridgeCount = 0;
      this.counterweights = [];
      this.particles = [];
      this.rings = [];
      this.shakeTime = 0;
      this.activeBand = 0;
      this.syncBandButtons();
      this.updateHUD();
      this.setOverlay(false);
      if (this.selectedLevel === 0) {
        // Single-screen beginner puzzle: 2 opposite-polarity jade blocks (+ and -) matching Band 0
        this.crystals.push(
          {
            angle: Math.PI * 0.85,
            drift: 0,
            bandIndex: 0,
            polarity: 1,
            life: 30,
            maxLife: 30,
            charge: 0,
            radius: clamp(this.ringRadius * 0.12, 16, 24),
          },
          {
            angle: Math.PI * 0.15,
            drift: 0,
            bandIndex: 0,
            polarity: -1,
            life: 30,
            maxLife: 30,
            charge: 0,
            radius: clamp(this.ringRadius * 0.12, 16, 24),
          }
        );
        this.selectedCrystalIndex = 0;
        this.targetAngle = this.crystals[0].angle;
      } else {
        // Level 2: challenging single-screen puzzle with multiple elemental bands & polarity blocks
        const setup = [
          { angle: Math.PI * 0.15, bandIndex: 0, polarity: 1 },
          { angle: Math.PI * 0.55, bandIndex: 1, polarity: -1 },
          { angle: Math.PI * 0.95, bandIndex: 2, polarity: 1 },
          { angle: Math.PI * 1.45, bandIndex: 3, polarity: -1 },
        ];
        for (const s of setup) {
          this.crystals.push({
            angle: s.angle,
            drift: s.polarity * 0.12,
            bandIndex: s.bandIndex,
            polarity: s.polarity,
            life: 24,
            maxLife: 24,
            charge: 0,
            radius: clamp(this.ringRadius * 0.11, 14, 22),
          });
        }
        this.selectedCrystalIndex = 0;
        this.targetAngle = this.crystals[0].angle;
        // Initialize cracking stone counterweights for Level 2
        this.counterweights = [
          { side: 'left', timer: 24, maxTimer: 24 },
          { side: 'right', timer: 28, maxTimer: 28 },
        ];
      }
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

    completeLevel() {
      this.state = 'gameover';

      // Victory animation: glowing bridge surge + multi-burst jade/gold celebration
      this.bridges.push({ life: 2.2, maxLife: 2.2, color: '#fef08a' });
      this.emitBurst(this.cx, this.cy, '#5eead4', 28);
      this.emitBurst(this.cx - 80, this.cy - 40, '#fef08a', 20);
      this.emitBurst(this.cx + 80, this.cy - 40, '#34d399', 20);
      this.sound.playResonance(0, 6);

      const stars = this.lives >= 3 ? '★★★' : this.lives === 2 ? '★★☆' : '★☆☆';
      if (this.selectedLevel === 0) {
        this.level2Unlocked = true;
        safeWriteLevel2Unlocked();
        this.selectedLevel = 1;
        this.syncLevelUI();
        if (this.finalScoreEl) this.finalScoreEl.textContent = String(this.score);
        if (this.finalBestEl) this.finalBestEl.textContent = String(this.bestScore);
        if (this.finalHitsEl) this.finalHitsEl.textContent = String(this.hits);
        this.setOverlay(
          true,
          `Level 1 Complete! ${stars}`,
          'The Beginner Spectroscope awakened! Level 2 · Advanced Spectroscope is now unlocked.',
          '▶ Play Level 2',
          true
        );
      } else {
        if (this.finalScoreEl) this.finalScoreEl.textContent = String(this.score);
        if (this.finalBestEl) this.finalBestEl.textContent = String(this.bestScore);
        if (this.finalHitsEl) this.finalHitsEl.textContent = String(this.hits);
        this.setOverlay(
          true,
          `All Gates Unlocked! ${stars}`,
          'You mastered the Advanced Spectroscope and opened every elemental gate.',
          'Play Again',
          true
        );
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

    toggleSound() {
      const muted = this.sound.toggleMute();
      if (this.muteBtn) this.muteBtn.textContent = muted ? '🔇' : '🔊';
      if (this.menuSoundBtn) this.menuSoundBtn.textContent = muted ? '🔇 Sound: Off' : '🔊 Sound: On';
    }

    openStory() {
      this.storyIndex = 0;
      this.renderStorySlide();
      this.showSubView('story');
    }

    renderStorySlide() {
      const slide = STORY_SLIDES[this.storyIndex] || STORY_SLIDES[0];
      if (this.storyTitleEl) this.storyTitleEl.textContent = slide.title;
      if (this.storyTextEl) this.storyTextEl.textContent = slide.text;
      if (this.storyProgressEl) {
        const dots = Array.from(this.storyProgressEl.querySelectorAll('.dot'));
        dots.forEach((dot, idx) => dot.classList.toggle('active', idx === this.storyIndex));
      }
      if (this.storyContinueBtn) {
        this.storyContinueBtn.textContent =
          this.storyIndex < STORY_SLIDES.length - 1 ? 'Continue →' : 'Begin Calibration';
      }
    }

    showSubView(view) {
      if (this.menuView) this.menuView.classList.toggle('hidden', view !== 'menu');
      if (this.levelsView) this.levelsView.classList.toggle('hidden', view !== 'levels');
      if (this.instructionsView) this.instructionsView.classList.toggle('hidden', view !== 'instructions');
      if (this.storyView) this.storyView.classList.toggle('hidden', view !== 'story');
      if (this.exitView) this.exitView.classList.toggle('hidden', view !== 'exit');
    }

    setOverlay(visible, title, desc, btnLabel, showStats = false) {
      if (!this.overlayEl) return;
      this.overlayEl.classList.toggle('visible', visible);
      if (visible) this.showSubView('menu');
      if (title && this.overlayTitleEl) this.overlayTitleEl.textContent = title;
      if (desc && this.overlayDescEl) this.overlayDescEl.textContent = desc;
      if (btnLabel && this.startBtn) this.startBtn.textContent = btnLabel;
      if (this.finalStatsEl) this.finalStatsEl.classList.toggle('hidden', !showStats);
      if (this.replayLevelBtn) this.replayLevelBtn.classList.toggle('hidden', !showStats);
    }

    updateHUD() {
      const level = LEVELS[this.selectedLevel] || LEVELS[0];
      if (this.hudLevelNameEl) this.hudLevelNameEl.textContent = level.name;
      if (this.scoreEl) this.scoreEl.textContent = String(this.score);
      if (this.bestEl) this.bestEl.textContent = String(this.bestScore);
      if (this.comboEl) this.comboEl.textContent = `×${this.combo}`;
      if (this.timerEl) {
        const totalSec = Math.floor(this.elapsed);
        const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const ss = String(totalSec % 60).padStart(2, '0');
        this.timerEl.textContent = `${mm}:${ss}`;
      }
      if (this.objectivesEl) {
        const rem = Math.max(0, level.goalHits - this.hits);
        this.objectivesEl.textContent = this.randomMode
          ? `${this.movesLeft} moves`
          : (rem === 0 ? 'Done' : `${rem} left`);
      }
      if (this.dangerEl) {
        if (this.counterweights.length === 0) {
          this.dangerEl.textContent = 'Safe';
          this.dangerEl.style.color = '#5eead4';
        } else {
          const minRatio = Math.min(...this.counterweights.map((cw) => cw.timer / cw.maxTimer));
          if (minRatio < 0.35) {
            this.dangerEl.textContent = 'CRITICAL';
            this.dangerEl.style.color = '#fb7185';
          } else if (minRatio < 0.65) {
            this.dangerEl.textContent = 'Rising';
            this.dangerEl.style.color = '#fbbf24';
          } else {
            this.dangerEl.textContent = 'Low';
            this.dangerEl.style.color = '#34d399';
          }
        }
      }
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

      const level = LEVELS[this.selectedLevel] || LEVELS[0];
      const speedScale = Math.min(this.elapsed / 90, 1);
      const maxLife = Math.max(3.8, level.lifeBase - speedScale * 2.2);
      const drift = (Math.random() < 0.5 ? -1 : 1) * (level.driftBase + speedScale * 0.16);

      const polarity = this.crystals.length % 2 === 0 ? 1 : -1;

      this.crystals.push({
        angle,
        drift,
        bandIndex,
        polarity,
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
      this.updateHUD();

      // Keyboard aiming
      const turnSpeed = 3.1;
      if (this.keys.has('arrowleft') || this.keys.has('a')) {
        this.targetAngle -= turnSpeed * dt;
      }
      if (this.keys.has('arrowright') || this.keys.has('d')) {
        this.targetAngle += turnSpeed * dt;
      }

      // Manual movement of the selected jade block (Q / E)
      if (this.selectedCrystalIndex >= 0 && this.crystals[this.selectedCrystalIndex]) {
        const sel = this.crystals[this.selectedCrystalIndex];
        const moveSpeed = 2.6;
        if (this.keys.has('q')) {
          sel.angle = normalizeAngle(sel.angle - moveSpeed * dt);
          this.targetAngle = sel.angle;
        }
        if (this.keys.has('e')) {
          sel.angle = normalizeAngle(sel.angle + moveSpeed * dt);
          this.targetAngle = sel.angle;
        }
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
            this.unlockedGates[c.bandIndex] = true;
            const activeLevel = LEVELS[this.selectedLevel] || LEVELS[0];
            this.score += Math.round(100 * this.combo * activeLevel.scoreMult);
            this.combo = Math.min(12, this.combo + 1);
            if (this.score > this.bestScore) {
              this.bestScore = this.score;
              safeWriteBestScore(this.bestScore);
            }
            this.updateHUD();
            this.crystals.splice(i, 1);

            const allGatesOpen = this.unlockedGates.every(Boolean);
            const objectivesMet =
              this.selectedLevel === 0
                ? this.unlockedGates[0] && this.hits >= activeLevel.goalHits
                : allGatesOpen && this.bridgeCount >= 2 && this.hits >= activeLevel.goalHits;
            if (objectivesMet) {
              this.completeLevel();
              return;
            }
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

      // Check for opposite-polarity (+ / -) jade block connections
      this.checkPolarityConnections();

      // Update cracking stone counterweights (Level 2)
      for (const cw of this.counterweights) {
        cw.timer -= dt;
        if (cw.timer <= 0) {
          cw.timer = 0;
          const x = cw.side === 'left' ? this.width * 0.14 : this.width * 0.86;
          const y = this.height * 0.62;
          this.emitBurst(x, y, '#fb7185', 28);
          this.sound.playMiss();
          this.shakeTime = 0.45;
          this.shakeMag = 11;
          this.lives = 0;
          this.updateHUD();
          this.gameOver();
          return;
        }
      }

      this.updateEffects(dt);
    }

    checkPolarityConnections() {
      for (let i = 0; i < this.crystals.length; i++) {
        for (let j = i + 1; j < this.crystals.length; j++) {
          const a = this.crystals[i];
          const b = this.crystals[j];
          const diff = angularDiff(a.angle, b.angle);
          if (diff < 0.24) {
            const ax = this.cx + Math.cos(a.angle) * this.ringRadius;
            const ay = this.cy + Math.sin(a.angle) * this.ringRadius;
            const bx = this.cx + Math.cos(b.angle) * this.ringRadius;
            const by = this.cy + Math.sin(b.angle) * this.ringRadius;
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;

            if (a.polarity !== b.polarity) {
              // Correct opposite-polarity match!
              this.emitBurst(mx, my, '#5eead4', 24);
              this.emitBurst(mx, my, '#fef08a', 14);
              this.bridges.push({ life: 1.6, maxLife: 1.6, color: BANDS[a.bandIndex].color });
              this.bridgeCount += 1;
              // Valid bridge connection stabilizes cracking counterweights
              for (const cw of this.counterweights) {
                cw.timer = Math.min(cw.maxTimer, cw.timer + 8);
              }
              this.sound.playResonance(a.bandIndex, this.combo);
              this.unlockedGates[a.bandIndex] = true;
              this.unlockedGates[b.bandIndex] = true;

              this.hits += 1;
              this.score += 150 * this.combo;
              this.combo = Math.min(12, this.combo + 1);
              if (this.score > this.bestScore) {
                this.bestScore = this.score;
                safeWriteBestScore(this.bestScore);
              }
              this.updateHUD();

              // Remove both connected blocks
              this.crystals.splice(j, 1);
              this.crystals.splice(i, 1);
              this.selectedCrystalIndex = -1;
              this.draggingCrystal = false;
              return;
            } else {
              // Incorrect same-polarity match: repel + visual & sound warning
              this.emitBurst(mx, my, '#fb7185', 12);
              this.sound.playMiss();
              this.shakeTime = 0.16;
              this.shakeMag = 5;
              this.combo = 1;
              this.updateHUD();

              const push = 0.28;
              a.angle = normalizeAngle(a.angle - push);
              b.angle = normalizeAngle(b.angle + push);
              return;
            }
          }
        }
      }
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

      for (let i = this.bridges.length - 1; i >= 0; i--) {
        this.bridges[i].life -= dt;
        if (this.bridges[i].life <= 0) this.bridges.splice(i, 1);
      }

      for (const f of this.fireflies) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.phase += dt * 2.4;
        if (f.y < -0.05) {
          f.y = 1.04;
          f.x = Math.random();
        }
        if (f.x < -0.05) f.x = 1.05;
        if (f.x > 1.05) f.x = -0.05;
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

      this.drawGardenBackdrop(ctx);
      this.drawStoneTerrace(ctx);
      this.drawBambooGroves(ctx);
      this.drawLanterns(ctx);
      this.drawFireflies(ctx);
      this.drawElementalGates(ctx);
      this.drawConnectedSpectroscopes(ctx);

      this.drawReticle(ctx);
      this.drawBeam(ctx);
      this.drawCrystals(ctx);
      this.drawPrism(ctx);
      this.drawEffects(ctx);
      this.drawAbsorptionSpectrum(ctx);
      this.drawSpectrumWave(ctx);
      this.drawCounterweights(ctx);
      this.drawTutorialHint(ctx);

      ctx.restore();
    }

    drawGardenBackdrop(ctx) {
      const w = this.width;
      const h = this.height;

      // Twilight sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#071a18');
      sky.addColorStop(0.38, '#0f3028');
      sky.addColorStop(0.7, '#0b221c');
      sky.addColorStop(1, '#05110e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Luminous jade moon behind upper terrace
      const moonX = w * 0.5;
      const moonY = h * 0.16;
      const moonR = Math.min(w, h) * 0.085;
      const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.2, moonX, moonY, moonR * 3.4);
      halo.addColorStop(0, 'rgba(220, 252, 238, 0.32)');
      halo.addColorStop(0.4, 'rgba(94, 234, 212, 0.12)');
      halo.addColorStop(1, 'rgba(94, 234, 212, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR * 3.4, 0, TAU);
      ctx.fill();

      ctx.fillStyle = 'rgba(230, 255, 245, 0.88)';
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, TAU);
      ctx.fill();

      // Distant misty mountain silhouettes
      ctx.fillStyle = 'rgba(9, 28, 24, 0.72)';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.44);
      ctx.quadraticCurveTo(w * 0.16, h * 0.24, w * 0.34, h * 0.38);
      ctx.quadraticCurveTo(w * 0.52, h * 0.2, w * 0.68, h * 0.36);
      ctx.quadraticCurveTo(w * 0.84, h * 0.22, w, h * 0.42);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Distant imperial pavilion silhouette on upper center terrace
      const roofY = h * 0.26;
      const pavW = Math.min(w * 0.28, 210);
      ctx.fillStyle = 'rgba(6, 19, 16, 0.9)';
      ctx.beginPath();
      ctx.moveTo(w * 0.5 - pavW * 0.62, roofY + 14);
      ctx.quadraticCurveTo(w * 0.5 - pavW * 0.28, roofY - 12, w * 0.5, roofY - 24);
      ctx.quadraticCurveTo(w * 0.5 + pavW * 0.28, roofY - 12, w * 0.5 + pavW * 0.62, roofY + 14);
      ctx.closePath();
      ctx.fill();

      // Soft warm glow under pavilion eaves
      const pavGlow = ctx.createRadialGradient(w * 0.5, roofY + 26, 4, w * 0.5, roofY + 26, pavW * 0.45);
      pavGlow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
      pavGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = pavGlow;
      ctx.beginPath();
      ctx.arc(w * 0.5, roofY + 26, pavW * 0.45, 0, TAU);
      ctx.fill();
    }

    drawStoneTerrace(ctx) {
      const w = this.width;
      const h = this.height;
      const horizonY = h * 0.36;

      // Upper terrace balustrade curve
      ctx.save();
      ctx.strokeStyle = 'rgba(138, 181, 165, 0.22)';
      ctx.fillStyle = 'rgba(12, 31, 26, 0.72)';
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(0, horizonY + 26);
      ctx.quadraticCurveTo(w * 0.5, horizonY - 14, w, horizonY + 26);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Carved jade inlay posts along the balustrade
      const posts = 9;
      for (let i = 0; i <= posts; i++) {
        const t = i / posts;
        const px = t * w;
        const py = (1 - t) * (1 - t) * (horizonY + 26)
          + 2 * (1 - t) * t * (horizonY - 14)
          + t * t * (horizonY + 26);

        ctx.fillStyle = 'rgba(22, 48, 40, 0.9)';
        ctx.fillRect(px - 6, py - 10, 12, 22);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.beginPath();
        ctx.arc(px, py - 11, 3.2, 0, TAU);
        ctx.fill();
      }

      // Radiating carved stone paths from the central courtyard
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.08)';
      ctx.lineWidth = 10;
      for (let i = 0; i < 8; i++) {
        const a = (TAU * i) / 8 + Math.PI / 8;
        ctx.beginPath();
        ctx.moveTo(this.cx + Math.cos(a) * 38, this.cy + Math.sin(a) * 38);
        ctx.lineTo(this.cx + Math.cos(a) * Math.max(w, h), this.cy + Math.sin(a) * Math.max(w, h));
        ctx.stroke();
      }

      // Subtle concentric flagstone ring
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, this.ringRadius * 1.18, 0, TAU);
      ctx.stroke();

      ctx.restore();
    }

    drawBambooGroves(ctx) {
      const w = this.width;
      const h = this.height;
      const t = this.wavePhase * 0.45;

      for (const stalk of this.bambooStalks) {
        const baseX = stalk.side === 'left' ? w * stalk.offset : w * (1 - stalk.offset);
        const sway = Math.sin(t + stalk.phase) * 10;
        const topY = h * (1 - stalk.height);
        const segments = 6;

        ctx.save();
        ctx.strokeStyle = 'rgba(16, 86, 62, 0.85)';
        ctx.lineWidth = stalk.width;
        ctx.lineCap = 'round';

        for (let i = 0; i < segments; i++) {
          const f0 = i / segments;
          const f1 = (i + 1) / segments;
          const x0 = baseX + sway * f0 * f0;
          const y0 = h - (h - topY) * f0;
          const x1 = baseX + sway * f1 * f1;
          const y1 = h - (h - topY) * f1;

          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Bamboo node ring
          ctx.fillStyle = 'rgba(94, 234, 212, 0.35)';
          ctx.beginPath();
          ctx.ellipse(x1, y1, stalk.width * 0.65, 2, 0, 0, TAU);
          ctx.fill();

          // Delicate leaves on upper segments
          if (i >= 2) {
            const dir = stalk.side === 'left' ? 1 : -1;
            const leafAngle = (i % 2 === 0 ? -0.35 : 0.25) + Math.sin(t + i + stalk.phase) * 0.08;
            ctx.save();
            ctx.translate(x1, y1);
            ctx.rotate(dir * leafAngle);
            ctx.fillStyle = 'rgba(52, 211, 153, 0.36)';
            ctx.beginPath();
            ctx.ellipse(dir * 18, -4, 18, 3.6, dir * 0.2, 0, TAU);
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }

    drawLanterns(ctx) {
      const w = this.width;
      const h = this.height;
      const t = this.wavePhase * 0.5;

      for (const l of this.lanterns) {
        const anchorX = w * l.xRatio;
        const anchorY = 0;
        const sway = Math.sin(t + l.phase) * 5;
        const lx = anchorX + sway;
        const ly = h * l.yRatio;

        ctx.save();
        // Hanging silk cord
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(lx, ly - l.size);
        ctx.stroke();

        // Warm magical lantern halo
        const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, l.size * 3.8);
        glow.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
        glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.14)');
        glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, ly, l.size * 3.8, 0, TAU);
        ctx.fill();

        // Lantern body
        const body = ctx.createRadialGradient(lx, ly, 2, lx, ly, l.size * 1.1);
        body.addColorStop(0, '#fef08a');
        body.addColorStop(0.55, '#f97316');
        body.addColorStop(1, '#991b1b');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(lx, ly, l.size * 0.78, l.size, 0, 0, TAU);
        ctx.fill();

        // Gold caps & tassel
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(lx - l.size * 0.36, ly - l.size - 2, l.size * 0.72, 3.5);
        ctx.fillRect(lx - l.size * 0.36, ly + l.size - 1.5, l.size * 0.72, 3.5);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, ly + l.size + 2);
        ctx.lineTo(lx + sway * 0.35, ly + l.size + 14);
        ctx.stroke();

        ctx.restore();
      }
    }

    drawFireflies(ctx) {
      for (const f of this.fireflies) {
        const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(f.phase));
        const x = f.x * this.width;
        const y = f.y * this.height;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = f.tint;
        ctx.shadowColor = f.tint;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, f.size, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    drawElementalGates(ctx) {
      const patterns = [
        [0.18, 0.31, 0.56, 0.78],
        [0.12, 0.42, 0.49, 0.69, 0.86],
        [0.09, 0.24, 0.61, 0.82],
        [0.21, 0.36, 0.53, 0.74, 0.91],
      ];
      const gateY = this.height * 0.32;
      const isBeginner = this.selectedLevel === 0;
      const gatesToDraw = isBeginner ? [0] : [0, 1, 2, 3];
      const spacing = Math.min(this.width * 0.17, 118);
      const startX = isBeginner ? this.cx : this.cx - spacing * 1.5;

      gatesToDraw.forEach((idx, drawPos) => {
        const band = BANDS[idx];
        const gx = isBeginner ? this.cx : startX + drawPos * spacing;
        const unlocked = this.unlockedGates[idx];
        const isActive = idx === this.activeBand;

        ctx.save();
        ctx.translate(gx, gateY);

        // Open gate light pillar
        if (unlocked) {
          const pillar = ctx.createLinearGradient(0, -56, 0, 20);
          pillar.addColorStop(0, 'rgba(255, 255, 255, 0)');
          pillar.addColorStop(0.6, band.glow);
          pillar.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = pillar;
          ctx.fillRect(-16, -56, 32, 76);
        }

        // Archway stone gate frame
        ctx.strokeStyle = unlocked ? band.color : (isActive ? '#fef08a' : 'rgba(138, 181, 165, 0.32)');
        ctx.lineWidth = unlocked ? 2.5 : 1.6;
        ctx.fillStyle = unlocked ? 'rgba(12, 38, 30, 0.85)' : 'rgba(7, 19, 16, 0.72)';
        ctx.beginPath();
        ctx.moveTo(-18, 18);
        ctx.lineTo(-18, -10);
        ctx.arc(0, -10, 18, Math.PI, 0, false);
        ctx.lineTo(18, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Mini absorption pattern strip inside the gate
        const sw = 24;
        const sh = 6;
        const sx = -sw / 2;
        const sy = 2;
        const grad = ctx.createLinearGradient(sx, 0, sx + sw, 0);
        grad.addColorStop(0, '#ef4444');
        grad.addColorStop(0.35, '#facc15');
        grad.addColorStop(0.65, '#22c55e');
        grad.addColorStop(1, '#8b5cf6');
        ctx.fillStyle = grad;
        ctx.globalAlpha = unlocked || isActive ? 0.95 : 0.45;
        ctx.fillRect(sx, sy, sw, sh);

        ctx.fillStyle = '#040b09';
        for (const p of patterns[idx]) {
          ctx.fillRect(sx + p * sw - 0.8, sy, 1.6, sh);
        }

        // Status glyph
        ctx.globalAlpha = 1;
        ctx.fillStyle = unlocked ? '#fef08a' : 'rgba(230, 247, 241, 0.7)';
        ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(unlocked ? 'OPEN' : String(idx + 1), 0, -12);

        ctx.restore();
      });
    }

    drawConnectedSpectroscopes(ctx) {
      const n1x = this.cx - Math.min(this.ringRadius * 1.15, this.width * 0.28);
      const n1y = this.cy - this.ringRadius * 0.62;
      const n2x = this.cx + Math.min(this.ringRadius * 1.15, this.width * 0.28);
      const n2y = n1y;

      ctx.save();
      ctx.lineCap = 'round';

      // White light entering Node 1 from the left edge
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, n1y - 18);
      ctx.lineTo(n1x, n1y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, n1y - 18);
      ctx.lineTo(n1x, n1y);
      ctx.stroke();

      // White light beam connecting Node 1 to Node 2
      ctx.strokeStyle = 'rgba(220, 252, 244, 0.22)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(n1x, n1y);
      ctx.lineTo(n2x, n2y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(n1x, n1y);
      ctx.lineTo(n2x, n2y);
      ctx.stroke();

      // Animated glowing bridges triggered by opposite-polarity matches
      for (const b of this.bridges) {
        const alpha = clamp(b.life / b.maxLife, 0, 1);
        const span = n2x - n1x;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 22;

        // Rippling energy arc
        const grad = ctx.createLinearGradient(n1x, n1y, n2x, n2y);
        grad.addColorStop(0, '#5eead4');
        grad.addColorStop(0.5, '#fef08a');
        grad.addColorStop(1, b.color);

        ctx.strokeStyle = grad;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        for (let s = 0; s <= 24; s++) {
          const t = s / 24;
          const x = n1x + span * t;
          const waveY = Math.sin(t * Math.PI * 3 + this.wavePhase * 4) * 12 * Math.sin(t * Math.PI);
          if (s === 0) ctx.moveTo(x, n1y + waveY);
          else ctx.lineTo(x, n1y + waveY);
        }
        ctx.stroke();

        // Travelling golden energy orb along the bridge
        const orbT = (1 - alpha);
        const ox = n1x + span * orbT;
        const oy = n1y + Math.sin(orbT * Math.PI * 3 + this.wavePhase * 4) * 12 * Math.sin(orbT * Math.PI);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ox, oy, 4.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Animated 6-color spectral dispersion (red, orange, yellow, green, blue, violet)
      const spectrum = [
        { color: '#ef4444', glow: 'rgba(239, 68, 68, 0.5)' },   // Red
        { color: '#f97316', glow: 'rgba(249, 115, 22, 0.5)' },  // Orange
        { color: '#facc15', glow: 'rgba(250, 204, 21, 0.5)' },  // Yellow
        { color: '#22c55e', glow: 'rgba(34, 197, 94, 0.5)' },   // Green
        { color: '#3b82f6', glow: 'rgba(59, 130, 246, 0.5)' },  // Blue
        { color: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.5)' },  // Violet
      ];
      const fanLen = Math.min(this.width * 0.24, 175);
      const wave = (Math.sin(this.wavePhase * 0.8) + 1) * 0.5;
      const spread = 0.52 + wave * 0.08;

      spectrum.forEach((ray, idx) => {
        const t = idx / (spectrum.length - 1);
        const a = -spread + t * spread * 2;
        const pulse = 0.82 + 0.18 * Math.sin(this.wavePhase * 1.8 - idx * 0.55);
        const len = fanLen * (0.9 + 0.1 * Math.sin(this.wavePhase * 1.4 + idx * 0.6));
        const ex = n2x + Math.cos(a) * len;
        const ey = n2y + Math.sin(a) * len;

        ctx.strokeStyle = ray.glow;
        ctx.globalAlpha = 0.28 * pulse;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(n2x, n2y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.strokeStyle = ray.color;
        ctx.globalAlpha = 0.92 * pulse;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(n2x, n2y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Travelling light pulse along each spectral ray
        const pt = ((this.wavePhase * 0.28 + idx * 0.14) % 1);
        const px = n2x + Math.cos(a) * len * pt;
        const py = n2y + Math.sin(a) * len * pt;
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.85 * (1 - pt * 0.5);
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, TAU);
        ctx.fill();
      });

      // Draw the two connected jade prism nodes
      ctx.globalAlpha = 1;
      for (const [nx, ny] of [[n1x, n1y], [n2x, n2y]]) {
        ctx.save();
        ctx.translate(nx, ny);
        ctx.fillStyle = '#0c2920';
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#5eead4';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(13, 10);
        ctx.lineTo(-13, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 1, 2.8, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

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
      for (let i = 0; i < this.crystals.length; i++) {
        const c = this.crystals[i];
        const isSelected = i === this.selectedCrystalIndex;
        const band = BANDS[c.bandIndex];
        const x = this.cx + Math.cos(c.angle) * this.ringRadius;
        const y = this.cy + Math.sin(c.angle) * this.ringRadius;
        const lifeRatio = clamp(c.life / c.maxLife, 0, 1);

        // Dashed alignment guide line to the selected jade block
        if (isSelected) {
          ctx.save();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(this.cx, this.cy);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(x, y);

        // Pulsing selection reticle highlight
        if (isSelected) {
          const pulse = 1 + Math.sin(this.wavePhase * 2.2) * 0.08;
          const sr = (c.radius + 17) * pulse;
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2.5;
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(0, 0, sr, 0, TAU);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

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

        // Positive (+) / Negative (-) polarity badge
        const isPos = c.polarity !== -1;
        ctx.fillStyle = isPos ? '#fef08a' : '#fb7185';
        ctx.strokeStyle = '#04110d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(c.radius * 0.72, -c.radius * 0.72, 7.5, 0, TAU);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#04110d';
        ctx.font = '900 11px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(isPos ? '+' : '−', c.radius * 0.72, -c.radius * 0.72 + 0.5);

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

    drawAbsorptionSpectrum(ctx) {
      const band = BANDS[this.activeBand] || BANDS[0];
      // Unique dark missing-color line positions (0..1 across the visible spectrum)
      const patterns = [
        [0.18, 0.31, 0.56, 0.78],       // Celadon (Jade Mist)
        [0.12, 0.42, 0.49, 0.69, 0.86], // Emerald (Bamboo)
        [0.09, 0.24, 0.61, 0.82],       // Amber (Lantern Gold)
        [0.21, 0.36, 0.53, 0.74, 0.91], // Cobalt (Starlight)
      ];
      const lines = patterns[this.activeBand] || patterns[0];

      const barW = Math.min(this.width * 0.58, 420);
      const barH = 18;
      const x = (this.width - barW) / 2;
      const y = this.height - 54;

      ctx.save();
      // Continuous visible spectrum gradient (red -> orange -> yellow -> green -> blue -> violet)
      const grad = ctx.createLinearGradient(x, 0, x + barW, 0);
      grad.addColorStop(0.0, '#ef4444');
      grad.addColorStop(0.2, '#f97316');
      grad.addColorStop(0.4, '#facc15');
      grad.addColorStop(0.6, '#22c55e');
      grad.addColorStop(0.8, '#3b82f6');
      grad.addColorStop(1.0, '#8b5cf6');

      ctx.fillStyle = grad;
      ctx.fillRect(x, y, barW, barH);

      // Unique dark absorption lines (missing colors)
      ctx.fillStyle = '#040b09';
      for (const pos of lines) {
        const lx = x + pos * barW;
        ctx.fillRect(lx - 2, y - 1, 4, barH + 2);
      }

      // Subtle frame border
      ctx.strokeStyle = band.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, barW, barH);

      // Element signature label
      ctx.fillStyle = 'rgba(230, 247, 241, 0.82)';
      ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${band.name.toUpperCase()} ABSORPTION SIGNATURE (${band.nm} nm)`, this.width / 2, y - 4);

      ctx.restore();
    }

    drawCounterweights(ctx) {
      if (this.selectedLevel === 0 || this.counterweights.length === 0) return;

      for (const cw of this.counterweights) {
        const x = cw.side === 'left' ? this.width * 0.14 : this.width * 0.86;
        const y = this.height * 0.62;
        const ratio = clamp(cw.timer / cw.maxTimer, 0, 1);
        const danger = ratio < 0.35;
        const jitter = danger ? (Math.random() - 0.5) * 2.5 : 0;

        ctx.save();
        ctx.translate(x + jitter, y + jitter);

        // Suspension chain
        ctx.strokeStyle = 'rgba(138, 181, 165, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -110);
        ctx.lineTo(0, -24);
        ctx.stroke();

        // Carved stone counterweight block
        ctx.fillStyle = danger ? '#3b1d23' : '#1e2c28';
        ctx.strokeStyle = danger ? '#fb7185' : '#6ee7b7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-24, -24, 48, 48, 6);
        ctx.fill();
        ctx.stroke();

        // Visible jagged cracks proportional to damage
        const crackAlpha = clamp(1 - ratio, 0.18, 1);
        ctx.strokeStyle = danger ? `rgba(251, 113, 133, ${crackAlpha})` : `rgba(5, 14, 11, ${crackAlpha})`;
        ctx.lineWidth = danger ? 2.2 : 1.8;
        ctx.beginPath();
        ctx.moveTo(-14, -20);
        ctx.lineTo(-4, -4);
        ctx.lineTo(-10, 10);
        if (ratio < 0.72) {
          ctx.lineTo(4, 22);
        }
        if (ratio < 0.48) {
          ctx.moveTo(14, -18);
          ctx.lineTo(2, -2);
          ctx.lineTo(12, 14);
        }
        ctx.stroke();

        // Danger countdown readout
        ctx.fillStyle = danger ? '#fecdd3' : '#e6f7f1';
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.ceil(cw.timer)}s`, 0, 36);

        ctx.restore();
      }
    }

    drawTutorialHint(ctx) {
      if (this.state !== 'playing') return;

      let text = '';
      if (this.selectedLevel === 0) {
        const gateOpen = this.unlockedGates[0];
        if (this.hits === 0 && !gateOpen) {
          if (this.selectedCrystalIndex < 0) {
            text = 'Step 1: Select a jade block (Click or Tab)';
          } else if (this.crystals.length >= 2) {
            text = 'Drag or hold Q/E to move + and − blocks together • ←/→ aims beam • 1–4 matches band';
          } else {
            text = 'Align beam (←/→) and match band (1) to activate spectroscope & unlock gate';
          }
        } else if (gateOpen && this.hits < (LEVELS[0].goalHits || 6)) {
          text = `Elemental Gate Open! Resonances: ${this.hits}/${LEVELS[0].goalHits} to unlock Level 2`;
        } else {
          return;
        }
      } else {
        const openCount = this.unlockedGates.filter(Boolean).length;
        text = `Gates: ${openCount}/4 • Bridges: ${this.bridgeCount}/2 • Resonances: ${this.hits}/${LEVELS[1].goalHits}`;
      }

      ctx.save();
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      const padX = 16;
      const w = Math.min(this.width - 28, ctx.measureText(text).width + padX * 2);
      const h = 28;
      const x = (this.width - w) / 2;
      const y = 14;

      ctx.fillStyle = 'rgba(7, 20, 16, 0.82)';
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6f7f1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, this.width / 2, y + h / 2 + 0.5);
      ctx.restore();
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
