import { useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, type } from "../lib/theme";
import { tapFeedback } from "./ui";

const THUMB = 26;
const DRAG_START = 4; // pixels, so that scrolling past a slider does not move it

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Props that make a View a slider for touch, mouse, keyboard and screen
 * readers. `length` is a ref with the pixels between `min` and `max`.
 */
export function useSlide({ value, min, max, step = 1, onChange, label, text, vertical, length, onTap }) {
  const latest = useRef();
  latest.current = { value, onChange };
  const drag = useRef({});
  const move = (next) => {
    const rounded = +clamp(Math.round(next / step) * step, min, max).toFixed(4);
    if (rounded !== latest.current.value) latest.current.onChange(rounded);
  };
  const keys = {
    ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10,
    Home: -Infinity, End: Infinity,
  };
  const place = ({ nativeEvent }) => (vertical ? nativeEvent.pageY : nativeEvent.pageX);
  return {
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": min,
    "aria-valuemax": max,
    "aria-valuenow": value,
    "aria-valuetext": text,
    "aria-orientation": Platform.OS === "web" ? (vertical ? "vertical" : "horizontal") : undefined,
    accessibilityActions: [{ name: "increment" }, { name: "decrement" }],
    onAccessibilityAction: ({ nativeEvent }) =>
      move(value + (nativeEvent.actionName === "increment" ? step : -step)),
    onKeyDown: (event) => {
      const steps = keys[event.nativeEvent.key];
      if (!steps) return;
      event.preventDefault();
      move(Number.isFinite(steps) ? value + steps * step : steps < 0 ? min : max);
    },
    onStartShouldSetResponder: () => true,
    onResponderGrant: (event) => {
      drag.current = { from: place(event), value, tap: event.nativeEvent.locationX, moving: false };
    },
    onResponderMove: (event) => {
      const d = drag.current;
      const distance = (place(event) - d.from) * (vertical ? -1 : 1);
      if (Math.abs(distance) >= DRAG_START) d.moving = true;
      if (d.moving) move(d.value + (distance / length.current) * (max - min));
    },
    onResponderRelease: () => {
      if (!drag.current.moving) onTap?.(drag.current.tap, move);
    },
    // The page may scroll until the thumb has started to move
    onResponderTerminationRequest: () => !drag.current.moving,
    style: [styles.slide, Platform.OS === "web" && { touchAction: vertical ? "none" : "pan-y" }],
  };
}

/** Horizontal slider with its name and value above it. Colour starts at `origin`. */
export function Slider({ label, text, value, min, max, step, onChange, disabled, origin = 0 }) {
  const length = useRef(1);
  const slide = useSlide({
    value, min, max, step, onChange, label, text, length,
    onTap: (x, move) => move(min + ((x - THUMB / 2) / length.current) * (max - min)),
  });
  const share = (value - min) / (max - min);
  const start = clamp((origin - min) / (max - min), 0, 1);
  const at = (s) => `${s * 100}%`;
  return (
    <View style={disabled && styles.disabled} pointerEvents={disabled ? "none" : "auto"}>
      <View style={styles.sliderText}>
        <Text style={type.soft}>{label}</Text>
        <Text style={[type.soft, type.number, styles.value]}>{text}</Text>
      </View>
      <View {...slide} style={[slide.style, styles.slider]}>
        <View
          pointerEvents="none"
          style={styles.rail}
          onLayout={(event) => (length.current = event.nativeEvent.layout.width)}
        >
          <View style={styles.line} />
          <View style={[styles.line, styles.lineOn, start > 0 && { left: at(Math.min(start, share)) }, { right: at(1 - Math.max(start, share)) }]} />
          <View style={[styles.thumb, { left: at(share) }]} />
        </View>
      </View>
    </View>
  );
}

/** A row of choices, one of which is on. */
export function Segments({ label, options, value, onChange }) {
  return (
    <View style={styles.segments} role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const on = option === value;
        return (
          <Pressable
            key={option}
            role="radio"
            aria-checked={on}
            aria-label={option}
            style={[styles.segment, on && styles.segmentOn]}
            onPress={() => {
              tapFeedback();
              onChange(option);
            }}
          >
            <Text style={[type.soft, on && styles.segmentText]} numberOfLines={1}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange }) {
  return (
    <Pressable
      role="switch"
      aria-checked={value}
      aria-label={label}
      style={styles.toggle}
      onPress={() => {
        tapFeedback();
        onChange(!value);
      }}
    >
      <Text style={type.soft}>{label}</Text>
      <View style={[styles.switch, value && styles.switchOn]}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slide: { ...Platform.select({ web: { userSelect: "none", cursor: "pointer" } }) },
  sliderText: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  value: { color: colors.text, fontWeight: "600" },
  slider: { height: 44, justifyContent: "center", borderRadius: 12 },
  rail: { height: THUMB, marginHorizontal: THUMB / 2, justifyContent: "center" },
  line: {
    position: "absolute", left: -THUMB / 2, right: -THUMB / 2, height: 6, borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.22)",
  },
  lineOn: { backgroundColor: colors.accent },
  thumb: {
    position: "absolute", width: THUMB, height: THUMB, marginLeft: -THUMB / 2,
    borderRadius: THUMB / 2, backgroundColor: "#FFFFFF",
    boxShadow: "0 2px 6px rgba(0, 0, 0, 0.35)",
  },
  segments: { flexDirection: "row", backgroundColor: colors.raised, borderRadius: 14, padding: 3 },
  segment: {
    flex: 1, minHeight: 40, borderRadius: 11, paddingHorizontal: 4,
    alignItems: "center", justifyContent: "center",
  },
  segmentOn: { backgroundColor: colors.button },
  segmentText: { color: colors.text, fontWeight: "600" },
  toggle: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  switch: { width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: "rgba(255, 255, 255, 0.22)" },
  switchOn: { backgroundColor: colors.high },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#FFFFFF" },
  knobOn: { marginLeft: 20 },
  disabled: { opacity: 0.45 },
});
