import Ionicons from "@expo/vector-icons/Ionicons";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Panel from "./component/Panel";
import { Button, tapFeedback } from "./component/ui";
import { SoundProvider, useSound } from "./hooks/useSound";
import { formatTime } from "./lib/levels";
import { colors, type } from "./lib/theme";
import HistoryScreen from "./screens/HistoryScreen";
import MeterScreen from "./screens/MeterScreen";
import RecordScreen from "./screens/RecordScreen";
import SpectrumScreen from "./screens/SpectrumScreen";
import ToneScreen from "./screens/ToneScreen";

const TABS = [
  { name: "Meter", icon: "speedometer", Screen: MeterScreen },
  { name: "Spectrum", icon: "bar-chart", Screen: SpectrumScreen },
  { name: "Tone", icon: "musical-notes", Screen: ToneScreen },
  { name: "Record", icon: "mic", Screen: RecordScreen },
  { name: "History", icon: "time", Screen: HistoryScreen },
];

function ControlBar() {
  const { status, error, reading, start, stop, offsetDb } = useSound();
  const live = status === "running" && reading?.level;
  return (
    <View style={styles.controls}>
      {error ? (
        <Text style={styles.error} role="alert">{error}</Text>
      ) : null}
      <View style={styles.controlRow}>
        {live ? (
          <Text style={[type.body, type.number]}>
            {(reading.level.fast + offsetDb).toFixed(0)} dBA
            <Text style={type.soft}>  {formatTime(reading.level.time)}</Text>
          </Text>
        ) : null}
        <View style={styles.controlButton}>
          {status === "idle" ? (
            <Button icon="mic" label="Start" tone="button" onPress={start} />
          ) : (
            <Button
              icon="stop"
              label={status === "starting" ? "Waiting for microphone" : "Stop"}
              onPress={stop}
            />
          )}
        </View>
      </View>
    </View>
  );
}

function Main() {
  const [tab, setTab] = useState(0);
  const { Screen } = TABS[tab];
  return (
    <SafeAreaView style={styles.app}>
      <Panel />
      <StatusBar style="dark" />
      <Screen />
      <View style={styles.bottom}>
        <ControlBar />
        <View style={styles.tabs} role="tablist">
          {TABS.map(({ name, icon }, i) => {
            const selected = i === tab;
            const color = selected ? colors.accentText : colors.textSoft;
            return (
              <Pressable
                key={name}
                role="tab"
                aria-selected={selected}
                aria-label={name}
                style={styles.tab}
                onPress={() => {
                  tapFeedback();
                  setTab(i);
                }}
              >
                <Ionicons name={selected ? icon : `${icon}-outline`} size={24} color={color} />
                <Text style={[styles.tabText, { color }]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SoundProvider>
        <Main />
      </SoundProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.page },
  bottom: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.edge,
  },
  controls: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  controlRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  controlButton: { flex: 1 },
  error: { ...type.soft, color: colors.record },
  tabs: { flexDirection: "row", width: "100%", maxWidth: 560, alignSelf: "center" },
  tab: { flex: 1, minHeight: 54, alignItems: "center", justifyContent: "center", gap: 2 },
  tabText: { fontSize: 11, fontWeight: "600" },
});
