import { Skia } from "@shopify/react-native-skia";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatTime } from "../lib/levels";
import { BAND_COUNT } from "../lib/soundAnalysis";
import { EQ_HZ, EQ_LIMIT_DB, eqResponseDb, isBandUsable, MAX_EDIT_SECONDS } from "../lib/studio";
import { colors, type } from "../lib/theme";
import { useSlide } from "./controls";
import Plot from "./Plot";
import { drawLine, fill, HzAxis, Legend, stroke, usePath } from "./plots";

const paints = {
  grid: stroke(colors.line, 1),
  zero: stroke("rgba(255, 255, 255, 0.35)", 1),
  curve: stroke(colors.accentText, 2.5),
  before: stroke(colors.mid, 2),
  after: stroke(colors.low, 2),
  knob: fill("#FFFFFF"),
  outside: fill("rgba(255, 255, 255, 0.28)"),
  original: fill(colors.mid),
  edited: fill(colors.low),
  playhead: stroke("#FFFFFF", 2),
};

const EQ_HEIGHT = 190;
const EQ_MARGIN = 14; // room for the knobs

const eqLabel = (hz) => (hz >= 1000 ? `${hz / 1000}k` : `${Math.floor(hz)}`);
const signed = (db) => `${db > 0 ? "+" : ""}${db}`;

function EqBand({ hz, gain, onChange, disabled, length }) {
  const slide = useSlide({
    value: gain, min: -EQ_LIMIT_DB, max: EQ_LIMIT_DB, onChange, vertical: true, length,
    label: `${eqLabel(hz)} hertz`.replace("k ", " kilo"), text: `${signed(gain)} dB`,
  });
  if (disabled) return <View style={styles.band} />;
  return <View {...slide} style={[slide.style, styles.band]} />;
}

/** Ten bands to drag, with the resulting curve drawn through them. */
export function Equalizer({ gains, sampleRate, onChange }) {
  const path = usePath();
  const length = useRef(EQ_HEIGHT - 2 * EQ_MARGIN);
  const draw = useCallback(
    (canvas, width, height) => {
      const y = (db) => height / 2 - (db / EQ_LIMIT_DB) * (height / 2 - EQ_MARGIN);
      const x = (band) => ((band + 0.5) / EQ_HZ.length) * width;
      EQ_HZ.forEach((_, i) => canvas.drawLine(x(i), y(EQ_LIMIT_DB), x(i), y(-EQ_LIMIT_DB), paints.grid));
      canvas.drawLine(0, y(0), width, y(0), paints.zero);
      const points = Math.ceil(width / 3);
      drawLine(canvas, path, points + 1, (i) => (i / points) * width, (i) => {
        const hz = Math.min(0.49 * sampleRate, EQ_HZ[0] * 2 ** ((i / points) * EQ_HZ.length - 0.5));
        // Neighbouring bands add up, so the curve can pass the limit
        return Math.min(height - 1, Math.max(1, y(eqResponseDb(gains, hz, sampleRate))));
      }, paints.curve);
      EQ_HZ.forEach((hz, i) => isBandUsable(hz, sampleRate) && canvas.drawCircle(x(i), y(gains[i]), 9, paints.knob));
    },
    [gains, sampleRate, path]
  );
  return (
    <View>
      <View style={styles.eqText} aria-hidden>
        {gains.map((gain, i) => (
          <Text key={i} style={[type.small, type.number, styles.eqLabel, styles.eqValue]}>{signed(gain)}</Text>
        ))}
      </View>
      <View>
        <Plot height={EQ_HEIGHT} draw={draw} label="Equalizer curve" />
        <View style={styles.bands}>
          {EQ_HZ.map((hz, i) => (
            <EqBand
              key={hz}
              hz={hz}
              gain={gains[i]}
              length={length}
              disabled={!isBandUsable(hz, sampleRate)}
              onChange={(gain) => onChange(gains.map((g, k) => (k === i ? gain : g)))}
            />
          ))}
        </View>
      </View>
      <View style={styles.eqText} aria-hidden>
        {EQ_HZ.map((hz) => (
          <Text key={hz} style={[type.small, styles.eqLabel]}>{eqLabel(hz)}</Text>
        ))}
      </View>
    </View>
  );
}

const COMPARE_RANGE = 70; // dB

