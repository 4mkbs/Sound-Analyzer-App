import Ionicons from "@expo/vector-icons/Ionicons";
import { BlurView } from "expo-blur";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Backdrop from "./component/Backdrop";
import { BottomInset, Button, tapFeedback } from "./component/ui";
import { SoundProvider, useSound } from "./hooks/useSound";
import { StudioProvider } from "./hooks/useStudio";
import { formatTime } from "./lib/levels";
import { colors, type } from "./lib/theme";
import HistoryScreen from "./screens/HistoryScreen";
import MeterScreen from "./screens/MeterScreen";
import SpectrumScreen from "./screens/SpectrumScreen";
import StudioScreen, { StudioBar } from "./screens/StudioScreen";
import ToneScreen from "./screens/ToneScreen";

const TABS = [
  { name: "Meter", icon: "speedometer", Screen: MeterScreen },
  { name: "Spectrum", icon: "bar-chart", Screen: SpectrumScreen },
  { name: "Tone", icon: "musical-notes", Screen: ToneScreen },
  { name: "Studio", icon: "options", Screen: StudioScreen },
  { name: "History", icon: "time", Screen: HistoryScreen },
];

function ControlBar({ inStudio }) {
  const { status, error, reading, start, stop, offsetDb, recording } = useSound();
  const editing = inStudio && recording;
  const live = status === "running" && reading?.level;
  return (
    <View style={styles.controls}>
      {error ? (
        <Text style={styles.error} role="alert">{error}</Text>
      ) : null}
      {editing ? <StudioBar /> : null}
      {inStudio && status === "idle" ? null : (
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
      )}
    </View>
  );
}

function Main() {
  const [tab, setTab] = useState(0);
  const [barHeight, setBarHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const { Screen } = TABS[tab];
  return (
    <SafeAreaView style={styles.app} edges={["top", "left", "right"]}>
      <Backdrop />
      <StatusBar style="light" />
      <BottomInset.Provider value={barHeight}>
        <Screen />
      </BottomInset.Provider>
      <BlurView
        intensity={70}
        tint="dark"
        style={[styles.bottom, { paddingBottom: insets.bottom }]}
        onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
      >
        <ControlBar inStudio={Screen === StudioScreen} />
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
      </BlurView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SoundProvider>
        <StudioProvider>
          <Main />
        </StudioProvider>
      </SoundProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.page },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    // Android shows no blur here, so its bar lets less of the page through
    backgroundColor:
      Platform.OS === "android" ? "rgba(9, 14, 27, 0.94)" : "rgba(9, 14, 27, 0.55)",
    borderTopWidth: 1,
    borderTopColor: colors.edgeTop,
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
  error: { ...type.soft, color: "#FF8A84" },
  tabs: { flexDirection: "row", width: "100%", maxWidth: 560, alignSelf: "center" },
  tab: { flex: 1, minHeight: 54, alignItems: "center", justifyContent: "center", gap: 2 },
  tabText: { fontSize: 11, fontWeight: "600" },
});
