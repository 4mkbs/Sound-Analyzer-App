import { useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { HistoryPlot, LevelDial } from "../component/plots";
import { Button, Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import {
  describeLevel,
  formatDuration,
  formatHz,
  formatTime,
  rateUses,
  safeHours,
} from "../lib/levels";
import { colors, type } from "../lib/theme";

const VERDICTS = { good: "Quiet enough", borderline: "Borderline", loud: "Too loud" };
const VERDICT_SECONDS = 10;

function SaveCard() {
  const { saveSession } = useSound();
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) {
    return (
      <Card>
        <StatusLabel status="good">Saved to History</StatusLabel>
      </Card>
    );
  }
  return (
    <Card title="Save this measurement">
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Place, for example Bedroom"
        placeholderTextColor={colors.textSoft}
        aria-label="Place"
        maxLength={60}
        style={styles.input}
      />
      <Button
        icon="bookmark"
        label="Save"
        tone="button"
        onPress={() => setSaved(saveSession(name.trim() || "Unnamed place"))}
      />
    </Card>
  );
}

function Calibration() {
  const { offsetDb, calibrated, setOffset, resetCalibration } = useSound();
  return (
    <Card
      title="Calibration"
      value={calibrated ? "Adjusted" : "Not calibrated"}
      note="Phone and laptop microphones differ by many dB. Hold a sound level meter next to this device and adjust until both show the same level."
    >
      <View style={styles.row}>
        <Button compact icon="remove" accessibilityLabel="Lower by 1 dB" onPress={() => setOffset(offsetDb - 1)} />
        <Text style={[type.body, type.number, styles.offset]}>{offsetDb} dB</Text>
        <Button compact icon="add" accessibilityLabel="Raise by 1 dB" onPress={() => setOffset(offsetDb + 1)} />
        {calibrated ? <Button compact label="Reset" onPress={resetCalibration} /> : null}
      </View>
    </Card>
  );
}

export default function MeterScreen() {
  const { reading, running, offsetDb, calibrated } = useSound();
  const level = reading?.level;
  const levelRef = useRef(null);
  levelRef.current = level ?? null;
  const shown = (db) => (db == null ? null : (db + offsetDb).toFixed(1));
  const zone = level ? describeLevel(level.fast + offsetDb) : null;
  const average = level ? level.average + offsetDb : null;
  const hours = level ? safeHours(average) : null;

  return (
    <Screen
      title="Sound Level"
      left={
        <>
          <Card>
            <LevelDial
              levelRef={levelRef}
              active={running}
              offsetDb={offsetDb}
              label={`Sound level meter, ${zone?.label ?? "not measuring"}`}
            />
            {level ? (
              <View style={styles.reading}>
                <View style={styles.value}>
                  <Text style={styles.hero}>{(level.fast + offsetDb).toFixed(0)}</Text>
                  <Text style={type.soft}>dBA{calibrated ? "" : ", estimated"}</Text>
                </View>
                <StatusLabel status={zone.status}>{zone.label}</StatusLabel>
              </View>
            ) : (
              <Text style={type.soft}>Tap Start to measure the sound around you.</Text>
            )}
            <Stats
              columns={4}
              items={[
                { label: "Minimum", value: shown(level?.min) },
                { label: "Average", value: shown(level?.average) },
                { label: "Maximum", value: shown(level?.max) },
                { label: "Background", value: shown(reading?.background) },
              ]}
            />
          </Card>
          {!running && level ? <SaveCard key={level.time} /> : null}
          <Card title="Last minute" value="dBA">
            <HistoryPlot history={reading?.history ?? []} offsetDb={offsetDb} />
          </Card>
        </>
      }
      right={
        <>
          <Card
            title="Good for"
            note={
              level && level.time < VERDICT_SECONDS
                ? undefined
                : "Based on the average. An estimate, not a certified measurement."
            }
          >
            {level && level.time >= VERDICT_SECONDS ? (
              rateUses(average).map((use) => (
                <View key={use.name} style={styles.use}>
                  <View style={styles.grow}>
                    <Text style={type.body}>{use.name}</Text>
                    <Text style={type.small}>Up to {use.limit} dBA, {use.source}</Text>
                  </View>
                  <StatusLabel status={use.verdict}>{VERDICTS[use.verdict]}</StatusLabel>
                </View>
              ))
            ) : (
              <Text style={type.soft}>
                Measure for {VERDICT_SECONDS} seconds to see what this place suits.
              </Text>
            )}
            {hours !== null ? (
              <StatusLabel status={average >= 85 ? "critical" : "warning"}>
                Daily limit at this level: {formatDuration(hours)} (NIOSH)
              </StatusLabel>
            ) : null}
          </Card>
          <Card title="Loud moments" value={level ? String(reading.events.length) : null}>
            {reading?.events.length ? (
              reading.events.slice(0, 5).map((event) => (
                <View key={event.time} style={styles.use}>
                  <Text style={[type.soft, type.number]}>{formatTime(event.time)}</Text>
                  <Text style={[type.body, type.number]}>{shown(event.db)} dBA</Text>
                  <Text style={[type.soft, type.number, styles.eventHz]}>
                    {event.hz ? formatHz(event.hz) : "Mixed"}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={type.soft}>Claps, knocks and other sudden sounds appear here.</Text>
            )}
          </Card>
          <Calibration />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  reading: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    flexWrap: "wrap", columnGap: 12,
  },
  value: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  hero: { fontSize: 64, lineHeight: 70, fontWeight: "700", color: colors.text, ...type.number },
  use: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  grow: { flex: 1 },
  eventHz: { minWidth: 80, textAlign: "right" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  offset: { minWidth: 64, textAlign: "center" },
  input: {
    ...type.body,
    backgroundColor: colors.raised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.edge,
    paddingHorizontal: 14,
    minHeight: 48,
  },
});