/** Average spectrum before and after the changes. */
export function CompareSpectrum({ before, after }) {
  const path = usePath();
  const draw = useCallback(
    (canvas, width, height) => {
      for (const share of [0.25, 0.5, 0.75]) {
        canvas.drawLine(0, share * height, width, share * height, paints.grid);
      }
      const all = [before, after].filter(Boolean);
      const top = Math.max(-COMPARE_RANGE, ...all.flatMap((m) => [...m.bands])) + 3;
      const line = ({ bands }, paint) =>
        drawLine(canvas, path, BAND_COUNT, (i) => ((i + 0.5) / BAND_COUNT) * width, (i) =>
          Math.min(height - 1, ((top - bands[i]) / COMPARE_RANGE) * height), paint);
      if (before) line(before, paints.before);
      if (after) line(after, paints.after);
    },
    [before, after, path]
  );
  return (
    <View style={styles.stack}>
      <View>
        <Plot height={150} draw={draw} label="Average spectrum before and after" />
        <HzAxis />
      </View>
      <Legend items={[["Before", colors.mid], ["After", colors.low]]} />
    </View>
  );
}

const WAVE_HEIGHT = 120;
const HANDLE = 44; // easy to touch
const MIN_PART = 0.2; // seconds
const BAR = 3;

function TrimHandle({ side, value, min, max, onChange, length, seconds, wide }) {
  // The slider's range is part of the clip, so scale the distance to it
  const own = { get current() { return (length.current * (max - min)) / seconds; } };
  const slide = useSlide({
    value, min, max, step: 0.05, onChange, length: own,
    label: side === "from" ? "Start of selection" : "End of selection", text: `${value.toFixed(2)} s`,
  });
  return (
    <View
      {...slide}
      hitSlop={6}
      style={[slide.style, styles.handle, { left: (value / seconds) * wide - HANDLE / 2 }]}
    >
      <View style={styles.handleBar} pointerEvents="none" />
    </View>
  );
}

/** The whole clip, with handles for the part to keep and a playhead. */
export function ClipWave({ whole, part, partIsEdited, from, to, seconds, onTrim, playing, getPosition }) {
  const length = useRef(1);
  const draw = useCallback(
    (canvas, width, height) => {
      const [start, end] = [(from / seconds) * width, (to / seconds) * width];
      const peak = Math.max(0.05, ...whole, ...(part ?? []));
      const bar = (x, v, paint) => {
        const h = Math.max(1.5, (v / peak) * (height - 8));
        canvas.drawRect(Skia.XYWHRect(x, (height - h) / 2, BAR - 1, h), paint);
      };
      const loudest = (values, a, b) => {
        let max = 0;
        const last = Math.max(Math.floor(a * values.length) + 1, Math.ceil(b * values.length));
        for (let i = Math.floor(a * values.length); i < last && i < values.length; i++) max = Math.max(max, values[i]);
        return max;
      };
      for (let x = 0; x < width; x += BAR) {
        if (x < start || x >= end || !part) {
          bar(x, loudest(whole, x / width, (x + BAR) / width), paints.outside);
        } else {
          const wide = end - start;
          bar(x, loudest(part, (x - start) / wide, Math.min(1, (x + BAR - start) / wide)), partIsEdited ? paints.edited : paints.original);
        }
      }
      if (playing) {
        const x = start + getPosition() * (end - start);
        canvas.drawLine(x, 0, x, height, paints.playhead);
      }
    },
    [whole, part, partIsEdited, from, to, seconds, playing, getPosition]
  );
  const [wide, setWide] = useState(0);
  const measure = (event) => {
    length.current = event.nativeEvent.layout.width;
    setWide(length.current);
  };
  return (
    <View style={styles.stack}>
      <View onLayout={measure}>
        <Plot height={WAVE_HEIGHT} draw={draw} active={playing} label="Waveform of the clip" />
        {wide ? (
          <>
            <TrimHandle
              side="from" value={from} seconds={seconds} length={length} wide={wide}
              min={Math.max(0, to - MAX_EDIT_SECONDS)} max={Math.max(0, to - MIN_PART)}
              onChange={(value) => onTrim({ from: value })}
            />
            <TrimHandle
              side="to" value={to} seconds={seconds} length={length} wide={wide}
              min={Math.min(seconds, from + MIN_PART)} max={Math.min(seconds, from + MAX_EDIT_SECONDS)}
              onChange={(value) => onTrim({ to: value })}
            />
          </>
        ) : null}
      </View>
      <View style={styles.eqText}>
        <Text style={[type.small, type.number]}>{formatTime(from)}</Text>
        <Text style={type.small}>Drag the handles to trim</Text>
        <Text style={[type.small, type.number]}>{formatTime(to)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  eqText: { flexDirection: "row", justifyContent: "space-between" },
  eqLabel: { flex: 1, textAlign: "center", fontSize: 12 },
  eqValue: { color: colors.text },
  bands: { ...StyleSheet.absoluteFillObject, flexDirection: "row" },
  band: { flex: 1, borderRadius: 8 },
  handle: { position: "absolute", top: 0, width: HANDLE, height: WAVE_HEIGHT, alignItems: "center", justifyContent: "center" },
  handleBar: { width: 6, height: WAVE_HEIGHT, borderRadius: 3, backgroundColor: colors.accentText },
});
