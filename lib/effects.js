// Effects that need the whole clip. They run in slices, so the interface stays
// responsive, and are free of audio APIs so they can be unit tested.
import { createFft } from "./dsp.js";

const SLICE_MS = 20;
export const CANCELLED = new Error("Cancelled");

/** Calls work(0..count-1), pausing regularly. `job` may cancel or watch it. */
async function inSlices(count, work, job) {
  let sliceEnd = Date.now() + SLICE_MS;
  for (let i = 0; i < count; i++) {
    work(i);
    if (Date.now() < sliceEnd) continue;
    job?.onProgress?.((i + 1) / count);
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (job?.cancelled) throw CANCELLED;
    sliceEnd = Date.now() + SLICE_MS;
  }
}

const SIZE = 2048;
const BINS = SIZE / 2 + 1;

/** Frames of a signal as spectra, and back. `position` may be outside it. */
function createFrames(input, window) {
  const fft = createFft(SIZE);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  return {
    re,
    im,
    read(position) {
      for (let i = 0; i < SIZE; i++) re[i] = (input[position + i] ?? 0) * window[i];
      im.fill(0);
      fft(re, im);
    },
    /** Bins above the middle must mirror those below it. */
    addTo(output, position, gain = 1) {
      fft(im, re);
      const from = Math.max(0, -position);
      const to = Math.min(SIZE, output.length - position);
      for (let i = from; i < to; i++) {
        output[position + i] += (re[i] / SIZE) * window[i] * gain;
      }
    },
  };
}

const PROFILE_FRAMES = 300;
// Noise power varies from frame to frame. This share of frames lies below
// PROFILE_LEVEL times the mean, so the quiet frames reveal the mean.
const PROFILE_SHARE = 0.2;
const PROFILE_LEVEL = -Math.log(1 - PROFILE_SHARE);

/** Mean power of the steady background in every bin, or null for silence. */
function findNoise(frames, count, hop) {
  const step = Math.max(1, count / PROFILE_FRAMES);
  const spectra = [];
  for (let f = 0; f < count; f += step) {
    frames.read(Math.floor(f) * hop);
    const power = new Float32Array(BINS);
    let total = 0;
    for (let k = 0; k < BINS; k++) {
      power[k] = frames.re[k] ** 2 + frames.im[k] ** 2;
      total += power[k];
    }
    if (total > 1e-6) spectra.push(power); // digital silence says nothing
  }
  if (spectra.length < 8) return null;
  const column = new Float32Array(spectra.length);
  const at = Math.floor(spectra.length * PROFILE_SHARE);
  return Float64Array.from({ length: BINS }, (_, k) => {
    spectra.forEach((power, i) => (column[i] = power[k]));
    return column.sort()[at] / PROFILE_LEVEL;
  });
}

const NOISE_HOP = SIZE / 2;
const NOISE_MEMORY = 0.94;

/**
 * Lowers steady background sound such as a fan by up to `depthDb`. A Wiener
 * filter with the decision-directed estimate of Ephraim and Malah, which avoids
 * the watery tones of plain subtraction.
 */
export async function reduceNoise(input, depthDb, job) {
  const window = Float64Array.from({ length: SIZE }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / SIZE));
  const frames = createFrames(input, window);
  const noise = findNoise(frames, Math.floor((input.length - SIZE) / NOISE_HOP) + 1, NOISE_HOP);
  if (!noise) return input;
  const floor = 10 ** (-depthDb / 20);
  const clean = new Float64Array(BINS); // signal to noise in the frame before
  const output = new Float32Array(input.length);
  const { re, im } = frames;

  await inSlices(Math.ceil(input.length / NOISE_HOP) + 1, (f) => {
    const position = (f - 1) * NOISE_HOP;
    frames.read(position);
    for (let k = 0; k < BINS; k++) {
      const ratio = (re[k] ** 2 + im[k] ** 2) / (noise[k] + 1e-12);
      const now = Math.max(0, ratio - 1);
      const estimate = f ? NOISE_MEMORY * clean[k] + (1 - NOISE_MEMORY) * now : now;
      const wiener = estimate / (1 + estimate);
      clean[k] = wiener * wiener * ratio;
      const gain = Math.max(floor, wiener);
      re[k] *= gain;
      im[k] *= gain;
      if (k && k < SIZE / 2) {
        re[SIZE - k] *= gain;
        im[SIZE - k] *= gain;
      }
    }
    frames.addTo(output, position);
  }, job);
  return output;
}

/**
 * Changes the length by `factor` and keeps the pitch (WSOLA): overlaps short
 * pieces, each moved a little to where it continues the wave before it.
 */
