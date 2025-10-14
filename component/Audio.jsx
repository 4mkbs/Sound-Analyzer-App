import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
  ScrollView,
  Dimensions,
} from "react-native";
import { useAudioRecorder } from "../hooks/useAudioRecorder";
import { useAudioVisualization } from "../hooks/useAudioVisualization";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import { shareAsync } from "expo-sharing";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// ---------------------------
// Component
// ---------------------------
export default function Demo({ onBack }) {
  const BAR_COUNT = 32;
  const MAX_BAR_H = 60;
  const MIN_BAR_H = 4;

  const [showPlayer, setShowPlayer] = useState(false);
  const [sound, setSound] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);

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

  const playAudio = useCallback(async () => {
    if (!audioSrc) return;

    try {
      if (Platform.OS === "web") {
        setShowPlayer(true);
      } else {
        // Unload previous sound if exists
        if (sound) {
          await sound.unloadAsync();
        }

        const { sound: newSound } = await Audio.Sound.createAsync(
          { uri: audioSrc },
          { shouldPlay: true },
          (status) => {
            if (status.didJustFinish) {
              setIsPlaying(false);
            }
          }
        );
        setSound(newSound);
        setIsPlaying(true);
      }
    } catch (error) {
      console.error("Playback error:", error);
      Alert.alert("Playback Error", "Failed to play the audio file.");
    }
  }, [audioSrc, sound]);

  const stopAudio = useCallback(async () => {
    try {
      if (Platform.OS === "web") {
        setShowPlayer(false);
      } else if (sound) {
        await sound.stopAsync();
        setIsPlaying(false);
      }
    } catch (error) {
      console.error("Stop error:", error);
    }
  }, [sound]);

  const downloadAudio = useCallback(async () => {
    if (!audioSrc) {
      Alert.alert("No Audio", "Please record some audio first.");
      return;
    }

    if (Platform.OS === "web") {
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
      // On mobile, use sharing to save the file
      try {
        await shareAsync(audioSrc, {
          dialogTitle: "Save or Share Recording",
          mimeType: "audio/m4a",
        });
      } catch (e) {
        console.error("Sharing error:", e);
        Alert.alert("Save Error", "Failed to save or share the audio file.");
      }
    }
  }, [audioSrc]);

  // Hide native player when source changes or cleared
  useEffect(() => {
    if (!audioSrc) {
      setShowPlayer(false);
      setIsPlaying(false);
    }
  }, [audioSrc]);

  // Cleanup sound on unmount
  useEffect(() => {
    return () => {
      if (sound) {
        sound.unloadAsync();
      }
    };
  }, [sound]);

  return (
    <ScrollView
      style={mobileStyles.scrollView}
      contentContainerStyle={mobileStyles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={mobileStyles.container}>
        <Text style={mobileStyles.title}>🎙️ Audio Recorder</Text>

        {error && (
          <View style={mobileStyles.errorContainer}>
            <Text style={mobileStyles.errorText}>❌ {error}</Text>
          </View>
        )}

        {/* Status Badge */}
        <View style={mobileStyles.statusBadge}>
          <Text style={mobileStyles.statusText}>
            {status === "recording"
              ? "🔴 Recording..."
              : status === "requesting"
              ? "🎤 Requesting Access..."
              : status === "processing"
              ? "📊 Processing..."
              : audioSrc
              ? "✅ Ready to Play"
              : "⭕ Ready to Record"}
          </Text>
        </View>

        {/* Waveform Visualization */}
        <View style={mobileStyles.waveCard}>
          <View style={mobileStyles.waveformContainer}>
            {bars.map((h, idx) => (
              <View
                key={idx}
                style={[
                  mobileStyles.waveBar,
                  {
                    height: h,
                    backgroundColor:
                      status === "recording" ? "#ff6b9d" : "#667eea",
                  },
                ]}
              />
            ))}
          </View>
          {status === "recording" && (
            <View style={mobileStyles.recordingPulse}>
              <View style={mobileStyles.pulseCircle} />
              <Text style={mobileStyles.recText}>● REC</Text>
            </View>
          )}
        </View>

        {/* Control Buttons */}
        <View style={mobileStyles.controlsSection}>
          {/* Record/Stop Button */}
          {status !== "recording" &&
            status !== "requesting" &&
            status !== "processing" && (
              <TouchableOpacity
                style={[mobileStyles.primaryButton, mobileStyles.recordButton]}
                onPress={startRecording}
                activeOpacity={0.8}
              >
                <Text style={mobileStyles.primaryButtonText}>
                  {audioSrc ? "🎤 New Recording" : "🎤 Start Recording"}
                </Text>
              </TouchableOpacity>
            )}

          {status === "recording" && (
            <TouchableOpacity
              style={[mobileStyles.primaryButton, mobileStyles.stopButton]}
              onPress={stopRecording}
              activeOpacity={0.8}
            >
              <Text style={mobileStyles.primaryButtonText}>
                ⏹️ Stop Recording
              </Text>
            </TouchableOpacity>
          )}

          {(status === "requesting" || status === "processing") && (
            <View
              style={[mobileStyles.primaryButton, mobileStyles.disabledButton]}
            >
              <Text style={mobileStyles.primaryButtonText}>
                {status === "requesting"
                  ? "🎤 Initializing..."
                  : "📊 Processing..."}
              </Text>
            </View>
          )}

          {/* Secondary Actions */}
          {audioSrc && (
            <View style={mobileStyles.secondaryButtons}>
              {/* Play/Stop Button for Mobile/Web */}
              {Platform.OS === "web" ? (
                !showPlayer ? (
                  <TouchableOpacity
                    style={mobileStyles.secondaryButton}
                    onPress={playAudio}
                    activeOpacity={0.8}
                  >
                    <Text style={mobileStyles.secondaryButtonText}>
                      ▶️ Play
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={mobileStyles.webPlayerContainer}>
                    <audio
                      src={audioSrc}
                      controls
                      autoPlay
                      onEnded={() => setShowPlayer(false)}
                      style={{ width: "100%", borderRadius: 12 }}
                    />
                  </View>
                )
              ) : !isPlaying ? (
                <TouchableOpacity
                  style={mobileStyles.secondaryButton}
                  onPress={playAudio}
                  activeOpacity={0.8}
                >
                  <Text style={mobileStyles.secondaryButtonText}>▶️ Play</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[
                    mobileStyles.secondaryButton,
                    mobileStyles.stopPlayButton,
                  ]}
                  onPress={stopAudio}
                  activeOpacity={0.8}
                >
                  <Text style={mobileStyles.secondaryButtonText}>⏹️ Stop</Text>
                </TouchableOpacity>
              )}

              {/* Download/Info Button */}
              <TouchableOpacity
                style={mobileStyles.secondaryButton}
                onPress={downloadAudio}
                activeOpacity={0.8}
              >
                <Text style={mobileStyles.secondaryButtonText}>
                  {Platform.OS === "web" ? "💾 Download" : "� Save/Share"}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Reset Button */}
          {(status === "error" || error) && (
            <TouchableOpacity
              style={mobileStyles.resetButton}
              onPress={() => {
                stopVis(true);
                reset();
              }}
              activeOpacity={0.8}
            >
              <Text style={mobileStyles.resetButtonText}>🔄 Reset</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={mobileStyles.backButton}
          onPress={onBack}
          activeOpacity={0.8}
        >
          <Text style={mobileStyles.backButtonText}>⬅️ Back to Home</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

// Mobile-optimized styles
const mobileStyles = StyleSheet.create({
  scrollView: {
    flex: 1,
    backgroundColor: "#0f0f23",
  },
  scrollContent: {
    flexGrow: 1,
    paddingVertical: 20,
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#fff",
    marginBottom: 20,
    textAlign: "center",
  },
  errorContainer: {
    backgroundColor: "rgba(231, 76, 60, 0.15)",
    borderRadius: 12,
    padding: 12,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: "rgba(231, 76, 60, 0.3)",
    width: "100%",
  },
  errorText: {
    color: "#ff6b6b",
    fontSize: 14,
    textAlign: "center",
    fontWeight: "600",
  },
  statusBadge: {
    backgroundColor: "rgba(102, 126, 234, 0.2)",
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.4)",
  },
  statusText: {
    color: "#9fb4ff",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  waveCard: {
    backgroundColor: "rgba(17, 22, 42, 0.8)",
    borderRadius: 20,
    padding: 20,
    width: "100%",
    marginBottom: 25,
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.3)",
    minHeight: 120,
    justifyContent: "center",
    alignItems: "center",
  },
  waveformContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    height: 80,
    width: "100%",
    gap: 2,
  },
  waveBar: {
    flex: 1,
    maxWidth: 8,
    minHeight: 4,
    borderRadius: 4,
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
  },
  recordingPulse: {
    position: "absolute",
    top: 15,
    right: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pulseCircle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#ff6b9d",
    shadowColor: "#ff6b9d",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
  },
  recText: {
    color: "#ff6b9d",
    fontSize: 14,
    fontWeight: "800",
  },
  controlsSection: {
    width: "100%",
    gap: 15,
  },
  primaryButton: {
    backgroundColor: "#667eea",
    paddingVertical: 18,
    paddingHorizontal: 30,
    borderRadius: 16,
    alignItems: "center",
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  recordButton: {
    backgroundColor: "#27ae60",
  },
  stopButton: {
    backgroundColor: "#e74c3c",
  },
  disabledButton: {
    backgroundColor: "#555",
    opacity: 0.6,
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },
  secondaryButtons: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "rgba(102, 126, 234, 0.25)",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.4)",
  },
  stopPlayButton: {
    backgroundColor: "rgba(231, 76, 60, 0.25)",
    borderColor: "rgba(231, 76, 60, 0.4)",
  },
  secondaryButtonText: {
    color: "#9fb4ff",
    fontSize: 16,
    fontWeight: "600",
  },
  webPlayerContainer: {
    width: "100%",
    backgroundColor: "rgba(17, 22, 42, 0.6)",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.3)",
  },
  resetButton: {
    backgroundColor: "rgba(241, 196, 15, 0.2)",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(241, 196, 15, 0.4)",
  },
  resetButtonText: {
    color: "#f1c40f",
    fontSize: 16,
    fontWeight: "600",
  },
  backButton: {
    marginTop: 20,
    backgroundColor: "rgba(102, 126, 234, 0.2)",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.4)",
  },
  backButtonText: {
    color: "#9fb4ff",
    fontSize: 16,
    fontWeight: "700",
  },
});
