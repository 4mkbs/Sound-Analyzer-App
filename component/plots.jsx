import {
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
} from "@shopify/react-native-skia";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BAND_COUNT,
  bandToHz,
  COLUMN_COUNT,
  HISTORY_SECONDS,
  hzToBand,
  LOW_MID_HZ,
  MID_HIGH_HZ,
} from "../lib/soundAnalysis";
import { formatHz } from "../lib/levels";
import { colors, type } from "../lib/theme";
import Plot from "./Plot";

const clamp = (v) => Math.min(1, Math.max(0, v));
const HZ_TICKS = [100, 1000, 10000];
const hzLabel = (hz) => (hz >= 1000 ? `${hz / 1000}k` : `${hz}`);

// Skia objects live outside JavaScript memory, so they are made once and reused
const fill = (color) => {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  return paint;
};
const stroke = (color, width) => {
  const paint = fill(color);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(width);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeJoin(StrokeJoin.Round);
  return paint;
};
const paints = {
  grid: stroke(colors.line, 1),
  trace: stroke(colors.accent, 2),
  max: stroke(colors.low, 2),
  average: stroke(colors.mid, 2),
  mark: stroke(colors.text, 2),
  dialInk: stroke(colors.dialInk, 1.5),
  dialDanger: stroke(colors.needle, 5),
  dialDangerTick: stroke(colors.needle, 1.5),
  dialDot: fill(colors.dialInk),
  needle: stroke(colors.needle, 2.5),
  image: Skia.Paint(),
  regions: [fill(colors.low), fill(colors.mid), fill(colors.high)],
  peak: fill(colors.textSoft),
};

/** Draws a line through y(0..count-1), reusing `path`. */
function drawLine(canvas, path, count, x, y, paint) {
  path.reset();
  for (let i = 0; i < count; i++) {
    if (i) path.lineTo(x(i), y(i));
    else path.moveTo(x(i), y(i));
  }
  canvas.drawPath(path, paint);
}

function usePath() {
  const ref = useRef(null);
  ref.current ??= Skia.Path.Make();
  return ref.current;
}

const regionOf = (hz) => (hz < LOW_MID_HZ ? 0 : hz < MID_HIGH_HZ ? 1 : 2);

/** Frequency labels under a plot with a logarithmic axis. */
function HzAxis() {
  return (
    <View style={styles.axis}>
      {HZ_TICKS.map((hz) => (
        <Text key={hz} style={[type.small, styles.tick, { left: `${hzToBand(hz) * 100}%` }]}>
          {hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}
        </Text>
      ))}
    </View>
  );
}

const DIAL_MIN = 20;
const DIAL_MAX = 120;
const DIAL_DANGER = 85; // the red zone, where hearing can be harmed
const DIAL_ANGLE = 42; // degrees to each side of straight up
const DIAL_HEIGHT = 208;
const DIAL_TOP = 44; // room for the numbers above the scale
const PIVOT_BELOW = 26; // the needle turns around a point under the dial

/** Position on the dial at `radius` from the pivot. */
function dialPoint(db, radius, width) {
  const share = clamp((db - DIAL_MIN) / (DIAL_MAX - DIAL_MIN));
  const angle = ((share * 2 - 1) * DIAL_ANGLE * Math.PI) / 180;
  return [
    width / 2 + Math.sin(angle) * radius,
    DIAL_HEIGHT + PIVOT_BELOW - Math.cos(angle) * radius,
  ];
}
const DIAL_RADIUS = DIAL_HEIGHT + PIVOT_BELOW - DIAL_TOP;
const DIAL_NUMBERS = [20, 40, 60, 80, 100, 120];

