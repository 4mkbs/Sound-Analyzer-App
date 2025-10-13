import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";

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
  const CALIB_OFFSET_DB = 0; // Adjust after calibration to map to real dBA

  const stop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      sourceRef.current?.disconnect();
      analyserRef.current?.disconnect();
      if (audioCtxRef.current) audioCtxRef.current.close();
    } catch {}
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    audioCtxRef.current = null;
    analyserRef.current = null;
    sourceRef.current = null;
    streamRef.current = null;
    sumEnergyRef.current = 0;
    timeAccumRef.current = 0;
    lastTsRef.current = 0;
    lafEnergyRef.current = 0;
    setSpectrumBars(Array.from({ length: BAR_COUNT }, () => MIN_BAR_H));
    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        alert("Web Audio API not supported in this browser.");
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
      analyser.smoothingTimeConstant = 0.7; // smoother spectrum
      analyserRef.current = analyser;
      src.connect(analyser);

      const bufferLength = analyser.frequencyBinCount; // fftSize/2
      const freqData = new Uint8Array(bufferLength);
      const sampleRate = ctx.sampleRate;
      lastTsRef.current = performance.now() / 1000;
      lafEnergyRef.current = 0;
      sumEnergyRef.current = 0;
      timeAccumRef.current = 0;

      // Precompute bar boundaries on log scale from 25 Hz to 16 kHz (limited by Nyquist)
      const fMin = 25;
      const fMax = Math.min(16000, sampleRate / 2);
      const logMin = Math.log10(fMin);
      const logMax = Math.log10(fMax);
      const barFreqBounds = Array.from({ length: BAR_COUNT + 1 }, (_, i) => {
        const t = i / BAR_COUNT;
        const f = Math.pow(10, logMin + t * (logMax - logMin));
        return f;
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

        // Instantaneous A-weighted energy from spectrum
        let Eaw = 0;
        for (let i = 0; i < bufferLength; i++) {
          const f = binToFreq(i, sampleRate, analyserRef.current.fftSize);
          const A = aWeightingDb(f);
          const w = Math.pow(10, A / 10); // energy weight
          const mag = magByteToLinear(freqData[i]);
          const energy = mag * mag;
          Eaw += energy * w;
        }

        // LAF (Fast time-weighting) using first-order IIR on energy
        const alpha = dt / (TAU_FAST + dt);
        const prev = lafEnergyRef.current || 0;
        const ema = prev + alpha * (Eaw - prev);
        lafEnergyRef.current = ema;
        const lafDb = 10 * Math.log10(ema + 1e-12) + CALIB_OFFSET_DB;
        setLaf(lafDb);

        // LAeq accumulation
        sumEnergyRef.current += Eaw * dt;
        timeAccumRef.current += dt;
        const avgE =
          sumEnergyRef.current / Math.max(1e-6, timeAccumRef.current);
        const laeqDb = 10 * Math.log10(avgE + 1e-12) + CALIB_OFFSET_DB;
        setLaeq(laeqDb);

        // Update histories (clamped)
        setLafHistory((arr) => {
          const next = [...arr, lafDb];
          if (next.length > MAX_HISTORY) next.shift();
          return next;
        });
        setLaeqHistory((arr) => {
          const next = [...arr, laeqDb];
          if (next.length > MAX_HISTORY) next.shift();
          return next;
        });

        // Build spectrum bars and compute A-weighted band dBA
        const bars = new Array(BAR_COUNT).fill(MIN_BAR_H);
        const bandDb = new Array(BAR_COUNT).fill(-Infinity);
        for (let b = 0; b < BAR_COUNT; b++) {
          const fLo = barFreqBounds[b];
          const fHi = barFreqBounds[b + 1];
          // accumulate bins within [fLo, fHi)
          let sum = 0;
          let count = 0;
          let energyA = 0;
          for (let i = 0; i < bufferLength; i++) {
            const f = binToFreq(i, sampleRate, analyserRef.current.fftSize);
            if (f >= fLo && f < fHi) {
              sum += freqData[i];
              count++;
              const A = aWeightingDb(f);
              const w = Math.pow(10, A / 10);
              const mag = magByteToLinear(freqData[i]);
              energyA += mag * mag * w;
            }
          }
          const avg = count > 0 ? sum / count : 0;
          const h = Math.max(MIN_BAR_H, Math.round((avg / 255) * MAX_BAR_H));
          bars[b] = h;
          const dbBand = 10 * Math.log10(energyA + 1e-12) + CALIB_OFFSET_DB;
          bandDb[b] = dbBand;
        }
        setSpectrumBars(bars);
        setBandDbValues(bandDb);

        rafRef.current = requestAnimationFrame(step);
      };

      setRunning(true);
      rafRef.current = requestAnimationFrame(step);
    } catch (e) {
      console.error(e);
      stop();
    }
  }, [stop]);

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
    <View style={styles.container}>
      <Text style={styles.header}>Real-time Analyzer</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Time History (A-weighted)</Text>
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
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, { backgroundColor: "#ff6b9d" }]} />
          <Text style={styles.legendText}>LAF (Fast) dBA</Text>
          <View style={[styles.legendDot, { backgroundColor: "#66a3ff" }]} />
          <Text style={styles.legendText}>LAeq dBA</Text>
        </View>
        <Text style={styles.readout}>LAF: {laf.toFixed(1)} dBA</Text>
        <Text style={styles.readout}>LAeq: {laeq.toFixed(1)} dBA</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Frequency Spectrum</Text>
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

      <View style={styles.controls}>
        {!running ? (
          <TouchableOpacity
            style={[styles.btn, styles.btnStart]}
            onPress={start}
          >
            <Text style={styles.btnText}>Start</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.btn, styles.btnStop]} onPress={stop}>
            <Text style={styles.btnText}>Stop</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.btn, styles.btnBack]} onPress={onBack}>
          <Text style={styles.btnText}>Back</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    padding: 16,
    flex: 1,
  },
  header: {
    fontSize: 22,
    fontWeight: "800",
    color: "#fff",
    textAlign: "center",
    marginBottom: 12,
  },
  card: {
    backgroundColor: "#11162a",
    borderRadius: 16,
    padding: 16,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(102,126,234,0.3)",
  },
  cardTitle: {
    color: "#9fb4ff",
    fontWeight: "700",
    marginBottom: 8,
    fontSize: 14,
  },
  historyChart: {
    position: "relative",
    height: 180,
    backgroundColor: "#0b0f1f",
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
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
    width: 3,
    backgroundColor: "#ff6b9d",
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  historyBarLAeq: {
    width: 3,
    backgroundColor: "#66a3ff",
    opacity: 0.7,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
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
    marginTop: 6,
    fontWeight: "700",
  },
  spectrumRow: {
    height: 160,
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 4,
  },
  spectrumBar: {
    width: 8,
    backgroundColor: "#0fb",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    shadowColor: "#0ff",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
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
    gap: 10,
    marginTop: 8,
  },
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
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
    backgroundColor: "#3642a3",
    borderColor: "rgba(255,255,255,0.2)",
  },
  btnText: {
    color: "#fff",
    fontWeight: "700",
  },
});
