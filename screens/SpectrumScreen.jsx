import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import {
  Legend,
  readCursor,
  SpectrogramPlot,
  SpectrumPlot,
  WaveformPlot,
} from "../component/plots";
import { Button, Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { formatHz } from "../lib/levels";
import { colors, type } from "../lib/theme";

function SoundType() {
  const { classifier, toggleClassifier, running } = useSound();
  const { status, results } = classifier;
  return (
    <Card
      title="What is this sound?"
      note="Recognises 521 kinds of sound on this device. No audio is uploaded. It is often right, but not always."
    >
      {status === "on" ? (
        results.length ? (
          results.map(({ name, score }) => (
            <View key={name} style={styles.result}>
              <View style={styles.resultText}>
                <Text style={[type.body, styles.grow]}>{name}</Text>
                <Text style={[type.soft, type.number]}>{Math.round(score * 100)}%</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.bar, { width: `${score * 100}%` }]} />
              </View>
            </View>
          ))
        ) : (
          <Text style={type.soft}>{running ? "Listening…" : "Tap Start to listen."}</Text>
        )
      ) : null}
      {status === "loading" ? <ActivityIndicator color={colors.text} /> : null}
      {status === "error" ? (
        <StatusLabel status="serious">Sound identification did not work.</StatusLabel>
      ) : null}
      {status === "loading" ? null : (
        <Button
          icon={status === "on" ? "close" : "sparkles"}
          label={status === "on" ? "Turn off" : "Identify sounds"}
          onPress={toggleClassifier}
        />
      )}
    </Card>
  );
}

export default function SpectrumScreen() {
  const { reading, running, analysisRef, offsetDb } = useSound();
  const [cursor, setCursor] = useState(null);
  const { dominant, balance, wave, flatness, hum } = reading ?? {};
  const percent = (i) => (balance ? `${Math.round(balance[i] * 100)}%` : "–");

  let headline = null;
  if (reading) {
    if (cursor !== null) headline = readCursor(reading, cursor, offsetDb);
    else headline = dominant ? `Strongest ${formatHz(dominant.hz)}` : "No clear tone";
  }

  return (
    <Screen
      title="Spectrum"
      left={
        <>
          <Card title="Frequencies" value={headline}>
            <SpectrumPlot
              analysisRef={analysisRef}
              active={running}
              offsetDb={offsetDb}
              onCursor={setCursor}
            />
            <Legend
              items={[
                ["Low", colors.low, percent(0)],
                ["Mid", colors.mid, percent(1)],
                ["High", colors.high, percent(2)],
              ]}
            />
            <Text style={type.small}>
              Low is below 250 Hz and high is above 4 kHz. Shares follow human hearing (A-weighted).
            </Text>
            {hum ? (
              <StatusLabel status="warning">
                Possible {hum} Hz electrical hum. Check cables and chargers.
              </StatusLabel>
            ) : null}
          </Card>
          <Card title="Spectrogram" value="Last 10 s">
            <SpectrogramPlot analysisRef={analysisRef} active={running} offsetDb={offsetDb} />
          </Card>
        </>
      }
      right={
        <>
          <Card title="Waveform" value="Auto zoom">
            <WaveformPlot analysisRef={analysisRef} active={running} />
            <Stats
              items={[
                { label: "RMS", value: wave?.rmsDb.toFixed(1), unit: "dBFS" },
                { label: "Peak", value: wave?.peakDb.toFixed(1), unit: "dBFS" },
                { label: "Crest factor", value: wave?.crestDb.toFixed(1), unit: "dB" },
                { label: "Zero crossings", value: wave && Math.round(wave.zeroCrossingRate), unit: "/s" },
                {
                  label: "Character",
                  value: flatness == null ? null : flatness < 0.05 ? "Tonal" : flatness < 0.3 ? "Mixed" : "Noisy",
                },
              ]}
            />
            {wave?.clipping ? (
              <StatusLabel status="serious">Too loud for this microphone</StatusLabel>
            ) : null}
          </Card>
          <SoundType />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  result: { gap: 6 },
  resultText: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.raised },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
});
