import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Skia, TileMode } from "@shopify/react-native-skia";
import { colors } from "../lib/theme";
import Plot from "./Plot";

const TILE_RATIO = 2; // the cloud pictures repeat sideways
const LAYERS = [
  { source: require("../assets/clouds-far.webp"), seconds: 420, opacity: 0.85 },
  { source: require("../assets/clouds-near.webp"), seconds: 240, opacity: 1 },
];

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => subscription?.remove();
  }, []);
  return reduced;
}

/** One row of clouds that drifts by exactly one tile, then repeats. */
function Clouds({ source, seconds, opacity, still }) {
  const { width, height } = useWindowDimensions();
  const tile = Math.round(height * TILE_RATIO);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (still || Platform.OS === "web") return;
    const drift = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: seconds * 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    drift.start();
    return () => drift.stop();
  }, [still, seconds, progress]);

  // Browsers run a CSS animation without using JavaScript on every frame
  const motion = Platform.select({
    web: still
      ? null
      : {
          animationKeyframes: {
            from: { transform: "translateX(0)" },
            to: { transform: `translateX(-${tile}px)` },
          },
          animationDuration: `${seconds}s`,
          animationIterationCount: "infinite",
          animationTimingFunction: "linear",
        },
    default: {
      transform: [
        { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -tile] }) },
      ],
    },
  });

  return (
    <Animated.View style={[styles.row, { opacity }, motion]}>
      {Array.from({ length: Math.ceil(width / tile) + 1 }, (_, i) => (
        <Image key={i} source={source} style={{ width: tile, height }} />
      ))}
    </Animated.View>
  );
}

function drawAir(canvas, width, height) {
  const area = Skia.XYWHRect(0, 0, width, height);
  const paint = Skia.Paint();
  const fill = (shader) => {
    paint.setShader(shader);
    canvas.drawRect(area, paint);
    shader.dispose();
  };
  fill(
    Skia.Shader.MakeLinearGradient(
      { x: 0, y: 0 },
      { x: 0, y: height },
      [colors.skyTop, colors.page, colors.skyBottom].map((c) => Skia.Color(c)),
      [0, 0.5, 1],
      TileMode.Clamp
    )
  );
  // Sunlight from the upper right, where the clouds are bright too
  fill(
    Skia.Shader.MakeRadialGradient(
      { x: width * 0.95, y: 0 },
      Math.max(width, height) * 0.6,
      ["rgba(255, 255, 255, 0.7)", "rgba(255, 255, 255, 0)"].map((c) => Skia.Color(c)),
      [0, 1],
      TileMode.Clamp
    )
  );
  paint.dispose();
}

/** Daytime sky behind every screen. Clouds stand still with reduced motion. */
export default function Sky() {
  const { height } = useWindowDimensions();
  const still = useReducedMotion();
  return (
    <View style={styles.sky} pointerEvents="none" aria-hidden>
      <Plot height={height} draw={drawAir} />
      {LAYERS.map((layer) => (
        <Clouds key={layer.seconds} {...layer} still={still} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  row: { position: "absolute", top: 0, left: 0, flexDirection: "row" },
});
