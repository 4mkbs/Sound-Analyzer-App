// What the Studio can change, and the parts of it that need no audio API.
import { createSpectrum, dbToEnergy, energyToDb } from "./dsp.js";
import { fade, reduceNoise, resample, robotize, stretch } from "./effects.js";
import { BAND_COUNT, createBandReader, FFT_SIZE } from "./soundAnalysis.js";

export const MAX_EDIT_SECONDS = 300; // several copies must fit in a phone's memory
export const EQ_HZ = Array.from({ length: 10 }, (_, i) => 31.25 * 2 ** i);
export const EQ_LIMIT_DB = 12;
export const EQ_Q = Math.SQRT2; // one octave
export const FADE_SECONDS = 1;

export const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Bass: [6, 7, 5, 2, 0, 0, 0, 0, 0, 0],
  Voice: [-12, -9, -4, -1, 0, 2, 4, 4, 2, 0],
  Treble: [0, 0, 0, 0, 0, 1, 2, 4, 6, 6],
};
export const NOISE_DEPTH_DB = { Off: 0, Light: 10, Strong: 24 };

export const defaultSettings = (seconds) => ({
  from: 0,
  to: Math.min(seconds, MAX_EDIT_SECONDS),
  fadeIn: false,
  fadeOut: false,
  noise: "Off",
  speed: 1,
  pitch: 0, // semitones
  robot: false,
  eq: EQ_PRESETS.Flat,
  echo: 0, // percent
  echoTime: 0.3, // seconds
  reverb: 0, // percent
  volume: 0, // dB
});

export const isEdited = (settings, seconds) => {
  const untouched = defaultSettings(seconds);
  // The echo time does nothing without echo
  return Object.keys(untouched).some(
    (key) => key !== "echoTime" && String(settings[key]) !== String(untouched[key])
  );
};

/** False when the sound can skip the equalizer, echo, reverb and volume. */
export const needsChain = ({ eq, echo, reverb, volume }) =>
  eq.some(Boolean) || echo > 0 || reverb > 0 || volume !== 0;

/** The selected part as floating point samples. */
export function cutClip({ samples, sampleRate }, { from, to }) {
  const part = samples.subarray(Math.round(from * sampleRate), Math.round(to * sampleRate));
  return Float32Array.from(part, (v) => v / 32768);
}

/** Changes in these settings need processClip again. */
export const processKey = (s) =>
  JSON.stringify([s.from, s.to, s.noise, s.speed, s.pitch, s.robot, s.fadeIn, s.fadeOut]);

/**
 * Applies everything that needs the whole clip. `cache` keeps the slow noise
 * reduction between calls.
 */
export async function processClip(clip, settings, cache = {}, job) {
  const { sampleRate } = clip;
  const key = JSON.stringify([settings.from, settings.to, settings.noise]);
  if (cache.clip !== clip || cache.key !== key) {
    let part = cutClip(clip, settings);
    if (settings.noise !== "Off") {
      part = await reduceNoise(part, NOISE_DEPTH_DB[settings.noise], job);
    }
    Object.assign(cache, { clip, key, samples: part });
  }
  let samples = cache.samples;
  const ratio = 2 ** (settings.pitch / 12);
  const factor = ratio / settings.speed;
  if (Math.abs(factor - 1) > 1e-6) samples = await stretch(samples, sampleRate, factor, job);
  if (ratio !== 1) samples = await resample(samples, ratio, job);
  if (settings.robot) samples = await robotize(samples, sampleRate, job);
  if (settings.fadeIn || settings.fadeOut) {
    if (samples === cache.samples) samples = samples.slice();
    const length = Math.min(FADE_SECONDS * sampleRate, samples.length / 2);
    fade(samples, settings.fadeIn ? length : 0, settings.fadeOut ? length : 0);
  }
  return samples;
}

