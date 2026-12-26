import { Skia, TileMode } from "@shopify/react-native-skia";
import { useCallback } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { colors } from "../lib/theme";
import Plot from "./Plot";

// Lights behind the glass: [red, green, blue], opacity. Positions and radius
// are shares of the window.
const LIGHTS = [
  { x: 0.08, y: 0.06, r: 0.75, rgb: [46, 116, 246], opacity: 0.9 },
  { x: 1, y: 0.4, r: 0.65, rgb: [18, 164, 158], opacity: 0.85 },
  { x: 0.1, y: 0.95, r: 0.7, rgb: [150, 70, 190], opacity: 0.85 },
];

function draw(canvas, width, height) {
  canvas.drawColor(Skia.Color(colors.page));
  const size = Math.max(Math.min(width, height), 0.6 * Math.max(width, height));
  for (const { x, y, r, rgb, opacity } of LIGHTS) {
    // Fade to the same colour: fading to "transparent" would add grey
    const color = (alpha) => Skia.Color(`rgba(${rgb.join(", ")}, ${alpha})`);
    const paint = Skia.Paint();
    const shader = Skia.Shader.MakeRadialGradient(
      { x: x * width, y: y * height },
      r * size,
      // A firm core and a soft edge, so the blur of the cards is visible
      [color(opacity), color(opacity * 0.8), color(0)],
      [0, 0.35, 1],
      TileMode.Clamp
    );
    paint.setShader(shader);
    canvas.drawRect(Skia.XYWHRect(0, 0, width, height), paint);
    shader.dispose();
    paint.dispose();
  }
}

/** Still picture behind every screen. */
export default function Backdrop() {
  const { height } = useWindowDimensions();
  const paint = useCallback(draw, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Plot height={height} draw={paint} />
    </View>
  );
}
