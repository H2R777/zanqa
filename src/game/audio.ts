// Synthesized Web Audio sound effects (zero external asset fetches)

class ZanqaAudio {
  private ctx: AudioContext | null = null;
  public muted = false;
  private killSoundBuffer: AudioBuffer | null = null;
  private killSoundState: 'idle' | 'loading' | 'ready' | 'missing' = 'idle';

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public getSharedContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  jump(isDouble = false): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(isDouble ? 340 * jitter : 220 * jitter, isDouble ? 620 : 410, 0.13, 'triangle', 0.09);
  }

  bounce(): void {
    this.playTone(180, 680, 0.22, 'sine', 0.12);
  }

  dash(): void {
    this.playTone(520, 180, 0.12, 'sawtooth', 0.05);
  }

  echo(combo: number): void {
    const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const base = notes[Math.min(notes.length - 1, Math.max(0, combo - 1))];
    this.playTone(base, base * 1.25, 0.16, 'sine', 0.1);
    setTimeout(() => {
      this.playTone(base * 1.5, base * 1.5, 0.14, 'triangle', 0.06);
    }, 55);
  }

  ping(): void {
    this.playTone(880, 1180, 0.09, 'sine', 0.08);
    setTimeout(() => this.playTone(1320, 1320, 0.1, 'sine', 0.06), 75);
  }

  hurt(): void {
    this.playTone(210, 65, 0.24, 'sawtooth', 0.12);
  }

  victory(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n, 0.32, 'triangle', 0.09), idx * 90);
    });
  }

  defeat(): void {
    const notes = [330, 293.66, 246.94, 196];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 0.94, 0.28, 'sawtooth', 0.07), idx * 110);
    });
  }

  wallJump(): void {
    this.playTone(260, 520, 0.11, 'triangle', 0.08);
  }

  vault(): void {
    this.playTone(300, 560, 0.1, 'sine', 0.07);
  }

  checkpoint(): void {
    this.playTone(523.25, 659.25, 0.12, 'sine', 0.09);
    setTimeout(() => this.playTone(783.99, 1046.5, 0.18, 'triangle', 0.08), 80);
  }

  push(hitTarget = false): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(260 * jitter, 95, 0.14, 'triangle', 0.13);
    if (hitTarget) {
      setTimeout(() => this.playTone(170, 52, 0.18, 'sawtooth', 0.16), 35);
      setTimeout(() => this.playTone(420, 160, 0.08, 'square', 0.06), 30);
    }
  }

  knockdown(): void {
    this.playTone(145, 42, 0.28, 'sawtooth', 0.17);
    setTimeout(() => this.playTone(240, 110, 0.12, 'triangle', 0.09), 90);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.8);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
    filter.Q.setValueAtTime(0.9, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  gunshot(weapon: 'ak47' | 'ump45' | 'mp40'): void {
    const jitter = 0.93 + Math.random() * 0.14;
    if (weapon === 'ak47') {
      this.playNoiseBurst(0.11, 950 * jitter, 0.22);
      this.playTone(170 * jitter, 46, 0.09, 'sawtooth', 0.14);
    } else if (weapon === 'ump45') {
      this.playNoiseBurst(0.075, 1380 * jitter, 0.16);
      this.playTone(230 * jitter, 68, 0.065, 'square', 0.08);
    } else {
      this.playNoiseBurst(0.055, 1750 * jitter, 0.13);
      this.playTone(300 * jitter, 90, 0.048, 'triangle', 0.07);
    }
  }

  /** Dry-fire click when the magazine is empty. */
  emptyClick(): void {
    this.playTone(1900, 1400, 0.04, 'square', 0.07);
  }

  /** Magazine out clicks at reload start. */
  reloadStart(): void {
    this.playNoiseBurst(0.05, 2100, 0.1);
    setTimeout(() => this.playNoiseBurst(0.05, 1600, 0.09), 90);
  }

  /** Magazine seated clack when the reload finishes. */
  reloadDone(): void {
    this.playNoiseBurst(0.06, 1200, 0.12);
    this.playTone(320, 180, 0.05, 'square', 0.06);
  }

  hitMarker(headshot = false): void {
    if (headshot) {
      this.playTone(1380, 920, 0.09, 'triangle', 0.14);
      setTimeout(() => this.playTone(1860, 1280, 0.08, 'sine', 0.1), 28);
    } else {
      this.playTone(980, 620, 0.055, 'triangle', 0.1);
    }
  }

  eliminated(): void {
    this.playTone(587.33, 880, 0.12, 'triangle', 0.12);
    setTimeout(() => this.playTone(1046.5, 1318.5, 0.18, 'sine', 0.11), 60);
  }

  private loadKillSound(): void {
    this.killSoundState = 'loading';
    const ctx = this.getSharedContext();
    if (!ctx) {
      this.killSoundState = 'missing';
      return;
    }
    fetch('/assets/sounds/kill.mp3')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`kill.mp3 ${r.status}`))))
      .then((buf) => ctx.decodeAudioData(buf))
      .then((audio) => {
        this.killSoundBuffer = audio;
        this.killSoundState = 'ready';
      })
      .catch(() => {
        this.killSoundState = 'missing';
      });
  }

  /** Custom kill sound (public/assets/sounds/kill.mp3) when present;
   *  otherwise the synthesized eliminated sting. Played for everyone in
   *  the room on any elimination (killer, victim, spectators). */
  killSound(): void {
    if (this.muted) return;
    if (this.killSoundState === 'ready' && this.killSoundBuffer) {
      const ctx = this.ensureContext();
      if (ctx) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = this.killSoundBuffer;
          const gain = ctx.createGain();
          gain.gain.value = 0.9;
          src.connect(gain);
          gain.connect(ctx.destination);
          src.start();
          return;
        } catch {
          // fall through to the synthesized sting
        }
      }
    }
    if (this.killSoundState === 'idle') this.loadKillSound();
    this.eliminated();
  }

  weaponSwitch(): void {
    this.playTone(420, 640, 0.05, 'triangle', 0.06);
  }

  respawn(): void {
    this.playTone(330, 660, 0.16, 'sine', 0.08);
  }

  cardDeal(): void {
    this.playNoiseBurst(0.04, 2400, 0.07);
    this.playTone(540, 380, 0.045, 'triangle', 0.04);
  }

  cardSlap(): void {
    this.playNoiseBurst(0.065, 1300, 0.16);
    this.playTone(185, 68, 0.07, 'triangle', 0.11);
  }

  cardCapture(count = 2): void {
    this.playNoiseBurst(0.055, 1800, 0.14);
    const base = Math.min(880, 440 + count * 45);
    this.playTone(base, base * 1.25, 0.09, 'triangle', 0.09);
  }

  rondaCallout(kind: 'ronda' | 'tringa' | 'missa' | 'este' | 'chain' | 'carta'): void {
    if (kind === 'tringa') {
      this.playTone(523.25, 659.25, 0.16, 'triangle', 0.13);
      setTimeout(() => this.playTone(659.25, 783.99, 0.16, 'triangle', 0.13), 85);
      setTimeout(() => this.playTone(1046.5, 1318.5, 0.28, 'sine', 0.12), 180);
    } else if (kind === 'missa' || kind === 'este') {
      this.playNoiseBurst(0.08, 1600, 0.18);
      this.playTone(659.25, 987.77, 0.14, 'triangle', 0.13);
      setTimeout(() => this.playTone(987.77, 1318.5, 0.2, 'sine', 0.1), 90);
    } else {
      this.playTone(493.88, 739.99, 0.13, 'triangle', 0.11);
      setTimeout(() => this.playTone(739.99, 987.77, 0.15, 'sine', 0.09), 75);
    }
  }

  rondaWin(won: boolean): void {
    if (won) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        setTimeout(() => this.playTone(freq, freq * 1.02, 0.22, 'triangle', 0.11), idx * 90);
      });
    } else {
      [392, 329.63, 261.63].forEach((freq, idx) => {
        setTimeout(() => this.playTone(freq, freq * 0.96, 0.22, 'sine', 0.09), idx * 120);
      });
    }
  }

  coinChime(): void {
    this.playTone(987.77, 1318.5, 0.09, 'sine', 0.09);
    setTimeout(() => this.playTone(1318.5, 1567.98, 0.12, 'sine', 0.08), 55);
  }
}

export const zanqaAudio = new ZanqaAudio();

