import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aWeightingDb,
  createBinWeights,
  createLevelMeter,
  createLogBands,
  dbToEnergy,
  energyToDb,
  weightedEnergy,
} from "./dsp.js";

const RATE = 48000;
const FFT_SIZE = 2048;

const near = (actual, expected, tolerance, label) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ± ${tolerance}, got ${actual}`
  );

// What AnalyserNode does, per the Web Audio spec: Blackman window, DFT, 1/N, dB
function analyserBins(signal) {
  const n = signal.length;
  const windowed = signal.map(
    (x, i) =>
      x *
      (0.42 -
        0.5 * Math.cos((2 * Math.PI * i) / n) +
        0.08 * Math.cos((4 * Math.PI * i) / n))
  );
  return Float64Array.from({ length: n / 2 }, (_, k) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const phase = (2 * Math.PI * k * i) / n;
      re += windowed[i] * Math.cos(phase);
      im -= windowed[i] * Math.sin(phase);
    }
    return 20 * Math.log10(Math.max(Math.hypot(re, im) / n, 1e-12));
  });
}

const sine = (frequency, amplitude) =>
  Array.from(
    { length: FFT_SIZE },
    (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE)
  );

const weights = createBinWeights(FFT_SIZE / 2, RATE);
const levelOf = (signal) => energyToDb(weightedEnergy(analyserBins(signal), weights));

test("A-weighting matches the IEC 61672 table", () => {
  for (const [frequency, expected] of [
    [31.62, -39.4], // exact frequency of the 31.5 Hz band
    [100, -19.1],
    [1000, 0],
    [4000, 1.0],
    [10000, -2.5],
  ]) {
    near(aWeightingDb(frequency), expected, 0.1, `${frequency} Hz`);
  }
  assert.equal(aWeightingDb(0), -Infinity);
});

test("a 1 kHz sine reads its true RMS level", () => {
  near(levelOf(sine(1000, 1)), -3.01, 0.1, "full scale");
  near(levelOf(sine(1000, 0.1)), -23.01, 0.1, "20 dB lower");
});

test("doubling the amplitude adds 6 dB", () => {
  near(levelOf(sine(1000, 0.2)) - levelOf(sine(1000, 0.1)), 6.02, 0.05, "step");
});

test("a 4 kHz sine is A-weighted", () => {
  near(levelOf(sine(4000, 1)), -3.01 + 0.96, 0.1, "4 kHz");
});

test("log bands cover every bin once and locate a tone", () => {
  const bands = createLogBands(32, 25, 16000, FFT_SIZE / 2, RATE);
  for (let i = 1; i < bands.length; i++) {
    assert.equal(bands[i].start, bands[i - 1].end);
  }
  const bins = analyserBins(sine(1000, 1));
  const energies = bands.map((b) => weightedEnergy(bins, weights, b.start, b.end));
  const loudest = bands[energies.indexOf(Math.max(...energies))];
  assert.ok(loudest.center > 800 && loudest.center < 1250);
});

test("a constant signal has equal Fast and average levels", () => {
  const meter = createLevelMeter();
  let level;
  for (let i = 0; i < 200; i++) level = meter.add(dbToEnergy(-30), 0.02);
  near(level.fast, -30, 0.01, "fast");
  near(level.average, -30, 0.01, "average");
});

test("the average is an energy average, not a dB average", () => {
  const meter = createLevelMeter();
  meter.add(dbToEnergy(-20), 1);
  near(meter.add(dbToEnergy(-40), 1).average, -22.97, 0.01, "average");
});

test("silence gives a finite level", () => {
  assert.equal(createLevelMeter().add(0, 0.02).average, -120);
});
