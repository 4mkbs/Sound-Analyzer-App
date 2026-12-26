import assert from "node:assert/strict";
import test from "node:test";
import { createLabelPicker, prepareClip } from "./labels.js";
import { describeLevel, formatDuration, rateUses, safeHours } from "./levels.js";
import { createRecording, encodeWav, MAX_SECONDS, sessionsToCsv } from "./recording.js";

test("NIOSH limits: 8 h at 85 dBA, half for every 3 dB", () => {
  assert.equal(safeHours(79), null);
  for (const [db, hours] of [[85, 8], [88, 4], [94, 1], [100, 0.25]])
    assert.ok(Math.abs(safeHours(db) - hours) < 1e-9);
  assert.equal(formatDuration(0.25), "15 min");
  assert.equal(formatDuration(8), "8 h");
});

test("levels and uses change at their limits", () => {
  assert.equal(describeLevel(29.9).label, "Very quiet");
  assert.equal(describeLevel(85).status, "critical");
  assert.deepEqual(rateUses(33).map((u) => u.verdict), ["borderline", "good", "good"]);
  assert.deepEqual(rateUses(70).map((u) => u.verdict), ["loud", "loud", "loud"]);
});

test("a recording becomes a valid WAV and clips loud samples", () => {
  const recording = createRecording(48000);
  recording.add(Float32Array.of(0, 0.5));
  recording.add(Float32Array.of(-2, 2));
  const samples = recording.toSamples();
  assert.deepEqual([...samples], [0, 16384, -32767, 32767]);
  const wav = encodeWav(samples, 48000);
  const view = new DataView(wav.buffer);
  assert.equal(wav.length, 52);
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), "RIFF");
  assert.equal(view.getUint32(4, true), 44);
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getInt16(46, true), 16384);
});

test("a recording stops at its maximum length", () => {
  const recording = createRecording(10);
  assert.ok(recording.add(new Float32Array(10 * MAX_SECONDS)));
  assert.equal(recording.add(new Float32Array(1)), false);
  assert.equal(recording.seconds, MAX_SECONDS);
});

test("CSV quotes names and defuses spreadsheet formulas", () => {
  const session = { savedAt: 0, seconds: 5, average: 40, min: 30, max: 50, background: null, events: 1 };
  const rows = sessionsToCsv([
    { ...session, name: 'Room "A", east' },
    { ...session, name: "=1+1", calibrated: true },
  ]).split("\n");
  assert.equal(rows[1], '"Room ""A"", east",1970-01-01T00:00:00.000Z,5,40.0,30.0,50.0,,1,no');
  assert.ok(rows[2].startsWith('"\'=1+1"') && rows[2].endsWith("yes"));
});

test("labels are averaged, sorted and exclude silence", () => {
  const pick = createLabelPicker(["Speech", "Silence", "Music", "Dog"]);
  pick([0.9, 0.9, 0.2, 0]);
  assert.deepEqual(pick([0.7, 0.9, 0.9, 0.1]).map((l) => l.name), ["Speech", "Music"]);
});

test("quiet clips are raised and silence is skipped", () => {
  assert.equal(prepareClip(new Float32Array(10)), null);
  assert.ok(Math.abs(prepareClip(Float32Array.of(0.01, -0.05))[1] + 0.5) < 1e-6);
  assert.ok(Math.max(...prepareClip(Float32Array.of(0.001))) <= 0.1001);
});
