// What a level means for people. Limits:
// - Sleep 30 dBA and classroom 35 dBA: WHO Guidelines for Community Noise
// - Hearing: NIOSH, 85 dBA for 8 hours, half the time for every 3 dB more

const ZONES = [
  { below: 30, label: "Very quiet", status: "good" },
  { below: 45, label: "Quiet", status: "good" },
  { below: 60, label: "Moderate", status: "good" },
  { below: 75, label: "Loud", status: "warning" },
  { below: 85, label: "Very loud", status: "serious" },
  { below: Infinity, label: "Can harm hearing", status: "critical" },
];

export const describeLevel = (db) => ZONES.find((zone) => db < zone.below);

const USES = [
  { name: "Sleeping", limit: 30, source: "WHO bedroom guideline" },
  { name: "Studying", limit: 35, source: "WHO classroom guideline" },
  { name: "Easy conversation", limit: 55, source: "a rule of thumb" },
];
// Uncalibrated microphones are not exact enough for a hard limit
const BORDERLINE_DB = 5;

export const rateUses = (average) =>
  USES.map((use) => ({
    ...use,
    verdict:
      average <= use.limit
        ? "good"
        : average <= use.limit + BORDERLINE_DB
          ? "borderline"
          : "loud",
  }));

/** Hours a day at this level before NIOSH's limit, or null when below 80 dBA. */
export const safeHours = (db) => (db < 80 ? null : 8 / 2 ** ((db - 85) / 3));

export function formatDuration(hours) {
  const minutes = hours * 60;
  if (minutes < 1) return "under 1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${+hours.toFixed(1)} h`;
}

export const formatHz = (hz) =>
  hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${hz.toFixed(hz < 100 ? 1 : 0)} Hz`;

export const formatTime = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
