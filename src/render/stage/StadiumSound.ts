/**
 * The sound of a stadium, synthesised.
 *
 * There are no audio files, for the same reason there are no images: it is all
 * filtered noise and a few oscillators. A crowd is noise shaped like a vowel.
 */
import { createRng } from '@/engine/rng';

import type { SoundCue } from './cues';

const NOISE_SECONDS = 4;
const MASTER = 0.55;
const MURMUR = 0.05;

export class StadiumSound {
  private readonly context = new AudioContext();
  private readonly master = this.context.createGain();
  private readonly noise = this.makeNoise();

  constructor(rain: number, muted: boolean) {
    this.master.gain.value = muted ? 0 : MASTER;
    this.master.connect(this.context.destination);
    this.startMurmur();
    if (rain > 0) this.startRain(rain);
  }

  /** Browsers keep audio asleep until the player touches the screen. */
  wake(): void {
    if (this.context.state === 'suspended') void this.context.resume();
  }

  setMuted(muted: boolean): void {
    this.master.gain.setTargetAtTime(muted ? 0 : MASTER, this.context.currentTime, 0.05);
  }

  /** `support` is how much of the ground is behind the player, 0..1. */
  play(cue: SoundCue, support: number): void {
    switch (cue) {
      case 'kick':
        this.thump(150, 0.9, 0.13);
        this.burst({ type: 'highpass', from: 2200, to: 1500, gain: 0.22, attack: 0.001, decay: 0.03 });
        break;
      case 'touch':
        this.thump(110, 0.45, 0.09);
        break;
      case 'net':
        this.burst({ type: 'bandpass', from: 5200, to: 2400, gain: 0.3, attack: 0.01, decay: 0.32 });
        break;
      case 'post':
        for (const [hz, gain] of [[830, 0.28], [1370, 0.16], [2240, 0.1]] as const) this.ring(hz, gain, 0.8);
        break;
      case 'roar':
        // Two formants of an open "ah", swelling as the whole ground joins in.
        this.burst({ type: 'bandpass', from: 520, to: 780, gain: 0.35 + support * 1.15, attack: 0.22, decay: 4.2 });
        this.burst({ type: 'bandpass', from: 1000, to: 1250, gain: 0.15 + support * 0.65, attack: 0.3, decay: 3.6 });
        break;
      case 'groan':
        this.burst({ type: 'bandpass', from: 520, to: 290, gain: 0.12 + support * 0.4, attack: 0.14, decay: 1.3 });
        break;
    }
  }

  /** Short for a restart, three long blasts for full time. */
  whistle(blasts: number): void {
    for (let i = 0; i < blasts; i += 1) {
      const start = this.context.currentTime + i * 0.42;
      const length = i === blasts - 1 && blasts > 1 ? 0.75 : 0.26;
      const tone = this.context.createOscillator();
      const pea = this.context.createOscillator();
      const wobble = this.context.createGain();
      const level = this.context.createGain();
      tone.type = 'triangle';
      tone.frequency.value = 2850;
      pea.frequency.value = 38;
      wobble.gain.value = 170;
      pea.connect(wobble).connect(tone.frequency);
      level.gain.setValueAtTime(0, start);
      level.gain.linearRampToValueAtTime(0.13, start + 0.015);
      level.gain.setValueAtTime(0.13, start + length - 0.04);
      level.gain.linearRampToValueAtTime(0, start + length);
      tone.connect(level).connect(this.master);
      for (const node of [tone, pea]) {
        node.start(start);
        node.stop(start + length + 0.05);
      }
    }
  }

  dispose(): void {
    void this.context.close();
  }

  private makeNoise(): AudioBuffer {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, sampleRate * NOISE_SECONDS, sampleRate);
    const data = buffer.getChannelData(0);
    const rng = createRng(2024);
    let smooth = 0;
    for (let i = 0; i < data.length; i += 1) {
      const white = rng.float(-1, 1);
      // Halfway between white and brown: hiss with a body to it.
      smooth = smooth * 0.9 + white * 0.1;
      data[i] = white * 0.35 + smooth * 1.6;
    }
    return buffer;
  }

  private loop(type: BiquadFilterType, hz: number, q: number, gain: number): GainNode {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    const level = this.context.createGain();
    level.gain.value = gain;
    source.connect(filter).connect(level).connect(this.master);
    source.start();
    return level;
  }

  /** The bed that is always there, breathing slowly so it never sounds looped. */
  private startMurmur(): void {
    for (const [hz, gain, rate] of [[420, MURMUR, 0.07], [900, MURMUR * 0.55, 0.11]] as const) {
      const level = this.loop('bandpass', hz, 0.7, gain);
      const breath = this.context.createOscillator();
      const depth = this.context.createGain();
      breath.frequency.value = rate;
      depth.gain.value = gain * 0.4;
      breath.connect(depth).connect(level.gain);
      breath.start();
    }
  }

  private startRain(amount: number): void {
    this.loop('highpass', 3200, 0.3, 0.035 * amount);
  }

  private burst(shape: {
    readonly type: BiquadFilterType;
    readonly from: number;
    readonly to: number;
    readonly gain: number;
    readonly attack: number;
    readonly decay: number;
  }): void {
    const now = this.context.currentTime;
    const end = now + shape.attack + shape.decay;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = shape.type;
    filter.Q.value = 1.1;
    filter.frequency.setValueAtTime(shape.from, now);
    filter.frequency.exponentialRampToValueAtTime(shape.to, end);
    const level = this.context.createGain();
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(shape.gain, now + shape.attack);
    level.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter).connect(level).connect(this.master);
    source.start(now, (now * 1.37) % NOISE_SECONDS);
    source.stop(end);
  }

  private thump(hz: number, gain: number, decay: number): void {
    this.tone(hz, hz * 0.35, gain, decay);
  }

  private ring(hz: number, gain: number, decay: number): void {
    this.tone(hz, hz, gain, decay);
  }

  private tone(from: number, to: number, gain: number, decay: number): void {
    const now = this.context.currentTime;
    const tone = this.context.createOscillator();
    const level = this.context.createGain();
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + decay);
    level.gain.setValueAtTime(gain, now);
    level.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    tone.connect(level).connect(this.master);
    tone.start(now);
    tone.stop(now + decay);
  }
}
