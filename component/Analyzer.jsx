import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  ScrollView,
  Dimensions,
} from "react-native";

import { Audio } from "expo-av";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Utility: A-weighting curve in dB
function aWeightingDb(f) {
  if (f <= 0) return -Infinity;
  const f2 = f * f;
  const c12200 = 12200;
  const c20_6 = 20.6;
  const c107_7 = 107.7;
  const c737_9 = 737.9;

  const num = c12200 * c12200 * f2 * f2;
  const den =
    (f2 + c20_6 * c20_6) *
    Math.sqrt((f2 + c107_7 * c107_7) * (f2 + c737_9 * c737_9)) *
    (f2 + c12200 * c12200);
  const Adb = 20 * Math.log10(num / den) + 2.0; // +2 dB normalizes to 0 dB at 1 kHz
  return Adb;
}

// Convert magnitude byte (0..255) to linear amplitude (0..1)
function magByteToLinear(m) {
  return m / 255;
}

// Map FFT bin index to frequency
function binToFreq(i, sampleRate, fftSize) {
  return (i * sampleRate) / fftSize;
}

// Convert dBFS to linear energy (0-1 range)
function dbfsToEnergy(dbfs) {
  return Math.pow(10, dbfs / 10);
}

export default function Analyzer({ onBack }) {
  const [running, setRunning] = useState(false);
  const [laf, setLaf] = useState(0);
  const [laeq, setLaeq] = useState(0);
  const [lafHistory, setLafHistory] = useState([]); // dB values
  const [laeqHistory, setLaeqHistory] = useState([]);
  const [spectrumBars, setSpectrumBars] = useState(
    Array.from({ length: 32 }, () => 4)
  );
  const [bandDbValues, setBandDbValues] = useState(
    Array.from({ length: 32 }, () => -Infinity)
  );
  const [bandCentersHz, setBandCentersHz] = useState(
    Array.from({ length: 32 }, () => 0)
  );
  const [hoverInfo, setHoverInfo] = useState(null); // { idx, hz, db }

  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const recordingRef = useRef(null); // For mobile recording

  // Energy accumulators for LAeq
  const sumEnergyRef = useRef(0);
  const timeAccumRef = useRef(0);
  const lastTsRef = useRef(0);
  const lafEnergyRef = useRef(0); // EMA state on energy

  const BAR_COUNT = 32;
  const MAX_BAR_H = 80;
  const MIN_BAR_H = 2;
  const MAX_HISTORY = 60; // ~60 points
  const TAU_FAST = 0.125; // seconds
  const CALIB_OFFSET_DB = 94; // Adjust to map 0 dBFS to a real-world SPL, e.g., 94 dBA

  const stop = useCallback(async () => {
    // Stop Web Audio API
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      sourceRef.current?.disconnect();
      analyserRef.current?.disconnect();
      if (audioCtxRef.current?.state !== "closed") {
        audioCtxRef.current?.close();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch (e) {
      console.error("Error stopping web audio:", e);
    }

    // Stop Expo AV Recording
    if (recordingRef.current) {
      try {
        await recordingRef.current.stopAndUnloadAsync();
      } catch (e) {
        console.error("Error stopping mobile recording:", e);
      }
    }

    audioCtxRef.current = null;
    analyserRef.current = null;
    sourceRef.current = null;
    streamRef.current = null;
    recordingRef.current = null;

    sumEnergyRef.current = 0;
    timeAccumRef.current = 0;
    lastTsRef.current = 0;
    lafEnergyRef.current = 0;
    setSpectrumBars(Array.from({ length: BAR_COUNT }, () => MIN_BAR_H));
    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    // Reset state
    setLaf(0);
    setLaeq(0);
    setLafHistory([]);
    setLaeqHistory([]);
    sumEnergyRef.current = 0;
    timeAccumRef.current = 0;
    lafEnergyRef.current = 0;
    lastTsRef.current = performance.now() / 1000;

    if (Platform.OS === "web") {
      await startWeb();
    } else {
      await startMobile();
    }
  }, [stop]);

  const startMobile = async () => {
    try {
      await Audio.requestPermissionsAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const recording = new Audio.Recording();
      recordingRef.current = recording;

      recording.setOnRecordingStatusUpdate((status) => {
        if (!status.isRecording) return;

        const now = performance.now() / 1000;
        const dt = Math.max(0.01, Math.min(0.25, now - lastTsRef.current));
        lastTsRef.current = now;

        const dbfs = status.metering || -160;
        const E_total = dbfsToEnergy(dbfs);

        // LAF (Fast time-weighting)
        const alpha = dt / (TAU_FAST + dt);
        const prev = lafEnergyRef.current || 0;
        const ema = prev + alpha * (E_total - prev);
        lafEnergyRef.current = ema;
        const lafDb = 10 * Math.log10(ema + 1e-12) + CALIB_OFFSET_DB;
        setLaf(lafDb);

        // LAeq accumulation
        sumEnergyRef.current += E_total * dt;
        timeAccumRef.current += dt;
        const avgE =
          sumEnergyRef.current / Math.max(1e-6, timeAccumRef.current);
        const laeqDb = 10 * Math.log10(avgE + 1e-12) + CALIB_OFFSET_DB;
        setLaeq(laeqDb);

        // Update histories
        setLafHistory((arr) => [...arr, lafDb].slice(-MAX_HISTORY));
        setLaeqHistory((arr) => [...arr, laeqDb].slice(-MAX_HISTORY));
      });

      await recording.prepareToRecordAsync({
        ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
      });

      await recording.startAsync();
      setRunning(true);
    } catch (e) {
      console.error("Failed to start mobile analysis", e);
      Alert.alert(
        "Error",
        "Could not start audio analysis. Please ensure microphone permissions are granted."
      );
      stop();
    }
  };

  const startWeb = async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        Alert.alert(
          "Not Supported",
          "Web Audio API not supported in this browser."
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      sourceRef.current = src;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.7;
      analyserRef.current = analyser;
      src.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const freqData = new Uint8Array(bufferLength);
      const sampleRate = ctx.sampleRate;

      // Precompute bar boundaries
      const fMin = 25;
      const fMax = Math.min(16000, sampleRate / 2);
      const logMin = Math.log10(fMin);
      const logMax = Math.log10(fMax);
      const barFreqBounds = Array.from({ length: BAR_COUNT + 1 }, (_, i) => {
        const t = i / BAR_COUNT;
        return Math.pow(10, logMin + t * (logMax - logMin));
      });
      const centers = Array.from({ length: BAR_COUNT }, (_, i) =>
        Math.sqrt(barFreqBounds[i] * barFreqBounds[i + 1])
      );
      setBandCentersHz(centers);

      const step = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(freqData);

        const now = performance.now() / 1000;
        const dt = Math.max(0.01, Math.min(0.25, now - lastTsRef.current));
        lastTsRef.current = now;

        let Eaw = 0;
        for (let i = 0; i < bufferLength; i++) {
          const f = binToFreq(i, sampleRate, analyser.fftSize);
          const A = aWeightingDb(f);
          const w = Math.pow(10, A / 10);
          const mag = magByteToLinear(freqData[i]);
          Eaw += mag * mag * w;
        }

        const alpha = dt / (TAU_FAST + dt);
        const prev = lafEnergyRef.current || 0;
        const ema = prev + alpha * (Eaw - prev);
        lafEnergyRef.current = ema;
        const lafDb = 10 * Math.log10(ema + 1e-12) + CALIB_OFFSET_DB;
        setLaf(lafDb);

        sumEnergyRef.current += Eaw * dt;
        timeAccumRef.current += dt;
        const avgE =
          sumEnergyRef.current / Math.max(1e-6, timeAccumRef.current);
        const laeqDb = 10 * Math.log10(avgE + 1e-12) + CALIB_OFFSET_DB;
        setLaeq(laeqDb);

        setLafHistory((arr) => [...arr, lafDb].slice(-MAX_HISTORY));
        setLaeqHistory((arr) => [...arr, laeqDb].slice(-MAX_HISTORY));

        const bars = new Array(BAR_COUNT).fill(MIN_BAR_H);
        const bandDb = new Array(BAR_COUNT).fill(-Infinity);
        for (let b = 0; b < BAR_COUNT; b++) {
          const fLo = barFreqBounds[b];
          const fHi = barFreqBounds[b + 1];
          let sum = 0,
            count = 0,
            energyA = 0;
          for (let i = 0; i < bufferLength; i++) {
            const f = binToFreq(i, sampleRate, analyser.fftSize);
            if (f >= fLo && f < fHi) {
              sum += freqData[i];
              count++;
              const A = aWeightingDb(f);
              const w = Math.pow(10, A / 10);
              const mag = magByteToLinear(freqData[i]);
              energyA += mag * mag * w;
            }
          }
          bars[b] = Math.max(
            MIN_BAR_H,
            Math.round((sum / (count || 1) / 255) * MAX_BAR_H)
          );
          bandDb[b] = 10 * Math.log10(energyA + 1e-12) + CALIB_OFFSET_DB;
        }
        setSpectrumBars(bars);
        setBandDbValues(bandDb);

        rafRef.current = requestAnimationFrame(step);
      };

      setRunning(true);
      rafRef.current = requestAnimationFrame(step);
    } catch (e) {
      console.error("Failed to start web analysis", e);
      Alert.alert(
        "Error",
        "Could not start audio analysis. Please ensure microphone permissions are granted."
      );
      stop();
    }
  };

  useEffect(() => () => stop(), [stop]);

  // Normalize array to 0..1 for charting
  const normalize = (arr) => {
    if (arr.length === 0) return arr;
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const span = Math.max(1e-6, max - min);
    return arr.map((v) => (v - min) / span);
  };

  const lafNorm = normalize(lafHistory);
  const laeqNorm = normalize(laeqHistory);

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
            <Text style={styles.readingValue}>{laf.toFixed(1)}</Text>
            <Text style={styles.readingUnit}>dBA</Text>
          </View>
          <View style={styles.readingDivider} />
          <View style={styles.readingItem}>
            <Text style={styles.readingLabel}>LAeq (Avg)</Text>
            <Text style={styles.readingValue}>{laeq.toFixed(1)}</Text>
            <Text style={styles.readingUnit}>dBA</Text>
          </View>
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
                {lafNorm.map((v, i) => (
                  <View
                    key={i}
                    style={[styles.historyBarLAF, { height: 6 + v * 80 }]}
                  />
                ))}
              </View>
              <View style={styles.historyRowOverlay}>
                {laeqNorm.map((v, i) => (
                  <View
                    key={i}
                    style={[styles.historyBarLAeq, { height: 6 + v * 80 }]}
                  />
                ))}
              </View>
            </View>
          </View>
          <View style={styles.axisBottom}>
            <Text style={styles.axisLabelX}>Time</Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: "#ff6b9d" }]} />
            <Text style={styles.legendText}>LAF (Fast) dBA</Text>
            <View style={[styles.legendDot, { backgroundColor: "#66a3ff" }]} />
            <Text style={styles.legendText}>LAeq dBA</Text>
          </View>
          <Text style={styles.readout}>LAF: {laf.toFixed(1)} dBA</Text>
          <Text style={styles.readout}>LAeq: {laeq.toFixed(1)} dBA</Text>
        </View>

        {Platform.OS === "web" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Frequency Spectrum</Text>
            <View style={styles.chartWithAxes}>
              <View style={styles.axisLeftYWrap}>
                <Text style={styles.axisLabelY}>dBA</Text>
              </View>
              <View style={styles.chartArea}>
                <View style={styles.spectrumRow}>
                  {spectrumBars.map((h, idx) => (
                    <View
                      key={idx}
                      style={[styles.spectrumBar, { height: h }]}
                      onMouseEnter={() =>
                        setHoverInfo({
                          idx,
                          hz: bandCentersHz[idx],
                          db: bandDbValues[idx],
                        })
                      }
                      onMouseLeave={() => setHoverInfo(null)}
                      onTouchStart={() =>
                        setHoverInfo({
                          idx,
                          hz: bandCentersHz[idx],
                          db: bandDbValues[idx],
                        })
                      }
                      onTouchEnd={() => setHoverInfo(null)}
                    />
                  ))}
                </View>
                <Text style={styles.axisText}>Log scale 25 Hz → 16 kHz</Text>
              </View>
            </View>
            <View style={styles.axisBottom}>
              <Text style={styles.axisLabelX}>Frequency (Hz)</Text>
            </View>
            {hoverInfo && (
              <View style={styles.tooltip} pointerEvents="none">
                <Text style={styles.tooltipText}>
                  {hoverInfo.hz < 1000
                    ? `${hoverInfo.hz.toFixed(0)} Hz`
                    : `${(hoverInfo.hz / 1000).toFixed(2)} kHz`}{" "}
                  | {isFinite(hoverInfo.db) ? hoverInfo.db.toFixed(1) : "-"} dBA
                </Text>
              </View>
            )}
          </View>
        )}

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