/** VU-style meter: a lit dial, a needle, and marks for minimum and maximum. */
export function LevelDial({ levelRef, offsetDb, active, label }) {
  const needle = useRef(DIAL_MIN);
  const path = usePath();
  const [width, setWidth] = useState(0);

  const draw = useCallback(
    (canvas, w) => {
      const line = (db, from, to, paint) => {
        const [x1, y1] = dialPoint(db, from, w);
        const [x2, y2] = dialPoint(db, to, w);
        canvas.drawLine(x1, y1, x2, y2, paint);
      };
      const arc = (from, to, paint) => {
        const steps = 40;
        const at = (i) => dialPoint(from + ((to - from) * i) / steps, DIAL_RADIUS, w);
        drawLine(canvas, path, steps + 1, (i) => at(i)[0], (i) => at(i)[1], paint);
      };
      arc(DIAL_MIN, DIAL_DANGER, paints.dialInk);
      arc(DIAL_DANGER, DIAL_MAX, paints.dialDanger);
      for (let db = DIAL_MIN; db <= DIAL_MAX; db += 5) {
        const long = db % 20 === 0;
        line(db, DIAL_RADIUS, DIAL_RADIUS + (long ? 11 : 6), db >= DIAL_DANGER ? paints.dialDangerTick : paints.dialInk);
      }

      const level = levelRef.current;
      const target = level ? level.fast + offsetDb : DIAL_MIN;
      needle.current += (target - needle.current) * (active ? 0.2 : 1);
      if (level) {
        for (const db of [level.min, level.max]) {
          const [x, y] = dialPoint(db + offsetDb, DIAL_RADIUS - 9, w);
          canvas.drawCircle(x, y, 4, paints.dialDot);
        }
      }
      line(needle.current, PIVOT_BELOW, DIAL_RADIUS + 4, paints.needle);
      canvas.drawCircle(w / 2, DIAL_HEIGHT + PIVOT_BELOW, 44, paints.dialDot);
    },
    [levelRef, offsetDb, active, path]
  );

  return (
    <View style={styles.dial} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2)}>
      <Plot height={DIAL_HEIGHT} draw={draw} active={active} label={label} />
      {width
        ? DIAL_NUMBERS.map((db) => {
            const [x, y] = dialPoint(db, DIAL_RADIUS + 22, width);
            return (
              <Text
                key={db}
                style={[styles.dialNumber, { left: x - 20, top: y - 9 }, db >= DIAL_DANGER && styles.dialDanger]}
              >
                {db}
              </Text>
            );
          })
        : null}
      <Text style={styles.dialUnit}>dBA</Text>
    </View>
  );
}

const HISTORY_MIN = 20;
const HISTORY_MAX = 110;

export function HistoryPlot({ history, offsetDb }) {
  const path = usePath();
  const draw = useCallback(
    (canvas, width, height) => {
      const y = (db) =>
        2 + (1 - clamp((db - HISTORY_MIN) / (HISTORY_MAX - HISTORY_MIN))) * (height - 4);
      for (const db of [30, 60, 90]) canvas.drawLine(0, y(db), width, y(db), paints.grid);
      if (history.length < 2) return;
      const end = history.at(-1).time;
      const x = (i) => width - ((end - history[i].time) / HISTORY_SECONDS) * width;
      drawLine(canvas, path, history.length, x, (i) => y(history[i].max + offsetDb), paints.max);
      drawLine(canvas, path, history.length, x, (i) => y(history[i].average + offsetDb), paints.average);
    },
    [history, offsetDb, path]
  );
  const top = (db) => `${(1 - (db - HISTORY_MIN) / (HISTORY_MAX - HISTORY_MIN)) * 100}%`;
  return (
    <View style={styles.stack}>
      <View style={styles.withScale}>
        <View style={styles.scale}>
          {[30, 60, 90].map((db) => (
            <Text key={db} style={[type.small, styles.scaleTick, { top: top(db) }]}>{db}</Text>
          ))}
        </View>
        <View style={styles.fill}>
          <Plot height={140} draw={draw} label="Level over the last minute" />
        </View>
      </View>
      <Legend items={[["Level", colors.low], ["Average", colors.mid]]} />
    </View>
  );
}

