(function () {
  "use strict";

  const SCALE = [
    261.63, 293.66, 329.63, 392.0, 440.0,
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66
  ];

  const ARP_PATTERN = [0, 2, 4, 5, 4, 2, 3, 1];
  const BASS_NOTES = [65.41, 65.41, 73.42, 82.41, 65.41, 65.41, 98.0, 82.41];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.master = null;
      this.filter = null;
      this.noiseBuf = null;
      this.lastPulse = 0;
      this.pulseStep = 0;
      this.focusActive = false;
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
        this.filter = this.ctx.createBiquadFilter();
        this.filter.type = "lowpass";
        this.filter.frequency.value = 18000;
        this.filter.Q.value = 0.7;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.34;

        this.filter.connect(this.master);
        this.master.connect(this.ctx.destination);

        // Buffer curto de ruído branco para hi-hat e impacto
        const len = Math.floor(this.ctx.sampleRate * 0.18);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch {
        this.ctx = null;
      }
    }

    setMuted(flag) {
      this.muted = Boolean(flag);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.03);
      }
    }

    setFocus(active) {
      const next = Boolean(active);
      if (next === this.focusActive) return;
      this.focusActive = next;
      if (this.filter && this.ctx) {
        this.filter.frequency.setTargetAtTime(next ? 460 : 18000, this.ctx.currentTime, 0.06);
      }
    }

    tone(freq, dur, type, vol, delay = 0, slideTo = null) {
      if (this.muted || !this.ctx || !this.filter) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(28, freq), now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(28, slideTo), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.filter);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    noise(dur, vol, hpFreq = 5200, delay = 0) {
      if (this.muted || !this.ctx || !this.filter || !this.noiseBuf) return;
      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = hpFreq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.filter);
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    launch(perfect = false, turbo = false) {
      if (turbo) {
        this.tone(180, 0.34, "sawtooth", 0.14, 0, 920);
        this.tone(360, 0.32, "triangle", 0.24, 0.02, 1240);
        this.noise(0.14, 0.12, 1800);
        return;
      }
      this.tone(perfect ? 440 : 300, 0.16, "triangle", 0.26, 0, perfect ? 880 : 540);
      if (perfect) {
        this.tone(659.25, 0.28, "sine", 0.22, 0.02);
        this.tone(1046.5, 0.36, "sine", 0.18, 0.05);
      }
    }

    capture(combo) {
      const idx = Math.min(SCALE.length - 1, Math.max(0, combo));
      const root = SCALE[idx];
      this.tone(root, 0.34, "sine", 0.32, 0);
      this.tone(root * 1.5, 0.28, "triangle", 0.14, 0.03);
      this.tone(root * 0.5, 0.22, "sine", 0.16, 0, root * 0.48);
    }

    eclipse(combo) {
      const idx = Math.min(SCALE.length - 3, Math.max(0, combo));
      const f1 = SCALE[idx];
      const f2 = SCALE[idx + 2];
      this.tone(f1, 0.48, "sine", 0.34, 0);
      this.tone(f2, 0.48, "sine", 0.26, 0.045);
      this.tone(f1 * 2, 0.58, "triangle", 0.18, 0.09);
      this.noise(0.1, 0.08, 4200, 0.02);
    }

    warp() {
      this.tone(261.63, 0.22, "triangle", 0.24, 0, 523.25);
      this.tone(392.0, 0.26, "triangle", 0.22, 0.05, 783.99);
      this.tone(523.25, 0.38, "sine", 0.26, 0.1, 1046.5);
      this.noise(0.16, 0.1, 2400, 0.04);
    }

    shard() {
      this.tone(880, 0.15, "sine", 0.22, 0, 1174.66);
      this.tone(1318.5, 0.2, "sine", 0.15, 0.04);
    }

    shieldUp() {
      this.tone(392, 0.25, "triangle", 0.22, 0);
      this.tone(523.25, 0.25, "triangle", 0.22, 0.06);
      this.tone(783.99, 0.42, "sine", 0.26, 0.12);
    }

    shieldBreak() {
      this.tone(620, 0.22, "sawtooth", 0.14, 0, 190);
      this.tone(420, 0.3, "triangle", 0.22, 0.03, 140);
      this.noise(0.12, 0.12, 1600);
    }

    graze() {
      this.tone(740, 0.11, "sine", 0.16, 0, 980);
    }

    warnTick() {
      this.tone(540, 0.055, "square", 0.045, 0, 470);
    }

    unlockChime() {
      this.tone(523.25, 0.2, "triangle", 0.22, 0);
      this.tone(659.25, 0.2, "triangle", 0.22, 0.07);
      this.tone(783.99, 0.24, "sine", 0.24, 0.14);
      this.tone(1046.5, 0.38, "sine", 0.26, 0.21);
    }

    gameOver() {
      this.setFocus(false);
      this.tone(240, 0.35, "triangle", 0.28, 0, 140);
      this.tone(180, 0.52, "sine", 0.26, 0.12, 74);
      this.noise(0.18, 0.09, 900);
    }

    beat(nowMs, combo) {
      if (this.muted || !this.ctx || !this.filter) return;
      const baseInterval = Math.max(250, 420 - Math.min(combo, 12) * 12);
      const interval = this.focusActive ? baseInterval * 1.45 : baseInterval;
      if (nowMs - this.lastPulse < interval) return;
      this.lastPulse = nowMs;

      const step = this.pulseStep++;
      // Sub-grave nos tempos pares
      if (step % 2 === 0) {
        const bf = BASS_NOTES[(step / 2) % BASS_NOTES.length];
        this.tone(bf, 0.26, "sine", step % 4 === 0 ? 0.15 : 0.09, 0, bf * 0.92);
      }
      // Arpejo suave a partir de combo 3
      if (combo >= 3) {
        const af = SCALE[ARP_PATTERN[step % ARP_PATTERN.length] + (combo >= 8 ? 5 : 0)];
        this.tone(af, 0.14, "triangle", combo >= 5 ? 0.08 : 0.05);
      }
      // Hi-hat leve em MODO HIPER (combo 5+)
      if (combo >= 5 && step % 2 === 1) {
        this.noise(0.04, 0.05, 6800);
      }
    }
  }

  window.EZAudio = SoundEngine;
})();
