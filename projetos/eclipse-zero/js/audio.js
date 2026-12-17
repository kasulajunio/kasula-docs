(function () {
  "use strict";

  // Escala pentatônica maior em Dó/Fá (suave, espacial, sem dissonância áspera)
  const SCALE = [
    261.63, 293.66, 329.63, 392.0, 440.0,
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66
  ];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.master = null;
      this.lastPulse = 0;
      this.pulseStep = 0;
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.32;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.32, this.ctx.currentTime, 0.03);
      }
    }

    tone(freq, dur, type, vol, delay = 0, slideTo = null) {
      if (this.muted || !this.ctx || !this.master) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    launch(perfect = false) {
      this.tone(perfect ? 440 : 300, 0.16, "triangle", 0.28, 0, perfect ? 880 : 540);
      if (perfect) {
        this.tone(659.25, 0.28, "sine", 0.22, 0.02);
        this.tone(1046.5, 0.36, "sine", 0.18, 0.05);
      }
    }

    capture(combo) {
      const idx = Math.min(SCALE.length - 1, Math.max(0, combo));
      const root = SCALE[idx];
      this.tone(root, 0.34, "sine", 0.34, 0);
      this.tone(root * 1.5, 0.28, "triangle", 0.14, 0.03);
      this.tone(root * 0.5, 0.22, "sine", 0.16, 0, root * 0.48);
    }

    eclipse(combo) {
      const idx = Math.min(SCALE.length - 3, Math.max(0, combo));
      const f1 = SCALE[idx];
      const f2 = SCALE[idx + 2];
      const f3 = f1 * 2;
      this.tone(f1, 0.48, "sine", 0.34, 0);
      this.tone(f2, 0.48, "sine", 0.26, 0.045);
      this.tone(f3, 0.58, "triangle", 0.18, 0.09);
    }

    shard() {
      this.tone(880, 0.16, "sine", 0.24, 0, 1174.66);
      this.tone(1318.5, 0.22, "sine", 0.16, 0.04);
    }

    shieldUp() {
      this.tone(392, 0.25, "triangle", 0.22, 0);
      this.tone(523.25, 0.25, "triangle", 0.22, 0.06);
      this.tone(783.99, 0.42, "sine", 0.26, 0.12);
    }

    shieldBreak() {
      this.tone(620, 0.22, "sawtooth", 0.14, 0, 190);
      this.tone(420, 0.3, "triangle", 0.22, 0.03, 140);
    }

    graze() {
      this.tone(740, 0.11, "sine", 0.16, 0, 980);
    }

    warnTick() {
      this.tone(520, 0.06, "square", 0.05, 0, 460);
    }

    gameOver() {
      this.tone(240, 0.35, "triangle", 0.28, 0, 140);
      this.tone(180, 0.5, "sine", 0.26, 0.12, 78);
    }

    beat(nowMs, combo) {
      if (this.muted || !this.ctx || !this.master) return;
      const interval = Math.max(360, 580 - Math.min(combo, 12) * 14);
      if (nowMs - this.lastPulse < interval) return;
      this.lastPulse = nowMs;
      const bassNotes = [65.41, 65.41, 73.42, 82.41, 65.41, 65.41, 98.0, 82.41];
      const f = bassNotes[this.pulseStep % bassNotes.length];
      this.tone(f, 0.24, "sine", this.pulseStep % 2 === 0 ? 0.14 : 0.08, 0, f * 0.92);
      this.pulseStep++;
    }
  }

  window.EZAudio = SoundEngine;
})();
