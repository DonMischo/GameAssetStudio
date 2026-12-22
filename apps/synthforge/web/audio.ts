import type { Stereo } from '../src/core';

/** Web Audio output. It only plays finished buffers; all sound is made by the core. */
export class Player {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  analyser!: AnalyserNode;
  private transportSrc: AudioBufferSourceNode | null = null;
  private transportStart = 0;
  private transportDur = 0;
  private transportOffset = 0;
  private transportLoop = false;
  private shots = new Set<AudioBufferSourceNode>();
  volume = 0.8;
  onTransportEnd: (() => void) | null = null;

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.78;
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private buffer(st: Stereo): AudioBuffer {
    const ctx = this.ensure();
    const b = ctx.createBuffer(2, st.l.length, st.sr);
    b.copyToChannel(st.l as Float32Array<ArrayBuffer>, 0);
    b.copyToChannel(st.r as Float32Array<ArrayBuffer>, 1);
    return b;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  /** overlaps with anything already playing; stopAll() ends it early */
  shot(st: Stereo): void {
    const ctx = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer(st);
    src.connect(this.master);
    src.onended = () => this.shots.delete(src);
    src.start();
    this.shots.add(src);
  }

  playTransport(st: Stereo, offset = 0, loop = false): void {
    this.stopTransport(false);
    const ctx = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = this.buffer(st);
    src.loop = loop;
    src.connect(this.master);
    this.transportDur = st.l.length / st.sr;
    this.transportOffset = Math.min(offset, this.transportDur - 0.01);
    this.transportLoop = loop;
    this.transportStart = ctx.currentTime;
    src.onended = () => {
      if (this.transportSrc === src) {
        this.transportSrc = null;
        this.transportOffset = 0;
        this.onTransportEnd?.();
      }
    };
    src.start(0, this.transportOffset);
    this.transportSrc = src;
  }

  stopTransport(notify = true): void {
    const s = this.transportSrc;
    this.transportSrc = null;
    if (s) {
      s.onended = null;
      try { s.stop(); } catch { /* already stopped */ }
    }
    if (notify) this.onTransportEnd?.();
  }

  /** silence: the transport and every shot */
  stopAll(): void {
    for (const s of this.shots) s.stop();
    this.shots.clear();
    this.stopTransport();
  }

  /** seconds into the transport buffer, or null when stopped */
  position(): number | null {
    if (!this.transportSrc || !this.ctx) return null;
    const t = this.ctx.currentTime - this.transportStart + this.transportOffset;
    return this.transportLoop ? t % this.transportDur : Math.min(t, this.transportDur);
  }

  get playing(): boolean {
    return this.transportSrc !== null;
  }
}

export function downloadBlob(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
