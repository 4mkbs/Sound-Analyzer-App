import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { describeLevel, formatTime } from "../lib/levels";
import { sessionsToCsv } from "../lib/recording";
import { buildReport } from "../lib/report";
import { savePdf } from "../lib/savePdf";
import { shareFile } from "../lib/shareFile";
import { colors, type } from "../lib/theme";

const SCALE_MIN = 20;
const SCALE_MAX = 110;

const formatDate = (time) =>
  new Date(time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function Session({ session, onReport }) {
  const { removeSession } = useSound();
  const [confirming, setConfirming] = useState(false);
  const { status, label } = describeLevel(session.average);
  const place = (db) =>
    Math.min(100, Math.max(0, ((db - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100));
  const [from, to] = [place(session.min), place(session.max)];
  return (
    <Card title={session.name} value={`${session.average.toFixed(1)} dBA`}>
      <View style={styles.between}>
        <StatusLabel status={status}>{label}</StatusLabel>
        <Text style={type.small}>
          {formatDate(session.savedAt)}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.range, { left: `${from}%`, width: `${Math.max(1, to - from)}%` }]} />
        <View style={[styles.average, { left: `${place(session.average)}%` }]} />
      </View>
      <Stats
        columns={4}
        items={[
          { label: "Minimum", value: session.min.toFixed(1) },
          { label: "Maximum", value: session.max.toFixed(1) },
          { label: "Background", value: session.background?.toFixed(1) },
          { label: "Length", value: formatTime(session.seconds) },
        ]}
      />
      <View style={styles.actions}>
        {confirming ? (
          <>
            <Button compact label="Delete" tone="record" onPress={() => removeSession(session.id)} />
            <Button compact label="Keep" onPress={() => setConfirming(false)} />
          </>
        ) : (
          <>
            <Button compact icon="document-text-outline" label="Report" accessibilityLabel={`PDF report of ${session.name}`} onPress={() => onReport([session])} />
            <Button compact icon="trash-outline" accessibilityLabel={`Delete ${session.name}`} onPress={() => setConfirming(true)} />
          </>
        )}
      </View>
    </Card>
  );
}

export default function HistoryScreen() {
  const { sessions } = useSound();
  const [error, setError] = useState(false);
  const [quietest, next] = [...sessions].sort((a, b) => a.average - b.average);
  let headline = "Saved places";
  // A difference below 1 dB is hard to hear and within the error of a phone
  if (next && next.average - quietest.average >= 1) {
    headline = `${quietest.name} is the quietest`;
  }
  const tryTo = (saving) =>
    saving.then(
      () => setError(false),
      (e) => {
        console.error("Could not export", e);
        setError(true);
      }
    );
  const exportCsv = () =>
    tryTo(shareFile("sound-levels.csv", sessionsToCsv(sessions), "text/csv"));
  const report = (list) => tryTo(savePdf(buildReport(list, formatDate)));
  if (!sessions.length) {
    return (
      <Screen
        title="History"
        left={
          <Card title="Compare places">
            <Text style={type.soft}>
              Measure a room, stop, and save it with a name. Do the same in another room to see which one is quieter.
            </Text>
          </Card>
        }
      />
    );
  }
  const half = Math.ceil(sessions.length / 2);
  const show = (list) => list.map((s) => <Session key={s.id} session={s} onReport={report} />);
  return (
    <Screen
      title="History"
      left={
        <>
          <Card
            title={headline}
            note={`Each bar runs from the minimum to the maximum, on one scale from ${SCALE_MIN} to ${SCALE_MAX} dBA. The white line is the average.`}
          >
            <View style={styles.actions}>
              <Button icon="document-text-outline" label="PDF report" tone="button" onPress={() => report(sessions)} />
              <Button icon="share-outline" label="Export CSV" onPress={exportCsv} />
            </View>
            {error ? <StatusLabel status="serious">The file could not be saved.</StatusLabel> : null}
          </Card>
          {show(sessions.slice(0, half))}
        </>
      }
      right={sessions.length > 1 ? show(sessions.slice(half)) : null}
    />
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.raised },
  range: { position: "absolute", height: 12, borderRadius: 6, backgroundColor: colors.accent },
  average: { position: "absolute", top: -3, width: 3, marginLeft: -1.5, height: 18, borderRadius: 1.5, backgroundColor: colors.text },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
