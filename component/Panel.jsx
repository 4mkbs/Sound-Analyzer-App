import { Skia } from "@shopify/react-native-skia";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { colors } from "../lib/theme";
import Plot from "./Plot";

const SPACING = 14;
const HOLE = 2.1;
const FADE_HEIGHT = 0.55; // share of the window that shows the grille

/** Perforated metal, like the front of a loudspeaker, fading downwards. */
function drawGrille(canvas, width, height) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  canvas.drawColor(Skia.Color(colors.page));
  paint.setColor(Skia.Color(colors.hole));
  const rows = Math.ceil((height * FADE_HEIGHT) / SPACING);
  for (let row = 0; row < rows; row++) {
    paint.setAlphaf(1 - row / rows);
    const shift = row % 2 ? SPACING / 2 : 0;
    for (let x = shift; x < width + SPACING; x += SPACING) {
      canvas.drawCircle(x, 6 + row * SPACING, HOLE, paint);
    }
  }
  paint.dispose();
}

/** Still background behind every screen. */
export default function Panel() {
  const { height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Plot height={height} draw={drawGrille} />
    </View>
  );
}
