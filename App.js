import React, { useState } from "react";
import { StatusBar } from "expo-status-bar";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  SafeAreaView,
  Platform,
} from "react-native";
import Recorder from "./component/Audio";
import Analyzer from "./component/Analyzer";

export default function App() {
  const [screen, setScreen] = useState("home"); // 'home' | 'recorder' | 'analyzer'

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {screen === "home" && (
          <>
            <View style={styles.header}>
              <Text style={styles.title}>🎵 Sound Analyzer</Text>
              <Text style={styles.subtitle}>Professional Audio Tools</Text>
            </View>

            <View style={styles.menu}>
              <TouchableOpacity
                style={[styles.menuBtn, styles.menuPrimary]}
                onPress={() => setScreen("recorder")}
                activeOpacity={0.8}
              >
                <View style={styles.menuIconContainer}>
                  <Text style={styles.menuIcon}>🎙️</Text>
                </View>
                <Text style={styles.menuTitle}>Audio Recorder</Text>
                <Text style={styles.menuDescription}>
                  Record, Play & Download Audio
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.menuBtn, styles.menuSecondary]}
                onPress={() => setScreen("analyzer")}
                activeOpacity={0.8}
              >
                <View style={styles.menuIconContainer}>
                  <Text style={styles.menuIcon}>📊</Text>
                </View>
                <Text style={styles.menuTitle}>Real-time Analyzer</Text>
                <Text style={styles.menuDescription}>
                  {Platform.OS === "web"
                    ? "LAF • LAeq • Spectrum Analysis"
                    : "Level Meter (no spectrum)"}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.footer}>v1.0 • Made with ❤️</Text>
          </>
        )}

        {screen === "recorder" && (
          <View style={styles.screenWrap}>
            <Recorder onBack={() => setScreen("home")} />
          </View>
        )}

        {screen === "analyzer" && (
          <View style={styles.screenWrap}>
            <Analyzer onBack={() => setScreen("home")} />
          </View>
        )}

        <StatusBar style="light" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0f0f23",
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0f0f23",
    background:
      "linear-gradient(135deg, #0f0f23 0%, #1a1a3e 50%, #2d1b69 100%)",
    paddingTop: 50,
    minHeight: "100vh",
  },
  header: {
    marginBottom: 40,
    alignItems: "center",
  },
  title: {
    fontSize: 36,
    fontWeight: "800",
    color: "#ffffff",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#9fb4ff",
    textAlign: "center",
  },
  menu: {
    width: "90%",
    maxWidth: 400,
    gap: 20,
  },
  menuBtn: {
    backgroundColor: "rgba(17, 22, 42, 0.8)",
    paddingVertical: 30,
    paddingHorizontal: 24,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
  menuPrimary: {
    borderColor: "rgba(102, 163, 255, 0.5)",
    backgroundColor: "rgba(102, 163, 255, 0.15)",
  },
  menuSecondary: {
    borderColor: "rgba(155, 89, 182, 0.5)",
    backgroundColor: "rgba(155, 89, 182, 0.15)",
  },
  menuIconContainer: {
    marginBottom: 12,
  },
  menuIcon: {
    fontSize: 48,
  },
  menuTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },
  menuDescription: {
    color: "#9fb4ff",
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
  footer: {
    position: "absolute",
    bottom: 20,
    color: "#667eea",
    fontSize: 13,
    fontWeight: "600",
  },
  screenWrap: {
    flex: 1,
    width: "100%",
  },
  backBtn: {
    marginTop: 10,
    alignSelf: "center",
    backgroundColor: "#667eea",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  backBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 16,
  },
});
