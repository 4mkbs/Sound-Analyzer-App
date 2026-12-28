import assert from "node:assert/strict";
import test from "node:test";
import { createSpectrum, detectPitch, findDominant } from "./dsp.js";
import { CANCELLED, fade, reduceNoise, resample, robotize, stretch } from "./effects.js";
import {
  createLimiterCurve, createRoom, defaultSettings, EQ_HZ, EQ_PRESETS, eqResponseDb,
  isEdited, LIMITER_INPUT, measureClip, processClip, tailSeconds,
} from "./studio.js";

const RATE = 48000;
const near = (a, b, tolerance, what = "") =>
  assert.ok(Math.abs(a - b) <= tolerance, `${what} ${a} is not within ${tolerance} of ${b}`);
const tone = (hz, seconds, amplitude = 0.5) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / RATE));
const random = (() => {
  let seed = 7;
  return () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x3fffffff - 1;
})();
const noise = (seconds, amplitude) => Float32Array.from({ length: seconds * RATE }, () => amplitude * random());
const rmsDb = (x) => 10 * Math.log10(x.reduce((sum, v) => sum + v * v, 0) / x.length);
const strongest = (x) => findDominant(createSpectrum(4096)(x.subarray(x.length >> 1)), RATE).hz;
const middle = (x) => x.subarray(x.length >> 2, (3 * x.length) >> 2);

test("noise reduction lowers steady noise and keeps the sound in it", async () => {
  // Bursts of a chord, like speech with pauses
  const wanted = Float32Array.from({ length: 6 * RATE }, (_, i) =>
    Math.floor(i / RATE) % 2 ? 0.2 * (Math.sin(i * 0.05) + Math.sin(i * 0.12)) : 0
  );
  const hiss = noise(6, 0.02);
  const mixed = wanted.map((v, i) => v + hiss[i]);
  const quiet = (x) => rmsDb(x.subarray(2.2 * RATE, 2.8 * RATE));
  const loud = (x) => rmsDb(x.subarray(3.2 * RATE, 3.8 * RATE));
  for (const [depth, least] of [[10, 9], [24, 18]]) {
    const out = await reduceNoise(mixed, depth);
    assert.equal(out.length, mixed.length);
    assert.ok(quiet(mixed) - quiet(out) >= least, `${depth}: only ${quiet(mixed) - quiet(out)} dB`);
    near(loud(out), loud(mixed), 0.5, "wanted sound");
  }
});

test("noise reduction leaves silence and short clips alone", async () => {
  assert.deepEqual(await reduceNoise(new Float32Array(RATE), 24), new Float32Array(RATE));
  const short = tone(440, 0.05);
  assert.equal(await reduceNoise(short, 24), short);
});

test("stretching changes the length, not the pitch or level", async () => {
  for (const factor of [0.5, 0.8, 1.5, 2]) {
    const out = await stretch(tone(220, 2), RATE, factor);
    near(out.length, 2 * RATE * factor, 1);
    near(strongest(out), 220, 1, `factor ${factor}`);
    near(rmsDb(middle(out)), rmsDb(tone(220, 1)), 0.3, "level");
  }
});

test("resampling moves the pitch and does not alias", async () => {
  const up = await resample(tone(1000, 1), 1.5);
  near(up.length, RATE / 1.5, 1);
  near(strongest(up), 1500, 2);
  near(rmsDb(middle(up)), rmsDb(tone(1000, 1)), 0.1);
  assert.ok(rmsDb(middle(await resample(tone(20000, 1), 2))) < -60);
});

test("speed and pitch are independent", async () => {
  const samples = Int16Array.from(tone(440, 2), (v) => v * 32767);
  const clip = { samples, sampleRate: RATE };
  const settings = { ...defaultSettings(2), speed: 0.5, pitch: 12 };
  const out = await processClip(clip, settings);
  near(out.length, 4 * RATE, 2);
  near(strongest(out), 880, 3);
});

test("robot voice has one pitch and the original level", async () => {
  // A voice-like tone that rises from 150 to 250 Hz
  let phase = 0;
  const voice = Float32Array.from({ length: 2 * RATE }, (_, i) => {
    phase += (2 * Math.PI * (150 + (50 * i) / RATE)) / RATE;
    return 0.1 * [1, 2, 3, 4, 5].reduce((sum, n) => sum + Math.sin(n * phase) / n, 0);
  });
  const out = await robotize(voice, RATE);
  near(rmsDb(out), rmsDb(voice), 0.01);
  // Its waveform repeats every 1/100 s
  const part = middle(out);
  let same = 0;
  let all = 0;
  for (let i = 480; i < part.length; i++) {
    same += part[i] * part[i - 480];
    all += part[i] ** 2;
  }
  assert.ok(same / all > 0.95, `repeats only ${same / all}`);
});

