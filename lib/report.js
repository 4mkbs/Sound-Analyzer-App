import { describeLevel, formatTime, rateUses, safeHours, formatDuration } from "./levels.js";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const db = (value) => (value == null ? "–" : value.toFixed(1));
const VERDICTS = { good: "Within", borderline: "Slightly above", loud: "Above" };
const CHART = { width: 640, height: 130, min: 20, max: 110 };

function chart(history) {
  if (!history || history.length < 2) return "";
  const y = (v) => {
    const share = Math.min(1, Math.max(0, (v - CHART.min) / (CHART.max - CHART.min)));
    return (CHART.height - 5 - share * (CHART.height - 10)).toFixed(1);
  };
  const x = (i) => (34 + (i / (history.length - 1)) * (CHART.width - 36)).toFixed(1);
  const grid = [30, 60, 90].map((v) =>
    `<line x1="34" x2="${CHART.width}" y1="${y(v)}" y2="${y(v)}" stroke="#d5d9e0"/><text x="26" y="${+y(v) + 4}" text-anchor="end">${v}</text>`
  );
  return `<p class="caption">Level in dBA, end of the measurement (up to one minute)</p>
<svg viewBox="0 0 ${CHART.width} ${CHART.height}">${grid.join("")}<polyline fill="none" stroke="#1f5fbf" stroke-width="1.5" points="${history.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/></svg>`;
}

function section(session, formatDate) {
  const hours = safeHours(session.average);
  const uses = rateUses(session.average).map(
    (use) => `<tr><td>${escape(use.name)}</td><td>${use.limit} dBA, ${escape(use.source)}</td><td>${VERDICTS[use.verdict]}</td></tr>`
  );
  if (hours) {
    uses.push(`<tr><td>Hearing</td><td>NIOSH daily limit at this level</td><td>${formatDuration(hours)} a day</td></tr>`);
  }
  const facts = [
    ["Average (LAeq)", db(session.average)],
    ["Minimum", db(session.min)],
    ["Maximum", db(session.max)],
    ["Background (L90)", db(session.background)],
    ["Loud moments", session.events],
    ["Length", formatTime(session.seconds)],
  ];
  return `<section><h2>${escape(session.name)}</h2>
<p>${escape(formatDate(session.savedAt))}. ${describeLevel(session.average).label}. ${session.calibrated ? "Level adjusted by the user." : "Not calibrated."}</p>
<div class="facts">${facts.map(([name, value]) => `<div><small>${name}</small><b>${value}</b></div>`).join("")}</div>
${chart(session.history)}
<table><tr><th>Use</th><th>Limit</th><th>Result</th></tr>${uses.join("")}</table></section>`;
}

/** Printable page for one or more saved measurements. */
export function buildReport(sessions, formatDate) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Sound level report</title><style>
@page { margin: 18mm }
body { font: 12px/1.5 system-ui, "Noto Sans Bengali", sans-serif; color: #16202e; margin: 0 }
h1 { font-size: 24px; margin: 0 0 4px } h2 { font-size: 17px; margin: 0 }
p { margin: 2px 0 10px } .caption, small, th { color: #505c6e } .caption { margin: 0 }
section { break-inside: avoid; border-top: 1px solid #b9c1cd; padding: 14px 0 }
.facts { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-bottom: 10px }
.facts small, .facts b { display: block } .facts b { font-size: 17px }
svg { width: 100%; font-size: 10px; fill: #505c6e } table { width: 100%; border-collapse: collapse }
th, td { text-align: left; padding: 4px 8px 4px 0; border-bottom: 1px solid #e3e6eb }
</style></head><body><h1>Sound level report</h1>
<p>Levels are in dBA and measured with the microphone of a phone or computer. They are estimates, not certified measurements. For a formal complaint, have the level confirmed with a certified sound level meter.</p>
${sessions.map((s) => section(s, formatDate)).join("\n")}
<p class="caption">Made with Sound Analyzer. Limits: WHO Guidelines for Community Noise, NIOSH.</p></body></html>`;
}
