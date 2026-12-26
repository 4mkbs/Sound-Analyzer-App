import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  ScrollView,
} from "react-native";

import {
  createBinWeights,
  createLevelMeter,
  createLogBands,
  createPcmAnalyser,
  readBands,
  weightedEnergy,
} from "../lib/dsp";
import { startNativeMicrophone } from "../lib/nativeMicrophone";

const IS_WEB = Platform.OS === "web";

const BAR_COUNT = 32;
const MAX_BAR_H = 80;
const MIN_BAR_H = 2;
// Band levels mapped to an empty and a full bar
const BAR_MIN_DBFS = -100;
const BAR_MAX_DBFS = -20;
const MAX_HISTORY = 60;
// Fixed range of the history chart, in displayed dB
const CHART_MIN_DB = 20;
const CHART_MAX_DB = 120;
const CHART_HEIGHT = 156;
const UI_INTERVAL = 0.05; // seconds between screen updates
const DEFAULT_OFFSET_DB = 94; // maps 0 dBFS to 94 dB until the user calibrates

const F_MIN = 25;
const F_MAX = 16000;
const LEVEL_FFT_SIZE = 2048; // short window, so the Fast level reacts quickly
const SPECTRUM_FFT_SIZE = 16384; // long window, so the 25 Hz bands contain bins

const EMPTY_READING = {
  fast: null,
  average: null,
  fastHistory: [],
  averageHistory: [],
  bands: [], // { hz, db }
};

function barHeight(db) {
  const position = (db - BAR_MIN_DBFS) / (BAR_MAX_DBFS - BAR_MIN_DBFS);
  return MIN_BAR_H + Math.min(1, Math.max(0, position)) * (MAX_BAR_H - MIN_BAR_H);
}

