import assert from "node:assert/strict";
import test from "node:test";
import * as dsp from "./dsp.js";
import { createSoundAnalysis, F_MIN, F_MAX, BAND_COUNT, bandToHz } from "./soundAnalysis.js";

const RATE = 48000;
const near = (actual, expected, tolerance, message = "") =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} expected ${expected} ± ${tolerance}, got ${actual}`
  );
/** parts: [frequency, amplitude] */
const tones = (parts, length, rate = RATE, noise = 0) => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1;
  return Float32Array.from({ length }, (_, i) =>
    parts.reduce(
      (sum, [f, a]) => sum + a * Math.sin((2 * Math.PI * f * i) / rate),
      noise * random()
    )
  );
};
const run = (signal, rate = RATE) => {
  const analysis = createSoundAnalysis(rate);
  const lengths = [480, 1024, 3000, 7]; // phones deliver uneven buffers
  for (let at = 0, n = 0; at < signal.length; n++) {
    analysis.push(signal.subarray(at, at + lengths[n % 4]));
    at += lengths[n % 4];
  }
  return analysis;
};

test("A-weighting matches the IEC 61672 table", () => {
  for (const [f, db] of [[31.62, -39.4], [100, -19.1], [1000, 0], [3981, 1.0], [10000, -2.5]])
    near(dsp.aWeightingDb(f), db, 0.15, `${f} Hz`);
});

test("spectrum energy matches a direct DFT and the signal's mean square", () => {
  const signal = tones([[1000, 0.5], [3100, 0.2]], 512, RATE, 0.1);
  const energy = dsp.createSpectrum(512)(signal);
  const w = Array.from({ length: 512 }, (_, i) =>
    0.42 - 0.5 * Math.cos((2 * Math.PI * i) / 512) + 0.08 * Math.cos((4 * Math.PI * i) / 512));
  const scale = 2 / (512 * w.reduce((s, v) => s + v * v, 0));
  for (let k = 0; k < 256; k++) {
    let re = 0, im = 0;
    signal.forEach((x, i) => {
      re += x * w[i] * Math.cos((2 * Math.PI * k * i) / 512);
      im -= x * w[i] * Math.sin((2 * Math.PI * k * i) / 512);
    });
    near(energy[k], scale * (re * re + im * im), 1e-9, `bin ${k}`);
  }
  const tone = dsp.createSpectrum(4096)(tones([[1000, 0.5]], 4096));
  near(dsp.energyToDb(tone.reduce((a, b) => a + b)), -9.03, 0.05);
});

for (const rate of [44100, 48000]) {
  test(`a 1 kHz tone gives the true level, frequency and pitch at ${rate} Hz`, () => {
    const { state } = run(tones([[1000, 0.1]], rate * 4, rate), rate);
    near(state.level.fast, -23.01, 0.1, "level");
    near(state.level.average, -23.01, 0.1, "average");
    near(state.level.min, -23.01, 0.2, "min");
    near(state.background, -23, 0.5, "background");
    near(state.dominant.hz, 1000, 1, "dominant");
    near(state.dominant.db, -23.01, 1.5, "dominant level");
    near(state.pitch.hz, 1000, 3, "pitch");
    near(state.wave.rmsDb, -23.01, 0.1, "rms");
    near(state.wave.crestDb, 3.01, 0.1, "crest");
    near(state.wave.zeroCrossingRate, 2000, 25, "crossings");
    assert.ok(state.balance[1] > 0.99);
    assert.equal(state.events.length, 0);
    const loudest = state.bands.indexOf(Math.max(...state.bands));
    near(bandToHz((loudest + 0.5) / BAND_COUNT), 1000, 60, "band");
  });
}

test("pitch is the fundamental, even when it is weak or missing", () => {
  for (const f of [55, 82.41, 110, 220, 440, 987.77, 2000]) {
    const parts = [[f, 0.05], [2 * f, 0.3], [3 * f, 0.2]].filter(([hz]) => hz < 7000);
    near(dsp.detectPitch(tones(parts, 1024, 16000), 16000).hz, f, f * 0.01, `${f}`);
  }
  near(dsp.detectPitch(tones([[400, 0.2], [600, 0.2], [800, 0.2]], 1024, 16000), 16000).hz, 200, 2);
});

test("noise has no clear pitch, tone or dominant frequency", () => {
  const { state } = run(tones([], RATE * 3, RATE, 0.1));
  assert.equal(state.pitch, null);
  assert.equal(state.dominant, null);
  assert.ok(state.flatness > 0.4, `flatness ${state.flatness}`);
});

test("THD matches known harmonics", () => {
  // 10% second and 5% third harmonic: sqrt(0.01 + 0.0025) = 11.18%
  const { state } = run(tones([[440, 0.2], [880, 0.02], [1320, 0.01]], RATE * 2, RATE, 1e-5));
  near(state.tone.f0, 440, 0.5);
  near(state.tone.thdPercent, 11.18, 0.1);
  near(state.tone.harmonics[1].relativeDb, -20, 0.1);
  near(state.tone.harmonics[2].relativeDb, -26.02, 0.1);
  assert.equal(state.tone.harmonics[4].relativeDb, null);
});

test("a clean tone has almost no THD, and noise is not counted as harmonics", () => {
  near(run(tones([[1000, 0.2]], RATE * 2)).state.tone.thdPercent, 0, 0.05);
  assert.ok(run(tones([[1000, 0.2]], RATE * 2, RATE, 0.01)).state.tone.thdPercent < 0.5);
});

test("SNR matches a tone in known noise", () => {
  // Sine 0.2 against uniform noise of 0.02: 0.02 / (0.0004 / 3) = 21.8 dB,
  // and only 20 of the 24 kHz of noise is counted: + 0.8 dB
  near(run(tones([[1000, 0.2]], RATE * 2, RATE, 0.02)).state.tone.snrDb, 22.55, 0.5);
});

test("mains hum is found, but a voice-like 110 Hz tone is not hum", () => {
  const hum = [[50, 0.01], [100, 0.02], [150, 0.01]];
  assert.equal(run(tones(hum, RATE * 4, RATE, 0.002)).state.hum, 50);
  assert.equal(run(tones([[60, 0.01], [120, 0.02]], RATE * 4, RATE, 0.002)).state.hum, 60);
  assert.equal(run(tones([[110, 0.05], [220, 0.05]], RATE * 4, RATE, 0.002)).state.hum, null);
});

test("two loud moments are two events with their level and frequency", () => {
  const signal = tones([], RATE * 6, RATE, 0.001);
  for (const start of [2, 4]) {
    tones([[2000, 0.3]], RATE / 2).forEach((v, i) => (signal[start * RATE + i] += v));
  }
  const { state } = run(signal);
  assert.equal(state.events.length, 2);
  near(state.events[0].db, -12.3, 0.5); // -13.5, A-weighted at 2 kHz
  near(state.events[0].hz, 2000, 5);
  near(state.events[0].time - state.events[1].time, 2, 0.1);
  assert.ok(state.background < -50 && state.level.max > -15);
});

test("the average is an energy average and percentiles follow time", () => {
  const meter = dsp.createLevelMeter();
  let level;
  for (let i = 0; i < 1000; i++) level = meter.add(dsp.dbToEnergy(i % 2 ? -20 : -20), 0.02);
  for (let i = 0; i < 1000; i++) level = meter.add(dsp.dbToEnergy(-60), 0.02);
  near(level.average, -23.01, 0.05);
  near(meter.exceeded(90), -60, 0.5);
  near(meter.exceeded(10), -20, 0.5);
});

test("resampling keeps low tones and removes those that would alias", () => {
  const convert = (f) => {
    const out = [];
    dsp.createResampler(48000, 16000)(tones([[f, 0.5]], 48000), (v) => out.push(v));
    return out;
  };
  const kept = convert(1000);
  near(kept.length, 16000, 2);
  near(dsp.measureWaveform(kept.slice(2000), 16000).rmsDb, -9.03, 0.2);
  assert.ok(dsp.measureWaveform(convert(14000).slice(2000), 16000).rmsDb < -28);
});

test("notes and cents", () => {
  assert.deepEqual(dsp.toNote(440), { name: "A", octave: 4, cents: 0 });
  assert.deepEqual(dsp.toNote(261.63), { name: "C", octave: 4, cents: 0 });
  near(dsp.toNote(445).cents, 20, 1);
});

test("silence gives finite levels and nothing else", () => {
  const { state } = run(new Float32Array(RATE * 4));
  assert.ok(Number.isFinite(state.level.fast) && Number.isFinite(state.wave.rmsDb));
  for (const key of ["pitch", "dominant", "tone", "hum"]) assert.equal(state[key], null, key);
});

test("one second of audio is analysed much faster than real time", () => {
  const signal = tones([[440, 0.1]], RATE * 5, RATE, 0.01);
  const started = performance.now();
  run(signal);
  const share = (performance.now() - started) / 5000;
  console.log(`analysis uses ${(share * 100).toFixed(1)}% of real time`);
  assert.ok(share < 0.5);
});
