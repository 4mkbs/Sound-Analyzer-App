import {
  analyseHarmonics,
  createBinWeights,
  createLevelMeter,
  createResampler,
  createSpectrum,
  detectHum,
  detectPitch,
  energyToDb,
  findDominant,
  measureWaveform,
  peakBinToDb,
  spectralFlatness,
} from "./dsp.js";

export const FFT_SIZE = 4096;
const HOP = FFT_SIZE / 2;
const LONG_FFT_SIZE = 16384; // fine resolution for harmonics and hum
const LONG_EVERY = 4; // hops
const PITCH_EVERY = 2; // hops
const PITCH_WINDOW = 1024; // samples at LOW_RATE
const SETTLE_SECONDS = 0.3; // microphones often start with a click

export const LOW_RATE = 16000;
export const CLIP_LENGTH = 15600; // what YAMNet reads, 0.975 s
export const F_MIN = 25;
export const F_MAX = 16000;
export const BAND_COUNT = 96;
export const COLUMN_COUNT = 240;
export const LOW_MID_HZ = 250;
export const MID_HIGH_HZ = 4000;
export const HISTORY_SECONDS = 60;
const HISTORY_STEP = 0.25;
const HISTORY_LENGTH = HISTORY_SECONDS / HISTORY_STEP;

const EVENT_RISE_DB = 12;
const EVENT_MIN_GAP = 0.8; // seconds
const MAX_EVENTS = 30;
const DOMINANT_MIN_HZ = 40; // rumble below this would always win
const CLARITY_NEEDED = 0.9;

export const bandToHz = (position) => F_MIN * (F_MAX / F_MIN) ** position;
export const hzToBand = (hz) => Math.log(hz / F_MIN) / Math.log(F_MAX / F_MIN);

/** Reads the peak level of each logarithmic band, filling narrow low bands. */
export function createBandReader(sampleRate) {
  const binHz = sampleRate / FFT_SIZE;
  const top = FFT_SIZE / 2 - 1;
  const edges = Array.from({ length: BAND_COUNT + 1 }, (_, i) =>
    Math.min(top, bandToHz(i / BAND_COUNT) / binHz)
  );
  return (energy, out) => {
    for (let i = 0; i < BAND_COUNT; i++) {
      const from = Math.ceil(edges[i]);
      const to = Math.ceil(edges[i + 1]);
      let e = 0;
      if (from < to) {
        for (let k = from; k < to; k++) if (energy[k] > e) e = energy[k];
      } else {
        const x = (edges[i] + edges[i + 1]) / 2;
        const k = Math.floor(x);
        e = energy[k] + (energy[k + 1] - energy[k]) * (x - k);
      }
      out[i] = peakBinToDb(e);
    }
  };
}

/**
 * Turns microphone buffers of any length into every measurement in the app.
 * `state` is updated in place, so plots can read it on each frame. All levels
 * are in dBFS.
 */