export default function Analyzer({ onBack }) {
  const [running, setRunning] = useState(false);
  const [reading, setReading] = useState(EMPTY_READING); // levels in dBFS
  const [offsetDb, setOffsetDb] = useState(DEFAULT_OFFSET_DB);
  const [hoverIdx, setHoverIdx] = useState(null);

  const audioCtxRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const stopNativeRef = useRef(null); // stops the phone microphone

  // Changes on every stop, so a start that is still waiting can tell it is stale
  const sessionRef = useRef(0);

  const stop = useCallback(async () => {
    sessionRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    const audioCtx = audioCtxRef.current;
    audioCtxRef.current = null;
    const stopNative = stopNativeRef.current;
    stopNativeRef.current = null;

    setRunning(false);
    try {
      await audioCtx?.close();
      await stopNative?.();
    } catch (e) {
      console.error("Error stopping audio:", e);
    }
  }, []);

  // Every measurement feeds the meter; the screen updates less often
  const createReporter = () => {
    const meter = createLevelMeter();
    let sinceShown = 0;

    return (energy, dt, getBands) => {
      const { fast, average } = meter.add(energy, dt);

      sinceShown += dt;
      if (sinceShown < UI_INTERVAL) return;
      sinceShown = 0;
      const bands = getBands();
      setReading((prev) => ({
        fast,
        average,
        bands,
        fastHistory: [...prev.fastHistory, fast].slice(-MAX_HISTORY),
        averageHistory: [...prev.averageHistory, average].slice(-MAX_HISTORY),
      }));
    };
  };

  const startMobile = async (session) => {
    const report = createReporter();
    let analyse;
    let rate;

    const stopNative = await startNativeMicrophone(
      (samples, sampleRate) => {
        if (sampleRate !== rate) {
          rate = sampleRate;
          analyse = createPcmAnalyser({
            sampleRate,
            bandCount: BAR_COUNT,
            fMin: F_MIN,
            fMax: F_MAX,
            onLevel: report,
          });
        }
        analyse(samples);
      },
      (error) => {
        console.error("Microphone error", error);
        Alert.alert("Error", "The microphone stopped unexpectedly.");
        stop();
      }
    );
    // Stopped or closed while the permission dialog was open
    if (sessionRef.current !== session) return stopNative();
    stopNativeRef.current = stopNative;
  };

  const startWeb = async (session) => {
    // Browser voice processing changes the level, so turn it off
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    // Stopped or closed while the permission dialog was open
    if (sessionRef.current !== session) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);

    const createAnalyser = (fftSize) => {
      const node = ctx.createAnalyser();
      node.fftSize = fftSize;
      node.smoothingTimeConstant = 0; // the meter does the time weighting
      source.connect(node);
      return {
        node,
        bins: new Float32Array(node.frequencyBinCount),
        weights: createBinWeights(node.frequencyBinCount, ctx.sampleRate),
      };
    };
    const level = createAnalyser(LEVEL_FFT_SIZE);
    const spectrum = createAnalyser(SPECTRUM_FFT_SIZE);
    const logBands = createLogBands(
      BAR_COUNT,
      F_MIN,
      F_MAX,
      spectrum.bins.length,
      ctx.sampleRate
    );

    const getBands = () => {
      spectrum.node.getFloatFrequencyData(spectrum.bins);
      return readBands(spectrum.bins, spectrum.weights, logBands);
    };

    const report = createReporter();
    let last = performance.now();
    const step = (now) => {
      if (audioCtxRef.current !== ctx) return;
      level.node.getFloatFrequencyData(level.bins);
      const dt = Math.max(0.001, (now - last) / 1000);
      last = now;
      report(weightedEnergy(level.bins, level.weights), dt, getBands);
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  const start = async () => {
    const session = sessionRef.current;
    setReading(EMPTY_READING);
    try {
      await (IS_WEB ? startWeb(session) : startMobile(session));
      if (sessionRef.current === session) setRunning(true);
    } catch (e) {
      console.error("Failed to start analysis", e);
      Alert.alert(
        "Error",
        "Could not start audio analysis. Please ensure microphone permissions are granted."
      );
      stop();
    }
  };

  useEffect(() => () => stop(), [stop]);

  const historyHeight = (db) => {
    const position =
      (db + offsetDb - CHART_MIN_DB) / (CHART_MAX_DB - CHART_MIN_DB);
    return Math.min(1, Math.max(0, position)) * CHART_HEIGHT;
  };
  const formatDb = (db) => (db === null ? "-" : (db + offsetDb).toFixed(1));
  const fastText = formatDb(reading.fast);
  const averageText = formatDb(reading.average);
  const hovered = hoverIdx === null ? null : reading.bands[hoverIdx];

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.container}>
        <Text style={styles.header}>📊 Real-time Analyzer</Text>

        {/* Current Readings Card */}
        <View style={styles.readingsCard}>
          <View style={styles.readingItem}>
            <Text style={styles.readingLabel}>LAF (Fast)</Text>
            <Text style={styles.readingValue}>{fastText}</Text>
            <Text style={styles.readingUnit}>dBA</Text>
          </View>
          <View style={styles.readingDivider} />
          <View style={styles.readingItem}>
            <Text style={styles.readingLabel}>LAeq (Avg)</Text>
            <Text style={styles.readingValue}>{averageText}</Text>
            <Text style={styles.readingUnit}>dBA</Text>
          </View>
        </View>

        {/* Calibration Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Calibration</Text>
          <View style={styles.calibrationRow}>
            <TouchableOpacity
              style={styles.calibrationBtn}
              onPress={() => setOffsetDb((v) => v - 1)}
              accessibilityLabel="Lower readings by 1 dB"
            >
              <Text style={styles.btnText}>−</Text>
            </TouchableOpacity>
            <Text style={styles.readingUnit}>Offset {offsetDb} dB</Text>
            <TouchableOpacity
              style={styles.calibrationBtn}
              onPress={() => setOffsetDb((v) => v + 1)}
              accessibilityLabel="Raise readings by 1 dB"
            >
              <Text style={styles.btnText}>+</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.axisText}>
            Estimate only. Adjust until it matches a reference meter.
          </Text>
        </View>

        {/* Time History Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📈 Time History</Text>
          <View style={styles.chartWithAxes}>
            <View style={styles.axisLeftYWrap}>
              <Text style={styles.axisLabelY}>dBA</Text>
            </View>
            <View style={styles.historyChart}>
              <View style={styles.historyRow}>
                {reading.fastHistory.map((v, i) => (
                  <View
                    key={i}
                    style={[styles.historyBarLAF, { height: historyHeight(v) }]}
                  />
                ))}
              </View>
              <View style={styles.historyRowOverlay}>
                {reading.averageHistory.map((v, i) => (
                  <View
                    key={i}
                    style={[styles.historyBarLAeq, { height: historyHeight(v) }]}
                  />
                ))}
              </View>
            </View>
          </View>
          <View style={styles.axisBottom}>
            <Text style={styles.axisLabelX}>
              Time (scale {CHART_MIN_DB}-{CHART_MAX_DB} dBA)
            </Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: "#ff6b9d" }]} />
            <Text style={styles.legendText}>LAF (Fast) dBA</Text>
            <View style={[styles.legendDot, { backgroundColor: "#66a3ff" }]} />
            <Text style={styles.legendText}>LAeq (Avg) dBA</Text>
          </View>
          <Text style={styles.readout}>LAF (Fast): {fastText} dBA</Text>
          <Text style={styles.readout}>LAeq (Avg): {averageText} dBA</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Frequency Spectrum</Text>
          <View style={styles.chartWithAxes}>
            <View style={styles.axisLeftYWrap}>
              <Text style={styles.axisLabelY}>dBA</Text>
            </View>
            <View style={styles.chartArea}>
              <View style={styles.spectrumRow}>
                {reading.bands.map(({ db }, idx) => (
                  <View
                    key={idx}
                    style={[styles.spectrumBar, { height: barHeight(db) }]}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onTouchStart={() => setHoverIdx(idx)}
                    onTouchEnd={() => setHoverIdx(null)}
                  />
                ))}
              </View>
              <Text style={styles.axisText}>Log scale 25 Hz → 16 kHz</Text>
            </View>
          </View>
          <View style={styles.axisBottom}>
            <Text style={styles.axisLabelX}>Frequency (Hz)</Text>
          </View>
          {hovered && (
            <View style={styles.tooltip} pointerEvents="none">
              <Text style={styles.tooltipText}>
                {hovered.hz < 1000
                  ? `${hovered.hz.toFixed(0)} Hz`
                  : `${(hovered.hz / 1000).toFixed(2)} kHz`}{" "}
                | {formatDb(hovered.db)} dBA
              </Text>
            </View>
          )}
        </View>

        {/* Control Buttons */}
        <View style={styles.controls}>
          {!running ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnStart]}
              onPress={start}
              activeOpacity={0.8}
            >
              <Text style={styles.btnText}>▶️ Start Analysis</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.btn, styles.btnStop]}
              onPress={stop}
              activeOpacity={0.8}
            >
              <Text style={styles.btnText}>⏹️ Stop</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.btn, styles.btnBack]}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Text style={styles.btnText}>⬅️ Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: "#0f0f23",
  },
  scrollContent: {
    flexGrow: 1,
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  container: {
    width: "100%",
    flex: 1,
    alignItems: "center",
  },
  header: {
    fontSize: 28,
    fontWeight: "800",
    color: "#fff",
    textAlign: "center",
    marginBottom: 20,
  },
  readingsCard: {
    flexDirection: "row",
    backgroundColor: "rgba(102, 126, 234, 0.15)",
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    borderWidth: 2,
    borderColor: "rgba(102, 126, 234, 0.4)",
    width: "100%",
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  readingItem: {
    flex: 1,
    alignItems: "center",
  },
  readingDivider: {
    width: 2,
    backgroundColor: "rgba(102, 126, 234, 0.3)",
    marginHorizontal: 15,
  },
  readingLabel: {
    color: "#9fb4ff",
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
  },
  readingValue: {
    color: "#fff",
    fontSize: 36,
    fontWeight: "800",
    marginBottom: 4,
  },
  readingUnit: {
    color: "#9fb4ff",
    fontSize: 14,
    fontWeight: "600",
  },
  card: {
    backgroundColor: "rgba(17, 22, 42, 0.8)",
    borderRadius: 20,
    padding: 16,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(102,126,234,0.3)",
    width: "100%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  cardTitle: {
    color: "#9fb4ff",
    fontWeight: "700",
    marginBottom: 12,
    fontSize: 16,
  },
  calibrationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  calibrationBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#667eea",
  },
  chartWithAxes: {
    flexDirection: "row",
    alignItems: "center",
  },
  axisLeftYWrap: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    height: 180,
  },
  axisLabelY: {
    color: "#a3b1ff",
    fontSize: 11,
    transform: [{ rotate: "-90deg" }],
  },
  axisBottom: {
    alignItems: "center",
    marginTop: 6,
  },
  axisLabelX: {
    color: "#a3b1ff",
    fontSize: 11,
  },
  historyChart: {
    position: "relative",
    height: 160,
    backgroundColor: "#0b0f1f",
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    flex: 1,
  },
  historyRow: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 4,
    gap: 2,
  },
  historyRowOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 4,
    gap: 2,
  },
  historyBarLAF: {
    width: 4,
    backgroundColor: "#ff6b9d",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: 2,
  },
  historyBarLAeq: {
    width: 4,
    backgroundColor: "#66a3ff",
    opacity: 0.7,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: 2,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    color: "#cfd8ff",
    fontSize: 12,
    marginRight: 8,
  },
  readout: {
    color: "#e0e6ff",
    marginTop: 8,
    fontWeight: "700",
    fontSize: 15,
  },
  spectrumRow: {
    height: 160,
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 4,
  },
  chartArea: {
    flex: 1,
  },
  spectrumBar: {
    width: 9,
    backgroundColor: "#00ffbb",
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    shadowColor: "#00ffbb",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 6,
    minHeight: 4,
  },
  axisText: {
    color: "#a3b1ff",
    marginTop: 6,
    fontSize: 11,
    textAlign: "center",
  },
  tooltip: {
    marginTop: 6,
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  tooltipText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  controls: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginTop: 20,
    marginBottom: 10,
    width: "100%",
  },
  btn: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    maxWidth: 180,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  btnStart: {
    backgroundColor: "#27ae60",
    borderColor: "rgba(255,255,255,0.2)",
  },
  btnStop: {
    backgroundColor: "#e74c3c",
    borderColor: "rgba(255,255,255,0.2)",
  },
  btnBack: {
    backgroundColor: "#667eea",
    borderColor: "rgba(255,255,255,0.2)",
  },
  btnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 16,
  },
});
