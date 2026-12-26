export const MAX_SECONDS = 600; // about 58 MB at 48 kHz

export const toInt16 = (samples) =>
  Int16Array.from(samples, (v) => Math.round(Math.max(-1, Math.min(32767 / 32768, v)) * 32768));

/** Collects microphone samples as 16-bit audio. */
export function createRecording(sampleRate) {
  const blocks = [];
  let length = 0;
  return {
    sampleRate,
    get seconds() {
      return length / sampleRate;
    },
    /** Returns false when the recording is full. */
    add(samples) {
      if (length >= MAX_SECONDS * sampleRate) return false;
      blocks.push(toInt16(samples));
      length += samples.length;
      return true;
    },
    toSamples() {
      const all = new Int16Array(length);
      let at = 0;
      for (const block of blocks) {
        all.set(block, at);
        at += block.length;
      }
      return all;
    },
  };
}

/** Mono 16-bit WAV file. */
export function encodeWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at, value) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  bytes.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), 44);
  return bytes;
}

const quote = (value) => {
  // A leading = + - @ would run as a formula in a spreadsheet
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function sessionsToCsv(sessions) {
  const db = (v) => (v === null ? "" : v.toFixed(1));
  return [
    "Name,Date,Seconds,Average dBA,Minimum dBA,Maximum dBA,Background dBA,Loud events,Calibrated",
    ...sessions.map((s) =>
      [
        quote(s.name),
        new Date(s.savedAt).toISOString(),
        s.seconds,
        db(s.average),
        db(s.min),
        db(s.max),
        db(s.background),
        s.events,
        s.calibrated ? "yes" : "no",
      ].join(",")
    ),
  ].join("\n");
}
