import { StyleSheet, Text, View } from "react-native";
import { Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { toNote } from "../lib/dsp";
import { formatHz } from "../lib/levels";
import { colors, type } from "../lib/theme";

const HARMONIC_FLOOR = -60; // dB below the fundamental
const IN_TUNE_CENTS = 5;

function Tuner({ pitch }) {
  const note = pitch ? toNote(pitch.hz) : null;
  const inTune = note && Math.abs(note.cents) <= IN_TUNE_CENTS;
  return (
    <Card title="Pitch" value="A4 = 440 Hz">
      <View style={styles.note}>
        <Text style={styles.noteName}>
          {note ? note.name : "–"}
          {note ? <Text style={styles.octave}>{note.octave}</Text> : null}
        </Text>
        <Text style={[type.body, type.number]}>{pitch ? formatHz(pitch.hz) : " "}</Text>
      </View>
      <View style={styles.scale}>
        <View style={styles.scaleLine} />
        <View style={styles.scaleCentre} />
        {note ? (
          <View style={[styles.needle, { left: `${50 + note.cents}%` }]} />
        ) : null}
      </View>
      <View style={styles.between}>
        <Text style={type.small}>50 cents flat</Text>
        <Text style={type.small}>50 cents sharp</Text>
      </View>
      <View style={styles.tuning}>
        {note ? (
          <StatusLabel status={inTune ? "good" : "warning"}>
            {inTune ? "In tune" : `${Math.abs(note.cents)} cents ${note.cents < 0 ? "flat" : "sharp"}`}
          </StatusLabel>
        ) : (
          <Text style={type.soft}>Sing, whistle or play one note.</Text>
        )}
      </View>
    </Card>
  );
}

export default function ToneScreen() {
  const { reading } = useSound();
  const tone = reading?.tone;
  const overtones = tone?.harmonics.filter((h) => h.n > 1 && h.relativeDb !== null).length;
  return (
    <Screen
      title="Tone"
      left={
        <>
          <Tuner pitch={reading?.pitch} />
          <Card
            title="Distortion and noise"
            note="THD and SNR are only meaningful for a steady test tone from one source. The speaker and this microphone add distortion of their own."
          >
            <Stats
              items={[
                { label: "THD", value: tone?.thdPercent.toFixed(tone.thdPercent < 10 ? 2 : 0), unit: "%" },
                { label: "SNR", value: tone?.snrDb.toFixed(1), unit: "dB" },
                { label: "Clarity", value: reading?.pitch && Math.round(reading.pitch.clarity * 100), unit: "%" },
              ]}
            />
          </Card>
        </>
      }
      right={
        <Card
          title="Harmonics"
          value={tone ? `${overtones} overtone${overtones === 1 ? "" : "s"}` : null}
          note="Level of each multiple of the fundamental (1), compared with it."
        >
          {tone ? (
            tone.harmonics.map(({ n, hz, relativeDb }) => (
              <View key={n} style={styles.harmonic}>
                <Text style={[type.soft, type.number, styles.number]}>{n}</Text>
                <Text style={[type.soft, type.number, styles.hz]}>{formatHz(hz)}</Text>
                <View style={styles.track}>
                  {relativeDb === null ? null : (
                    <View
                      style={[
                        styles.bar,
                        // Overtones can be louder than the fundamental
                        { width: `${Math.min(100, Math.max(1, (1 - relativeDb / HARMONIC_FLOOR) * 80))}%` },
                      ]}
                    />
                  )}
                </View>
                <Text style={[type.soft, type.number, styles.db]}>
                  {relativeDb === null ? "–" : `${relativeDb.toFixed(1)} dB`}
                </Text>
              </View>
            ))
          ) : (
            <Text style={type.soft}>Overtones give an instrument or voice its colour. They appear when there is a clear tone.</Text>
          )}
        </Card>
      }
    />
  );
}

const styles = StyleSheet.create({
  note: { alignItems: "center" },
  noteName: { fontSize: 84, lineHeight: 96, fontWeight: "700", color: colors.text },
  octave: { fontSize: 34, color: colors.textSoft },
  scale: { height: 36, justifyContent: "center" },
  scaleLine: { height: 4, borderRadius: 2, backgroundColor: colors.raised },
  scaleCentre: {
    position: "absolute", left: "50%", marginLeft: -1, width: 2, height: 20,
    alignSelf: "center", backgroundColor: colors.textSoft,
  },
  needle: { position: "absolute", marginLeft: -3, width: 6, height: 34, borderRadius: 3, backgroundColor: colors.accentText },
  between: { flexDirection: "row", justifyContent: "space-between" },
  tuning: { alignItems: "center" },
  harmonic: { flexDirection: "row", alignItems: "center", gap: 10 },
  number: { width: 18, textAlign: "right" },
  hz: { width: 76 },
  track: { flex: 1, height: 12 },
  bar: { height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.accent },
  db: { width: 72, textAlign: "right" },
});
