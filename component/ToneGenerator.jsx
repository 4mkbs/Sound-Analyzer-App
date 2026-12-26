import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatHz } from "../lib/levels";
import { type } from "../lib/theme";
import { startTone } from "../lib/toneGenerator";
import { Segments, Slider } from "./controls";
import { Button, Card, StatusLabel } from "./ui";

const HZ_MIN = 20;
const HZ_MAX = 20000;
const STEPS = 1000; // slider positions, spread evenly over octaves
const toHz = (step) => HZ_MIN * (HZ_MAX / HZ_MIN) ** (step / STEPS);
const toStep = (hz) => (STEPS * Math.log(hz / HZ_MIN)) / Math.log(HZ_MAX / HZ_MIN);
const SWEEP_SECONDS = 15;

export default function ToneGenerator() {
  const [tone, setTone] = useState({ shape: "Sine", hz: 440, volume: 25, side: "Both" });
  const [mode, setMode] = useState("off"); // off | tone | sweep
  const [failed, setFailed] = useState(false);
  const player = useRef(null);
  const on = mode !== "off";
  const isNoise = tone.shape === "White" || tone.shape === "Pink";

  // A new shape needs a new source, so this runs again when it changes
  useEffect(() => {
    if (!on) return;
    try {
      player.current = startTone(tone);
      setFailed(false);
    } catch (e) {
      console.error("Could not play the tone", e);
      setFailed(true);
      setMode("off");
    }
    return () => {
      player.current?.stop();
      player.current = null;
    };
  }, [on, tone.shape]);
  useEffect(() => player.current?.update(tone), [tone]);

  useEffect(() => {
    if (mode !== "sweep") return;
    const start = Date.now();
    const timer = setInterval(() => {
      const share = (Date.now() - start) / (SWEEP_SECONDS * 1000);
      if (share >= 1) setMode("off");
      else setTone((now) => ({ ...now, hz: toHz(share * STEPS) }));
    }, 40);
    return () => clearInterval(timer);
  }, [mode]);

  const change = (part) => setTone((now) => ({ ...now, ...part }));
  return (
    <Card
      title="Tone generator"
      value={isNoise ? `${tone.shape} noise` : formatHz(tone.hz)}
      note="Test speakers and headphones, or play a tone and measure it with the cards on this page. Start quietly: loud tones can harm hearing, also those you hardly hear."
    >
      <Segments label="Wave shape" options={["Sine", "Square", "Triangle"]} value={tone.shape} onChange={(shape) => change({ shape })} />
      <View style={styles.row}>
        <Text style={type.soft}>Noise</Text>
        <View style={styles.fill}>
          <Segments label="Noise" options={["White", "Pink"]} value={tone.shape} onChange={(shape) => {
            if (mode === "sweep") setMode("tone");
            change({ shape });
          }} />
        </View>
      </View>
      <Slider
        label="Frequency" text={isNoise ? "All" : formatHz(tone.hz)} value={Math.round(toStep(tone.hz))}
        min={0} max={STEPS} disabled={isNoise || mode === "sweep"} onChange={(step) => change({ hz: toHz(step) })}
      />
      <Slider label="Volume" text={`${tone.volume}%`} value={tone.volume} min={0} max={100} onChange={(volume) => change({ volume })} />
      <Segments label="Speaker" options={["Left", "Both", "Right"]} value={tone.side} onChange={(side) => change({ side })} />
      <View style={styles.actions}>
        {on ? (
          <Button icon="stop" label="Stop tone" onPress={() => setMode("off")} />
        ) : (
          <>
            <Button icon="volume-high" label="Play tone" tone="button" onPress={() => setMode("tone")} />
            <Button icon="trending-up" label="Sweep" disabled={isNoise} onPress={() => setMode("sweep")} />
          </>
        )}
      </View>
      {failed ? <StatusLabel status="serious">The tone could not be played.</StatusLabel> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  fill: { flex: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
