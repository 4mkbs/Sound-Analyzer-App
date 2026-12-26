// Microphones on phones can be very quiet, and the model expects normal levels
const MAX_GAIN = 100;
const TARGET_PEAK = 0.5;

/** Raises a quiet clip for the model. Returns null for silence. */
export function prepareClip(clip) {
  let peak = 0;
  for (const v of clip) peak = Math.max(peak, Math.abs(v));
  if (peak < 1e-4) return null;
  const gain = Math.min(MAX_GAIN, TARGET_PEAK / peak);
  return Float32Array.from(clip, (v) => v * gain);
}

/** Averages the last few results, so that labels do not flicker. */
export function createLabelPicker(labels, { keep = 3, count = 3, minimum = 0.15 } = {}) {
  const recent = [];
  return (scores) => {
    recent.push(scores);
    if (recent.length > keep) recent.shift();
    return labels
      .map((name, i) => ({
        name,
        score: recent.reduce((sum, s) => sum + s[i], 0) / recent.length,
      }))
      .filter(({ name, score }) => score >= minimum && name !== "Silence")
      .sort((a, b) => b.score - a.score)
      .slice(0, count);
  };
}
