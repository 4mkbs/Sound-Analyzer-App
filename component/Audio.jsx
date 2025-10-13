import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import styles from "../styles/audioStyles";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import { useAudioVisualization } from "../hooks/useAudioVisualization";
import "./AudioStyles.css";
import "./GlobalStyles.css";

// ---------------------------
// Component
// ---------------------------
export default function Demo() {
  const BAR_COUNT = 32;
  const MAX_BAR_H = 60;
  const MIN_BAR_H = 4;

  const [showPlayer, setShowPlayer] = useState(false);

  const {
    bars,
    start: startVis,
    stop: stopVis,
  } = useAudioVisualization({
    barCount: BAR_COUNT,
    maxBarHeight: MAX_BAR_H,
    minBarHeight: MIN_BAR_H,
  });

  const { status, audioSrc, error, startRecording, stopRecording, reset } =
    useAudioRecorder({
      onStart: (stream) => startVis(stream),
      onStop: () => stopVis(true),
    });

  const downloadAudio = useCallback(() => {
    if (audioSrc) {
      try {
        const link = document.createElement("a");
        link.href = audioSrc;
        link.download = `audio-recording-${new Date()
          .toISOString()
          .slice(0, 19)
          .replace(/:/g, "-")}.webm`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        Alert.alert("Success", "Audio file downloaded successfully!");
      } catch (e) {
        console.error("Download error:", e);
        Alert.alert("Download Error", "Failed to download the audio file.");
      }
    } else {
      Alert.alert("No Audio", "Please record some audio first.");
    }
  }, [audioSrc]);

  // Hide native player when source changes or cleared
  useEffect(() => {
    if (!audioSrc) setShowPlayer(false);
  }, [audioSrc]);

  return (
    <View style={styles.container}>
      <View style={styles.controlsContainer}>
        <Text style={styles.title}>Audio Recorder & Analyzer</Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <View style={styles.debugContainer}>
          <Text style={styles.debugText}>
            Debug: Status={status}, AudioSrc={audioSrc ? "✓" : "✗"}
          </Text>
        </View>

        <View style={styles.waveContainer}>
          <View style={styles.waveVisualization}>
            <Text style={styles.waveText}>
              {status === "recording"
                ? "🔴 Recording in Progress..."
                : status === "requesting"
                ? "🎤 Requesting Microphone..."
                : status === "processing"
                ? "📊 Processing Audio..."
                : status === "stopped" || audioSrc
                ? "✅ Audio Ready to Play"
                : status === "error"
                ? "❌ Recording Error"
                : "🎤 Ready to Record"}
            </Text>
            <View style={styles.waveformBarsContainer}>
              {bars.map((h, idx) => (
                <View key={idx} style={[styles.waveBar, { height: h }]} />
              ))}
            </View>
            {status === "recording" && (
              <View style={styles.recordingIndicator}>
                <View style={styles.pulse} />
                <Text style={styles.recordingText}>● REC</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.buttonContainer}>
          <View style={styles.buttonRow}>
            {status !== "recording" &&
              status !== "requesting" &&
              status !== "processing" && (
                <TouchableOpacity
                  style={[styles.button, styles.recordButton]}
                  onPress={startRecording}
                >
                  <Text style={styles.buttonText}>
                    {audioSrc ? "🎤 New Record" : "🎤 Record"}
                  </Text>
                </TouchableOpacity>
              )}

            {status === "recording" && (
              <TouchableOpacity
                style={[styles.button, styles.stopButton]}
                onPress={stopRecording}
              >
                <Text style={styles.buttonText}>⏹️ Stop</Text>
              </TouchableOpacity>
            )}

            {(status === "requesting" || status === "processing") && (
              <TouchableOpacity
                style={[styles.button, styles.disabledButton]}
                disabled
              >
                <Text style={styles.buttonText}>
                  {status === "requesting"
                    ? "🎤 Starting..."
                    : "📊 Processing..."}
                </Text>
              </TouchableOpacity>
            )}

            {!showPlayer && (
              <TouchableOpacity
                style={[
                  styles.button,
                  styles.playButton,
                  !audioSrc && styles.disabledButton,
                ]}
                onPress={() => {
                  if (audioSrc) {
                    setShowPlayer(true);
                  }
                }}
                disabled={!audioSrc}
              >
                <Text
                  style={[
                    styles.buttonText,
                    !audioSrc && styles.disabledButtonText,
                  ]}
                >
                  ▶️ Play
                </Text>
              </TouchableOpacity>
            )}

            {showPlayer && audioSrc && (
              <View style={{ width: "100%" }}>
                <audio
                  src={audioSrc}
                  controls
                  autoPlay
                  onEnded={() => {
                    setShowPlayer(false);
                  }}
                  onPause={() => {}}
                  style={{ textAlign: "center", width: "100%" }}
                />
              </View>
            )}

            <TouchableOpacity
              style={[
                styles.button,
                styles.downloadButton,
                !audioSrc && styles.disabledButton,
              ]}
              onPress={downloadAudio}
              disabled={!audioSrc}
            >
              <Text
                style={[
                  styles.buttonText,
                  !audioSrc && styles.disabledButtonText,
                ]}
              >
                💾 Download
              </Text>
            </TouchableOpacity>

            {(status === "error" || error) && (
              <TouchableOpacity
                style={[styles.button, styles.resetButton]}
                onPress={() => {
                  stopVis(true);
                  reset();
                }}
              >
                <Text style={styles.buttonText}>🔄 Reset</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.statusContainer}>
          <Text style={styles.statusText}>
            Status:{" "}
            {status === "recording"
              ? "🔴 Recording..."
              : status === "paused"
              ? "⏸️ Processing..."
              : status === "stopped" || audioSrc
              ? "✅ Recording Complete - Ready to Play"
              : status === "error"
              ? "❌ Recording Error"
              : "⭕ Ready to Record"}
          </Text>
        </View>
      </View>
    </View>
  );
}