/** Level change of the equalizer at `hz`: the Web Audio "peaking" filters. */
export function eqResponseDb(gains, hz, sampleRate) {
  let total = 0;
  gains.forEach((gain, i) => {
    if (!gain || !isBandUsable(EQ_HZ[i], sampleRate)) return;
    const a = 10 ** (gain / 40);
    const w0 = (2 * Math.PI * EQ_HZ[i]) / sampleRate;
    const alpha = Math.sin(w0) / (2 * EQ_Q);
    const w = (2 * Math.PI * hz) / sampleRate;
    const power = (b0, b1, b2) =>
      (b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w)) ** 2 +
      (b1 * Math.sin(w) + b2 * Math.sin(2 * w)) ** 2;
    const middle = -2 * Math.cos(w0);
    total += 10 * Math.log10(
      power(1 + alpha * a, middle, 1 - alpha * a) / power(1 + alpha / a, middle, 1 - alpha / a)
    );
  });
  return total;
}
export const isBandUsable = (hz, sampleRate) => hz < 0.45 * sampleRate;

export const echoLevels = (percent) => ({
  level: (percent / 100) * 0.7,
  feedback: (percent / 100) * 0.6,
});
export const REVERB_SECONDS = 1.8;

/** Time until echo and reverb have faded by 60 dB. */
export function tailSeconds({ echo, echoTime, reverb }) {
  const { feedback } = echoLevels(echo);
  const repeats = echo ? 1 + Math.ceil(Math.log(0.001) / Math.log(feedback)) : 0;
  return Math.min(8, Math.max(repeats * echoTime, reverb ? REVERB_SECONDS : 0));
}

/** Sound of a room: noise that dies away. Always the same, with an energy of 1. */
export function createRoom(sampleRate) {
  const length = Math.round(REVERB_SECONDS * sampleRate);
  const room = new Float32Array(length);
  let seed = 1;
  let smooth = 0;
  let energy = 0;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    const share = i / length;
    // Walls absorb high sounds first, so the end is duller
    smooth += (seed / 0x3fffffff - 1 - smooth) * (0.8 - 0.65 * share);
    room[i] = smooth * 10 ** (-3 * share);
    energy += room[i] ** 2;
  }
  const scale = 1 / Math.sqrt(energy);
  return room.map((v) => v * scale);
}

export const LIMITER_INPUT = 8; // the curve covers -8 to 8
const KNEE = 0.9;

/** Leaves samples up to 0.9 alone and bends louder ones to stay below 1. */
export function createLimiterCurve() {
  const last = 16384;
  return Float32Array.from({ length: last + 1 }, (_, i) => {
    const x = ((2 * i) / last - 1) * LIMITER_INPUT;
    const size = Math.abs(x);
    if (size <= KNEE) return x;
    return Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((size - KNEE) / (1 - KNEE)) * 0.99);
  });
}

const ENVELOPE_POINTS = 400;
const SPECTRUM_FRAMES = 200;

/** Shape, average spectrum and levels of a clip, for the plots. */
export function measureClip(samples, sampleRate) {
  const envelope = new Float32Array(ENVELOPE_POINTS);
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    const at = Math.floor((i / samples.length) * ENVELOPE_POINTS);
    if (v > envelope[at]) envelope[at] = v;
    if (v > peak) peak = v;
    sum += v * v;
  }

  const spectrum = createSpectrum(FFT_SIZE);
  const readBands = createBandReader(sampleRate);
  const bands = new Float32Array(BAND_COUNT);
  const total = new Float64Array(BAND_COUNT);
  const last = Math.max(0, samples.length - FFT_SIZE);
  const count = Math.min(SPECTRUM_FRAMES, Math.floor(last / FFT_SIZE) + 1);
  const frame = new Float32Array(FFT_SIZE);
  for (let f = 0; f < count; f++) {
    const start = count > 1 ? Math.floor((last * f) / (count - 1)) : 0;
    frame.fill(0);
    frame.set(samples.subarray(start, start + FFT_SIZE));
    readBands(spectrum(frame), bands);
    for (let b = 0; b < BAND_COUNT; b++) total[b] += dbToEnergy(bands[b]);
  }
  return {
    seconds: samples.length / sampleRate,
    envelope,
    bands: Float32Array.from(total, (e) => energyToDb(e / count)),
    rmsDb: energyToDb(sum / Math.max(1, samples.length)),
    peakDb: energyToDb(peak * peak),
  };
}