export async function stretch(input, sampleRate, factor, job) {
  const hop = Math.round(sampleRate * 0.02);
  const reach = Math.round(sampleRate * 0.012); // finds periods down to 42 Hz
  const output = new Float32Array(Math.round(input.length * factor));
  const rise = Float64Array.from({ length: hop }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / hop));
  const at = (i) => input[i] ?? 0;
  const likeness = (a, b, step) => {
    let product = 0;
    let energy = 1e-9;
    for (let i = 0; i < hop; i += step) {
      const v = at(a + i);
      product += v * at(b + i);
      energy += v * v;
    }
    return product / Math.sqrt(energy);
  };
  const best = (centre, target, range, move, step) => {
    let found = centre;
    let score = -Infinity;
    for (let d = -range; d <= range; d += move) {
      const s = likeness(centre + d, target, step);
      if (s > score) [score, found] = [s, centre + d];
    }
    return found;
  };

  let position = 0;
  await inSlices(Math.ceil(output.length / hop), (n) => {
    if (n) {
      const next = position + hop; // what followed the previous piece
      const wanted = Math.round((n * hop) / factor);
      position = best(best(wanted, next, reach, 6, 12), next, 6, 1, 4);
    }
    const start = n * hop;
    for (let i = 0; i < hop; i++) {
      // Fades in over the end of the previous piece, then fades out
      if (start + i < output.length) output[start + i] += at(position + i) * (n ? rise[i] : 1);
      if (start + hop + i < output.length) output[start + hop + i] += at(position + hop + i) * (1 - rise[i]);
    }
  }, job);
  return output;
}

const TAPS = 16; // on each side
const PHASES = 512;

/** Plays `input` `ratio` times as fast, with a low-pass against aliasing. */
export async function resample(input, ratio, job) {
  const cutoff = Math.min(1, 1 / ratio) * 0.95;
  const half = Math.ceil(TAPS / cutoff);
  const table = new Float32Array((PHASES + 1) * 2 * half);
  for (let p = 0; p <= PHASES; p++) {
    for (let i = 0; i < 2 * half; i++) {
      const x = i - half + 1 - p / PHASES;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x * cutoff) / (Math.PI * x * cutoff);
      const w = Math.abs(x) >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * x) / half);
      table[p * 2 * half + i] = cutoff * sinc * w;
    }
  }
  const output = new Float32Array(Math.floor(input.length / ratio));
  const block = 4096;
  await inSlices(Math.ceil(output.length / block), (b) => {
    const end = Math.min(output.length, (b + 1) * block);
    for (let n = b * block; n < end; n++) {
      const position = n * ratio;
      const base = Math.floor(position);
      const row = Math.round((position - base) * PHASES) * 2 * half;
      let sum = 0;
      for (let i = 0; i < 2 * half; i++) sum += (input[base - half + 1 + i] ?? 0) * table[row + i];
      output[n] = sum;
    }
  }, job);
  return output;
}

const ROBOT_HZ = 100;

const meanSquare = (samples) => {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return sum / samples.length;
};

/** Speaks everything at one fixed pitch, by removing the phase of each frame. */
export async function robotize(input, sampleRate, job) {
  const hop = Math.round(sampleRate / ROBOT_HZ);
  const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const frames = createFrames(input, window);
  const output = new Float32Array(input.length);
  const { re, im } = frames;
  await inSlices(Math.ceil((input.length + SIZE) / hop), (f) => {
    const position = f * hop - SIZE;
    frames.read(position);
    for (let k = 0; k < SIZE; k++) {
      // The sign puts the pulse in the middle of the frame
      re[k] = Math.hypot(re[k], im[k]) * (k % 2 ? -1 : 1);
      im[k] = 0;
    }
    frames.addTo(output, position);
  }, job);
  // Aligned phases change the level, so match the original
  const gain = Math.sqrt(meanSquare(input) / Math.max(1e-12, meanSquare(output)));
  for (let i = 0; i < output.length; i++) output[i] *= gain;
  return output;
}

/** Smooth fades at the start and end, in place. */
export function fade(samples, fadeIn, fadeOut) {
  const curve = (i, length) => 0.5 - 0.5 * Math.cos((Math.PI * i) / length);
  const first = Math.min(samples.length, fadeIn);
  const last = Math.min(samples.length, fadeOut);
  for (let i = 0; i < first; i++) samples[i] *= curve(i, first);
  for (let i = 0; i < last; i++) samples[samples.length - 1 - i] *= curve(i, last);
}
