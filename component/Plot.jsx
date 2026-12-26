import { Skia, SkiaPictureView } from "@shopify/react-native-skia";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

/**
 * Canvas that calls draw(canvas, width, height) on every frame while `active`,
 * and once more whenever `draw` changes. Drawing skips React and reads the
 * analysis directly, which keeps motion smooth.
 */
export default function Plot({ height, draw, active, label }) {
  const [width, setWidth] = useState(0);
  const [picture, setPicture] = useState(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    if (!width) return;
    let frame;
    const render = () => {
      const recorder = Skia.PictureRecorder();
      drawRef.current(
        recorder.beginRecording(Skia.XYWHRect(0, 0, width, height)),
        width,
        height
      );
      setPicture(recorder.finishRecordingAsPicture());
      recorder.dispose?.();
      if (active) frame = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(frame);
    // While active the loop always uses the newest draw
  }, [width, height, active, active ? null : draw]);

  // Pictures hold memory outside JavaScript. The view may still show the old
  // one until its next frame, so wait a little before letting go.
  useEffect(() => {
    if (!picture) return;
    return () => setTimeout(() => picture.dispose(), 100);
  }, [picture]);

  return (
    <View
      style={{ height }}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      role="img"
      aria-label={label}
    >
      {picture ? (
        <SkiaPictureView picture={picture} style={StyleSheet.absoluteFill} />
      ) : null}
    </View>
  );
}