export function Legend({ items }) {
  return (
    <View style={styles.legend}>
      {items.map(([name, color, value]) => (
        <View key={name} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={[type.small, type.number]}>
            {name}
            {value ? <Text style={styles.legendValue}>  {value}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

const SPECTRUM_MIN = 0;
const SPECTRUM_MAX = 100;
const BARS = BAND_COUNT / 2;

/** Spectrum bars with peak hold. Touch or hover to read a frequency. */
export function SpectrumPlot({ analysisRef, active, offsetDb, onCursor }) {
  const heights = useRef(new Float32Array(BARS));
  const peaks = useRef(new Float32Array(BARS));
  const width = useRef(1);
  const [cursor, setCursor] = useState(null);

  const draw = useCallback(
    (canvas, w, h) => {
      width.current = w;
      const step = w / BARS;
      for (const db of [25, 50, 75]) {
        canvas.drawLine(0, h * (1 - db / 100), w, h * (1 - db / 100), paints.grid);
      }
      const bands = analysisRef.current?.state.bands;
      if (bands) {
        for (let i = 0; i < BARS; i++) {
          const db = Math.max(bands[2 * i], bands[2 * i + 1]) + offsetDb;
          const target = clamp((db - SPECTRUM_MIN) / (SPECTRUM_MAX - SPECTRUM_MIN));
          const now = heights.current[i];
          heights.current[i] = active ? now + (target - now) * (target > now ? 0.5 : 0.14) : target;
          peaks.current[i] = Math.max(heights.current[i], peaks.current[i] - 0.0025);
          const barHeight = heights.current[i] * h;
          const region = regionOf(bandToHz((i + 0.5) / BARS));
          if (barHeight > 1) {
            canvas.drawRRect(
              Skia.RRectXY(Skia.XYWHRect(i * step + 1, h - barHeight, step - 2, barHeight + 4), 3, 3),
              paints.regions[region]
            );
          }
          if (peaks.current[i] > 0.01) {
            canvas.drawRect(
              Skia.XYWHRect(i * step + 1, h * (1 - peaks.current[i]) - 3, step - 2, 1.5),
              paints.peak
            );
          }
        }
      }
      if (cursor !== null) canvas.drawLine(cursor * w, 0, cursor * w, h, paints.mark);
    },
    [analysisRef, active, offsetDb, cursor]
  );

  const point = (event) => {
    const { locationX, offsetX } = event.nativeEvent;
    const position = clamp((offsetX ?? locationX) / width.current);
    setCursor(position);
    onCursor(position);
  };
  const clear = () => {
    setCursor(null);
    onCursor(null);
  };
  return (
    <View>
      <View
        onStartShouldSetResponder={() => true}
        onResponderGrant={point}
        onResponderMove={point}
        onResponderRelease={clear}
        onResponderTerminate={clear}
        onPointerMove={point}
        onPointerLeave={clear}
      >
        <View pointerEvents="none">
          <Plot height={190} draw={draw} active={active} label="Frequency spectrum" />
        </View>
      </View>
      <HzAxis />
    </View>
  );
}

// From paper (quiet) through amber and red to near black (loud). Brightness
// falls evenly, so it also works without colour vision.
const RAMP = [
  [250, 250, 246], [251, 230, 168], [245, 194, 92], [231, 147, 50],
  [207, 94, 38], [166, 48, 40], [111, 24, 44], [52, 12, 30],
];
const COLOR_STEPS = 256;
const colorTable = new Uint8Array(COLOR_STEPS * 4);
for (let i = 0; i < COLOR_STEPS; i++) {
  const at = (i / (COLOR_STEPS - 1)) * (RAMP.length - 1);
  const k = Math.min(RAMP.length - 2, Math.floor(at));
  for (let c = 0; c < 3; c++) {
    colorTable[4 * i + c] = Math.round(RAMP[k][c] + (RAMP[k + 1][c] - RAMP[k][c]) * (at - k));
  }
  colorTable[4 * i + 3] = 255;
}
export const SPECTROGRAM_RANGE = [10, 80]; // displayed dB
const rampColor = (i) => `rgb(${RAMP[i].join(",")})`;

const IMAGE_INFO = {
  width: COLUMN_COUNT,
  height: BAND_COUNT,
  colorType: 4, // RGBA_8888
  alphaType: 1, // Opaque
};

export function SpectrogramPlot({ analysisRef, active, offsetDb }) {
  const cache = useRef({ pixels: new Uint8Array(COLUMN_COUNT * BAND_COUNT * 4) });

  const draw = useCallback(
    (canvas, width, height) => {
      const state = analysisRef.current?.state;
      canvas.drawColor(Skia.Color(rampColor(0)));
      if (!state) return;
      const { columns, columnHead } = state;
      const c = cache.current;
      const isNew = c.state !== state || c.offsetDb !== offsetDb || !c.image;

      if (isNew || c.hops !== state.hops) {
        const changed = isNew ? COLUMN_COUNT : Math.min(COLUMN_COUNT, state.hops - c.hops);
        const [min, max] = SPECTROGRAM_RANGE;
        for (let n = 1; n <= changed; n++) {
          const column = (columnHead - n + COLUMN_COUNT) % COLUMN_COUNT;
          for (let band = 0; band < BAND_COUNT; band++) {
            const db = columns[column * BAND_COUNT + band] + offsetDb;
            const color = Math.round(clamp((db - min) / (max - min)) * (COLOR_STEPS - 1)) * 4;
            const at = ((BAND_COUNT - 1 - band) * COLUMN_COUNT + column) * 4;
            for (let k = 0; k < 4; k++) c.pixels[at + k] = colorTable[color + k];
          }
        }
        c.image?.dispose();
        c.image = Skia.Image.MakeImage(IMAGE_INFO, Skia.Data.fromBytes(c.pixels), COLUMN_COUNT * 4);
        Object.assign(c, { state, offsetDb, hops: state.hops });
      }

      // The oldest column is at columnHead: draw that part first
      const older = COLUMN_COUNT - columnHead;
      const split = (older / COLUMN_COUNT) * width;
      const part = (from, count, x, w) =>
        count > 0 &&
        canvas.drawImageRectOptions(
          c.image,
          Skia.XYWHRect(from, 0, count, BAND_COUNT),
          Skia.XYWHRect(x, 0, w, height),
          FilterMode.Linear,
          MipmapMode.None,
          paints.image
        );
      part(columnHead, older, 0, split);
      part(0, columnHead, split, width - split);
    },
    [analysisRef, offsetDb]
  );

  return (
    <View style={styles.stack}>
      <View style={styles.withScale}>
        <View style={styles.scale}>
          {HZ_TICKS.map((hz) => (
            <Text key={hz} style={[type.small, styles.scaleTick, { top: `${(1 - hzToBand(hz)) * 100}%` }]}>
              {hzLabel(hz)}
            </Text>
          ))}
        </View>
        <View style={[styles.fill, styles.rounded]}>
          <Plot height={200} draw={draw} active={active} label="Spectrogram of the last 10 seconds" />
        </View>
      </View>
      <View style={styles.ramp}>
        <Text style={type.small}>{SPECTROGRAM_RANGE[0]} dB</Text>
        <View style={styles.rampColors}>
          {RAMP.map((_, i) => (
            <View key={i} style={[styles.fill, { backgroundColor: rampColor(i) }]} />
          ))}
        </View>
        <Text style={type.small}>{SPECTROGRAM_RANGE[1]} dB</Text>
      </View>
    </View>
  );
}

const WAVE_POINTS = 1024;

/** Waveform that starts at a rising zero crossing, so tones stand still. */
export function WaveformPlot({ analysisRef, active, height = 120 }) {
  const scale = useRef(1);
  const path = usePath();
  const draw = useCallback(
    (canvas, width, h) => {
      canvas.drawLine(0, h / 2, width, h / 2, paints.grid);
      const wave = analysisRef.current?.state.waveform;
      if (!wave) return;
      let start = 0;
      const last = wave.length - WAVE_POINTS;
      for (let i = 1; i < last; i++) {
        if (wave[i - 1] < 0 && wave[i] >= 0) {
          start = i;
          break;
        }
      }
      let peak = 0.0005; // keep silence flat
      for (let i = 0; i < WAVE_POINTS; i++) peak = Math.max(peak, Math.abs(wave[start + i]));
      const target = 0.9 / peak;
      // Zoom out at once, zoom in slowly
      scale.current = target < scale.current ? target : scale.current + (target - scale.current) * 0.04;
      const y = (i) => h / 2 - wave[start + 2 * i] * scale.current * (h / 2 - 2);
      const count = WAVE_POINTS / 2;
      drawLine(canvas, path, count, (i) => (i / (count - 1)) * width, y, paints.trace);
    },
    [analysisRef, path]
  );
  return <Plot height={height} draw={draw} active={active} label="Waveform" />;
}

/** Text for the spectrum cursor. */
export function readCursor(state, position, offsetDb) {
  const band = Math.min(BAND_COUNT - 1, Math.floor(position * BAND_COUNT));
  return `${formatHz(bandToHz(position))} · ${(state.bands[band] + offsetDb).toFixed(0)} dB`;
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  fill: { flex: 1 },
  rounded: { borderRadius: 8, overflow: "hidden" },
  axis: { height: 20, marginTop: 4 },
  tick: { position: "absolute", width: 60, marginLeft: -30, textAlign: "center" },
  withScale: { flexDirection: "row", gap: 8 },
  scale: { width: 24 },
  scaleTick: { position: "absolute", right: 0, marginTop: -9 },
  dial: {
    backgroundColor: colors.dial,
    borderWidth: 1,
    borderColor: colors.dialEdge,
    borderRadius: 8,
    overflow: "hidden",
  },
  dialNumber: {
    position: "absolute", width: 40, textAlign: "center",
    fontSize: 14, lineHeight: 18, fontWeight: "600", color: colors.dialInk,
  },
  dialDanger: { color: "#A32814" },
  dialUnit: {
    position: "absolute", left: 14, bottom: 12,
    fontSize: 15, fontWeight: "600", color: colors.dialInk,
  },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendValue: { color: colors.text, fontWeight: "600" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  ramp: { flexDirection: "row", alignItems: "center", gap: 8 },
  rampColors: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden", flexDirection: "row" },
});