export function createSoundAnalysis(sampleRate) {
  const spectrum = createSpectrum(FFT_SIZE);
  const longSpectrum = createSpectrum(LONG_FFT_SIZE);
  const weights = createBinWeights(FFT_SIZE, sampleRate);
  const readBands = createBandReader(sampleRate);
  const meter = createLevelMeter();
  const resample = createResampler(sampleRate, LOW_RATE);
  const dt = HOP / sampleRate;
  const binHz = sampleRate / FFT_SIZE;

  const samples = new Float32Array(LONG_FFT_SIZE); // newest at the end
  const low = new Float32Array(CLIP_LENGTH); // ring buffer at LOW_RATE
  let lowHead = 0;
  let lowCount = 0;
  let pending = 0;
  let received = 0;
  let hops = 0;
  let floor = null;
  let armed = true;
  let lastEventAt = -Infinity;
  let humRun = 0;
  let historyTime = 0;
  let historyMax = -Infinity;
  const share = [0, 0, 0];

  const state = {
    sampleRate,
    hopSeconds: dt,
    hops: 0,
    level: null, // { fast, average, min, max, time }
    background: null,
    wave: null,
    waveform: new Float32Array(FFT_SIZE),
    bands: new Float32Array(BAND_COUNT).fill(-140),
    columns: new Float32Array(BAND_COUNT * COLUMN_COUNT).fill(-140),
    columnHead: 0, // the next column to write, which is also the oldest
    dominant: null,
    balance: null, // shares of low, mid and high, adding up to 1
    flatness: null,
    pitch: null,
    tone: null,
    hum: null,
    history: [], // { time, max, average }
    events: [], // { time, db, hz }
  };

  const lastLow = (count) => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = low[(lowHead - count + i + CLIP_LENGTH) % CLIP_LENGTH];
    }
    return out;
  };

  const updateBalance = (energy) => {
    const sums = [0, 0, 0];
    for (let k = 2; k < energy.length; k++) {
      const hz = k * binHz;
      sums[hz < LOW_MID_HZ ? 0 : hz < MID_HIGH_HZ ? 1 : 2] += energy[k] * weights[k];
    }
    const keep = Math.exp(-dt / 0.4);
    for (let i = 0; i < 3; i++) share[i] = keep * share[i] + (1 - keep) * sums[i];
    const total = share[0] + share[1] + share[2];
    state.balance = total > 0 ? share.map((v) => v / total) : null;
    return sums[0] + sums[1] + sums[2];
  };

  const updateEvents = ({ fast, time }) => {
    // Follows quiet quickly and louder sound slowly
    floor = floor === null ? fast : fast < floor ? fast : floor + 1.5 * dt;
    if (armed && fast > floor + EVENT_RISE_DB && time - lastEventAt > EVENT_MIN_GAP) {
      armed = false;
      lastEventAt = time;
      state.events = [
        { time, db: fast, hz: state.dominant?.hz ?? null },
        ...state.events,
      ].slice(0, MAX_EVENTS);
    } else if (!armed) {
      const [latest, ...older] = state.events;
      if (fast > latest.db) {
        state.events = [
          { ...latest, db: fast, hz: state.dominant?.hz ?? latest.hz },
          ...older,
        ];
      }
      if (fast < latest.db - 8) {
        // Follow the sound down, so its own decay is not a new event
        armed = true;
        floor = fast;
      }
    }
  };

  const updateHistory = ({ fast, average, time }) => {
    historyMax = Math.max(historyMax, fast);
    historyTime += dt;
    if (historyTime < HISTORY_STEP) return;
    historyTime -= HISTORY_STEP;
    state.history = [...state.history, { time, max: historyMax, average }].slice(
      -HISTORY_LENGTH
    );
    historyMax = -Infinity;
  };

  const analyseHop = () => {
    hops++;
    const recent = samples.subarray(LONG_FFT_SIZE - FFT_SIZE);
    const energy = spectrum(recent);
    state.waveform.set(recent);
    state.wave = measureWaveform(recent, sampleRate);
    state.dominant = findDominant(energy, sampleRate, DOMINANT_MIN_HZ, F_MAX);
    state.flatness = spectralFlatness(energy, sampleRate);

    readBands(energy, state.bands);
    state.columns.set(state.bands, state.columnHead * BAND_COUNT);
    state.columnHead = (state.columnHead + 1) % COLUMN_COUNT;

    const level = meter.add(updateBalance(energy), dt);
    state.level = level;
    // The background needs a few seconds before it means anything
    state.background = level.time >= 3 ? meter.exceeded(90) : null;
    updateEvents(level);
    updateHistory(level);

    if (hops % PITCH_EVERY === 0 && lowCount >= PITCH_WINDOW) {
      const pitch = detectPitch(lastLow(PITCH_WINDOW), LOW_RATE);
      state.pitch = pitch && pitch.clarity >= CLARITY_NEEDED ? pitch : null;
    }
    if (hops % LONG_EVERY === 0 && received >= LONG_FFT_SIZE) {
      const fine = longSpectrum(samples);
      const f0 = state.pitch?.hz ?? state.dominant?.hz;
      state.tone = f0 ? analyseHarmonics(fine, sampleRate, f0) : null;
      // Hum is steady, unlike a voice that passes through 100 Hz
      const mains = detectHum(fine, sampleRate);
      // A single clap may hide it, so one miss does not start over
      humRun = mains ? Math.min(16, humRun + 1) : Math.max(0, humRun - 3);
      state.hum = humRun >= 12 ? mains : null;
    }
    state.hops = hops;
  };

  return {
    state,
    push(input) {
      resample(input, (v) => {
        low[lowHead] = v;
        lowHead = (lowHead + 1) % CLIP_LENGTH;
        lowCount++;
      });
      let offset = 0;
      while (offset < input.length) {
        const count = Math.min(HOP - pending, input.length - offset);
        samples.copyWithin(0, count);
        samples.set(input.subarray(offset, offset + count), LONG_FFT_SIZE - count);
        offset += count;
        pending += count;
        received += count;
        if (pending < HOP) continue;
        pending = 0;
        if (received >= SETTLE_SECONDS * sampleRate + FFT_SIZE) analyseHop();
      }
    },
    /** The last second at 16 kHz for the classifier, or null if too early. */
    getClip() {
      return lowCount >= CLIP_LENGTH ? lastLow(CLIP_LENGTH) : null;
    },
  };
}

/** The values worth keeping when a session ends, in displayed dB. */
export function summarise(state, offsetDb) {
  if (!state?.level || state.level.time < 1) return null;
  const { average, min, max, time } = state.level;
  return {
    seconds: Math.round(time),
    average: average + offsetDb,
    min: min + offsetDb,
    max: max + offsetDb,
    background: state.background === null ? null : state.background + offsetDb,
    events: state.events.length,
    history: state.history.map((h) => +(h.max + offsetDb).toFixed(1)),
  };
}
