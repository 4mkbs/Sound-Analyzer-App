import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Segments } from "../component/controls";
import ToneGenerator from "../component/ToneGenerator";
import { Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { toNote } from "../lib/dsp";
import { formatHz } from "../lib/levels";
import { colors, type } from "../lib/theme";
import { playNote } from "../lib/toneGenerator";
import { INSTRUMENTS, nearestString } from "../lib/tuning";

const HARMONIC_FLOOR = -60; // dB below the fundamental
const IN_TUNE_CENTS = 5;

const MODES = ["All notes", ...Object.keys(INSTRUMENTS)];

/** What the tuner compares the pitch with, and how far off it is. */
function findTarget(mode, pitch) {
  if (!pitch) return null;
  if (mode === MODES[0]) return toNote(pitch.hz);
  const { index, cents } = nearestString(mode, pitch.hz);
  const [name, octave] = INSTRUMENTS[mode][index];
  return { name, octave, cents, index };
}

function Strings({ instrument, active }) {
  const stopNote = useRef(null);
  useEffect(() => () => stopNote.current?.(), [instrument]);
  return (
    <View style={styles.strings}>
      {INSTRUMENTS[instrument].map(([name, octave, hz], i) => (
        <Pressable
          key={name + octave}
          role="button"
          aria-label={`Play ${name}${octave}, ${hz} Hz`}
          style={[styles.string, i === active && styles.stringOn]}
          onPress={() => {
            stopNote.current?.();
            stopNote.current = playNote(hz);
          }}
        >
          <Text style={[type.body, styles.stringText]}>{name}<Text style={type.small}>{octave}</Text></Text>
        </Pressable>
      ))}
    </View>
  );
}

function Tuner({ pitch }) {
  const [mode, setMode] = useState(MODES[0]);
  const target = findTarget(mode, pitch);
  const off = Math.abs(target?.cents);
  const inTune = target && off <= IN_TUNE_CENTS;
  const strings = mode !== MODES[0];
  const advice = target?.cents < 0 ? "flat" : "sharp";
  const turn = target?.cents < 0 ? "tighten" : "loosen";
  return (
    <Card title="Tuner" value="A4 = 440 Hz" note={strings ? "Tap a string to hear its note." : null}>
      <Segments label="Instrument" options={MODES} value={mode} onChange={setMode} />
      <View style={styles.note}>
        <Text style={styles.noteName}>
          {target ? target.name : "–"}
          {target ? <Text style={styles.octave}>{target.octave}</Text> : null}
        </Text>
        <Text style={[type.body, type.number]}>{pitch ? formatHz(pitch.hz) : " "}</Text>
      </View>
      <View style={styles.scale}>
        <View style={styles.scaleLine} />
        <View style={styles.scaleCentre} />
        {target ? (
          <View style={[styles.needle, { left: `${50 + Math.max(-50, Math.min(50, target.cents))}%` }]} />
        ) : null}
      </View>
      <View style={styles.between}>
        <Text style={type.small}>50 cents flat</Text>
        <Text style={type.small}>50 cents sharp</Text>
      </View>
      <View style={styles.tuning}>
        {target ? (
          <StatusLabel status={inTune ? "good" : "warning"}>
            {inTune ? "In tune" : `${off} cents ${advice}${strings ? `, ${turn} the string` : ""}`}
          </StatusLabel>
        ) : (
          <Text style={type.soft}>{strings ? "Press Start and play one string." : "Press Start, then sing, whistle or play one note."}</Text>
        )}
      </View>
      {strings ? <Strings instrument={mode} active={target?.index} /> : null}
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
        <>
        <ToneGenerator />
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
        </>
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
  strings: { flexDirection: "row", gap: 8 },
  string: {
    flex: 1, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.raised,
  },
  stringOn: { backgroundColor: colors.button },
  stringText: { fontWeight: "600" },
  harmonic: { flexDirection: "row", alignItems: "center", gap: 10 },
  number: { width: 18, textAlign: "right" },
  hz: { width: 76 },
  track: { flex: 1, height: 12 },
  bar: { height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.accent },
  db: { width: 72, textAlign: "right" },
});