test("an untouched clip stays exactly the same, and trimming selects", async () => {
  const samples = Int16Array.from({ length: RATE }, (_, i) => (i % 200) - 100);
  const clip = { samples, sampleRate: RATE };
  const same = await processClip(clip, defaultSettings(1));
  assert.ok(same.every((v, i) => v * 32768 === samples[i]));
  const part = await processClip(clip, { ...defaultSettings(1), from: 0.25, to: 0.5 });
  assert.equal(part.length, RATE / 4);
  assert.equal(part[0] * 32768, samples[RATE / 4]);
  assert.equal(isEdited(defaultSettings(1), 1), false);
  assert.equal(isEdited({ ...defaultSettings(1), eq: EQ_PRESETS.Bass }, 1), true);
});

test("fades do not change the cached clip", async () => {
  const clip = { samples: new Int16Array(4 * RATE).fill(16384), sampleRate: RATE };
  const cache = {};
  const faded = await processClip(clip, { ...defaultSettings(4), fadeIn: true, fadeOut: true }, cache);
  assert.equal(faded[0], 0);
  assert.equal(faded.at(-1), 0);
  near(faded[RATE / 2], 0.25, 0.001);
  assert.equal(faded[2 * RATE], 0.5);
  assert.equal((await processClip(clip, defaultSettings(4), cache))[0], 0.5);
  const short = new Float32Array(10).fill(1);
  fade(short, 100, 100);
  assert.ok(short.every(Number.isFinite));
});

test("a cancelled job stops", async () => {
  await assert.rejects(reduceNoise(noise(20, 0.1), 10, { cancelled: true }), CANCELLED);
});

test("equalizer response peaks at each band", () => {
  EQ_HZ.forEach((hz, i) => {
    const gains = EQ_HZ.map((_, k) => (k === i ? 6 : 0));
    near(eqResponseDb(gains, hz, RATE), 6, 1e-6);
    assert.ok(eqResponseDb(gains, hz / 4, RATE) < 1);
  });
  assert.equal(eqResponseDb(EQ_PRESETS.Flat, 1000, RATE), 0);
  // 16 kHz cannot exist in a 16 kHz recording
  assert.equal(eqResponseDb([0, 0, 0, 0, 0, 0, 0, 0, 0, 6], 1000, 16000), 0);
});

test("the limiter leaves normal levels alone and never reaches 1", () => {
  const curve = createLimiterCurve();
  const at = (x) => curve[Math.round(((x / LIMITER_INPUT + 1) / 2) * (curve.length - 1))];
  near(at(0.5), 0.5, 1e-3);
  near(at(-0.5), -0.5, 1e-3);
  assert.ok(curve.every((v, i) => Math.abs(v) < 1 && (!i || v >= curve[i - 1])));
});

test("the room dies away and has an energy of 1", () => {
  const room = createRoom(RATE);
  near(room.reduce((sum, v) => sum + v * v, 0), 1, 1e-4);
  assert.ok(rmsDb(room.subarray(-4800)) < rmsDb(room.subarray(0, 4800)) - 45);
  assert.equal(tailSeconds({ echo: 0, echoTime: 0.3, reverb: 0 }), 0);
  assert.ok(tailSeconds({ echo: 100, echoTime: 1, reverb: 100 }) <= 8);
});

test("a clip is measured in full", () => {
  const { bands, rmsDb: level, peakDb, seconds } = measureClip(tone(1000, 1), RATE);
  near(level, -9.03, 0.01);
  near(peakDb, -6.02, 0.01);
  assert.equal(seconds, 1);
  near(Math.max(...bands), -9.03, 1.5);
  measureClip(tone(1000, 0.01), RATE); // shorter than one frame
});

test("a minute of audio is processed quickly", async () => {
  const x = noise(60, 0.1);
  for (const [name, run] of [
    ["noise", () => reduceNoise(x, 24)],
    ["stretch", () => stretch(x, RATE, 1.25)],
    ["resample", () => resample(x, 1.25)],
    ["robot", () => robotize(x, RATE)],
  ]) {
    const start = process.cpuUsage(); // not the clock, so a busy computer does not matter
    await run();
    const { user, system } = process.cpuUsage(start);
    const time = (user + system) / 1000;
    console.log(`${name}: ${time.toFixed(0)} ms for 60 s`);
    assert.ok(time < 10000, name);
  }
});
