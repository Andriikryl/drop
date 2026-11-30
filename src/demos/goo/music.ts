/**
 * A tiny synthesised house loop (kick, clap, hats, bass, pluck) so the demo needs no audio file,
 * plus an analyser that turns the sound into the signals the goo listens to.
 */
export interface MusicState {
  isActive: boolean;
  low: number;
  lowPulse: number;
  mid: number;
  midPulse: number;
  high: number;
  bands: number[]; // BAND_COUNT log-spaced bands, each auto-normalised to roughly 0..1
}

export const BAND_COUNT = 8;

const BPM = 122;
const STEP = 60 / BPM / 4; // a 16th note
const PLUCK = [0, 3, 7, 10, 12, 10, 7, 3]; // minor pentatonic-ish
const BASS = [55, 55, 65.4, 49];

export function createMusic() {
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let data: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  let noise: AudioBuffer | null = null;
  let timer = 0;
  let nextTime = 0;
  let step = 0;
  let playing = false;

  const state: MusicState = { isActive: false, low: 0, lowPulse: 0, mid: 0, midPulse: 0, high: 0, bands: new Array(BAND_COUNT).fill(0) };
  let lowAvg = 0;
  let midAvg = 0;
  const peaks: number[] = new Array(BAND_COUNT).fill(0.2);

  const noiseSource = (time: number, duration: number) => {
    const s = ctx!.createBufferSource();
    s.buffer = noise;
    s.start(time, Math.random() * 0.5, duration);
    return s;
  };

  function kick(t: number) {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(0.95, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + 0.4);
  }
  function clap(t: number) {
    const f = ctx!.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1500;
    f.Q.value = 0.9;
    const g = ctx!.createGain();
    for (const d of [0, 0.012, 0.026]) g.gain.setValueAtTime(0.5, t + d), g.gain.exponentialRampToValueAtTime(0.05, t + d + 0.01);
    g.gain.setValueAtTime(0.5, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    noiseSource(t, 0.25).connect(f).connect(g).connect(master!);
  }
  function hat(t: number, open: boolean) {
    const f = ctx!.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(open ? 0.2 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.16 : 0.04));
    noiseSource(t, 0.2).connect(f).connect(g).connect(master!);
  }
  function bass(t: number, freq: number) {
    const o = ctx!.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = ctx!.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 240;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + STEP * 1.8);
    o.connect(f).connect(g).connect(master!);
    o.start(t);
    o.stop(t + STEP * 2);
  }
  function pluck(t: number, semitone: number) {
    const o = ctx!.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 220 * Math.pow(2, semitone / 12);
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + 0.25);
  }

  let master: GainNode | null = null;

  function schedule() {
    while (nextTime < ctx!.currentTime + 0.15) {
      const s = step % 16;
      if (s % 4 === 0) kick(nextTime);
      if (s === 4 || s === 12) clap(nextTime);
      if (s % 4 === 2) hat(nextTime, true);
      else if (s % 2 === 1) hat(nextTime, false);
      if (s % 4 === 2) bass(nextTime, BASS[Math.floor(step / 16) % BASS.length]);
      if (s % 2 === 0 && (s + Math.floor(step / 16)) % 3 !== 0) pluck(nextTime, PLUCK[(step / 2) % PLUCK.length | 0]);
      nextTime += STEP;
      step++;
    }
  }

  function init() {
    if (ctx) return;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.55;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.35;
    data = new Uint8Array(analyser.frequencyBinCount);
    master.connect(analyser);
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }

  async function start() {
    init();
    await ctx!.resume();
    if (playing) return;
    playing = true;
    state.isActive = true;
    step = 0;
    nextTime = ctx!.currentTime + 0.08;
    timer = window.setInterval(schedule, 25);
  }
  function stop() {
    playing = false;
    state.isActive = false;
    clearInterval(timer);
    state.low = state.lowPulse = state.mid = state.midPulse = state.high = 0;
    state.bands.fill(0);
    ctx?.suspend();
  }

  /** Reads the analyser and fills `state`. Pulses are how far a band jumps above its own slow average. */
  function update(dt: number) {
    if (!playing || !analyser || !ctx) return state;
    analyser.getByteFrequencyData(data);
    const binHz = ctx.sampleRate / analyser.fftSize;
    const avg = (from: number, to: number) => {
      let sum = 0;
      let n = 0;
      for (let i = Math.max(1, Math.floor(from / binHz)); i <= Math.min(data.length - 1, Math.floor(to / binHz)); i++) {
        sum += data[i];
        n++;
      }
      return n ? sum / n / 255 : 0;
    };
    const low = Math.min(1, avg(30, 150) * 1.5);
    const mid = Math.min(1, avg(150, 2500) * 2.2);
    const high = Math.min(1, avg(2500, 9000) * 3.2);
    // log-spaced bands: every lobe of the goo listens to its own slice of the spectrum
    for (let b = 0; b < BAND_COUNT; b++) {
      const f0 = 40 * Math.pow(9000 / 40, b / BAND_COUNT);
      const f1 = 40 * Math.pow(9000 / 40, (b + 1) / BAND_COUNT);
      const v = avg(f0, f1);
      peaks[b] = Math.max(0.18, v, peaks[b] * Math.exp(-0.35 * dt)); // slow auto-gain per band
      state.bands[b] = Math.pow(Math.min(1, v / peaks[b]), 1.6);
    }
    const k = 1 - Math.exp(-6 * dt);
    state.lowPulse = Math.min(1, Math.max(0, low - lowAvg) * 3.6);
    state.midPulse = Math.min(1, Math.max(0, mid - midAvg) * 4.2);
    lowAvg += (low - lowAvg) * k;
    midAvg += (mid - midAvg) * k;
    state.low = low;
    state.mid = mid;
    state.high = high;
    return state;
  }

  return {
    start,
    stop,
    update,
    state,
    get playing() {
      return playing;
    },
    suspend() {
      if (playing) ctx?.suspend();
    },
    resume() {
      if (playing) ctx?.resume();
    },
    dispose() {
      clearInterval(timer);
      playing = false;
      ctx?.close();
      ctx = null;
    },
  };
}
