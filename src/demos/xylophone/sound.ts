/**
 * Sound, synthesized (no sample file): a struck-bar tone with a couple of inharmonic partials.
 *
 * Three octaves of a pentatonic scale up from C5 give fifteen notes across 64 bars, so roughly four neighbouring
 * bars share a pitch. That is deliberate: sweeping across bars in a hurry never sounds horrifying.
 * Browsers only allow audio after a user gesture, so the context is created when the player turns sound on.
 */
const C5 = 523.25;
const PENTATONIC = [0, 2, 4, 7, 9];
const NOTES = Array.from({ length: 15 }, (_, i) => C5 * Math.pow(2, (PENTATONIC[i % 5] + 12 * Math.floor(i / 5)) / 12));

export function createSound() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let on = false;
  let voices = 0;

  return {
    get enabled() {
      return on;
    },
    /** Must be called from a user gesture the first time. */
    async enable(value: boolean) {
      on = value;
      if (!value) return;
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = 0.32;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') await ctx.resume();
    },
    /** Play the note belonging to bar `index` (of `count`). */
    play(index: number, count: number) {
      if (!on || !ctx || !master || voices >= 10) return;
      const f = NOTES[Math.min(NOTES.length - 1, Math.floor((index * NOTES.length) / count))];
      const t = ctx.currentTime;

      // partial ratios and decays of a struck bar: bright and short on top, longer at the fundamental
      const partials: [number, number, number][] = [
        [1, 1.0, 0.9],
        [3.97, 0.32, 0.28],
        [9.3, 0.09, 0.1],
      ];
      voices++;
      let finished = 0;
      for (const [ratio, gain, decay] of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f * ratio;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(gain, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
        osc.connect(g).connect(master);
        osc.start(t);
        osc.stop(t + decay + 0.05);
        osc.onended = () => {
          if (++finished === partials.length) voices--;
        };
      }
    },
    dispose() {
      ctx?.close();
      ctx = null;
    },
  };
}
