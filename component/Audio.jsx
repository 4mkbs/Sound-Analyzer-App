import React, { Component } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import "./AudioStyles.css";
import "./GlobalStyles.css";

export default class Demo extends Component {
  constructor(props) {
    super(props);
    this.state = {
      status: "ready",
      audioSrc: null,
      audioType: "audio/webm",
      isLoading: false,
      error: null,
      // Realtime waveform bars (heights in px)
      bars: Array.from({ length: 32 }, () => 4),
    };
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];

    // Web Audio API nodes for realtime visualization
    this.audioContext = null;
    this.analyser = null;
    this.sourceNode = null;
    this.dataArray = null;
    this.animationFrameId = null;

    // Visualization constants
    this.barCount = 32;
    this.maxBarHeight = 60; // px
    this.minBarHeight = 4; // px straight line baseline
  }

  startRecording = async () => {
    try {
      console.log("🎤 Starting recording...");
      // Reset any previous playback and start fresh
      this.setState({ status: "requesting", error: null, audioSrc: null });

      // Get microphone access
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      });

      console.log("✅ Microphone access granted");

      // Create MediaRecorder
      this.mediaRecorder = new MediaRecorder(this.stream, {
        mimeType: "audio/webm;codecs=opus",
      });

      this.chunks = [];

      // Set up event handlers
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.chunks.push(event.data);
          console.log("📊 Recording data chunk:", event.data.size, "bytes");
        }
      };

      this.mediaRecorder.onstop = () => {
        console.log("⏹️ Recording stopped, creating blob...");
        // Stop realtime visualization and flatten the waveform to a straight line
        this.stopVisualization(true);
        const blob = new Blob(this.chunks, { type: "audio/webm" });
        console.log("✅ Audio blob created:", blob.size, "bytes");

        if (blob.size > 0) {
          const audioUrl = URL.createObjectURL(blob);
          this.setState({
            audioSrc: audioUrl,
            status: "stopped",
            error: null,
          });
        } else {
          this.setState({
            error: "Recording failed - no audio data captured",
            status: "error",
          });
        }

        // Clean up
        this.stream?.getTracks().forEach((track) => track.stop());
      };

      this.mediaRecorder.onerror = (event) => {
        console.error("❌ MediaRecorder error:", event.error);
        this.setState({
          error: `Recording error: ${event.error.message}`,
          status: "error",
        });
      };

      // Set up realtime waveform visualization
      this.startVisualization(this.stream);

      // Start recording
      this.mediaRecorder.start(1000);
      this.setState({ status: "recording" });
      console.log("🔴 Recording started successfully");
    } catch (error) {
      console.error("❌ Failed to start recording:", error);
      let errorMessage = "Failed to start recording. ";

      if (error.name === "NotAllowedError") {
        errorMessage =
          "Microphone permission denied. Please allow microphone access.";
      } else if (error.name === "NotFoundError") {
        errorMessage = "No microphone found. Please connect a microphone.";
      } else if (error.name === "NotSupportedError") {
        errorMessage = "Audio recording not supported in this browser.";
      } else {
        errorMessage += error.message;
      }

      this.setState({
        error: errorMessage,
        status: "error",
      });
    }
  };

  stopRecording = () => {
    console.log("🛑 Stopping recording...");

    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      this.setState({ status: "processing" });
      this.mediaRecorder.stop();
    } else {
      console.log("❌ No active recording to stop");
      this.setState({
        error: "No active recording to stop",
        status: "error",
      });
    }
  };

  changeScheme(e) {
    this.setState({
      audioType: e.target.value,
    });
  }

  playAudio = () => {
    const { audioSrc } = this.state;

    if (!audioSrc) {
      Alert.alert("No Audio", "Please record some audio first.");
      return;
    }

    console.log("Attempting to play audio:", audioSrc);

    try {
      // Method 1: Try HTML5 Audio
      const audio = new Audio(audioSrc);
      audio.preload = "auto";

      // Add event listeners for debugging
      audio.addEventListener("canplaythrough", () => {
        console.log("Audio can play through");
      });

      audio.addEventListener("error", (e) => {
        console.error("Audio error:", e);
        // Method 2: Try using AudioAnalyser playback
        this.setState({ status: "inactive" });
      });

      // Attempt to play
      const playPromise = audio.play();

      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            console.log("Audio playing successfully via HTML5");
          })
          .catch((err) => {
            console.error("HTML5 audio play failed:", err);
            // Fallback: Try AudioAnalyser playback
            console.log("Trying AudioAnalyser playback...");
            this.setState({ status: "inactive" });
          });
      }
    } catch (error) {
      console.error("Play audio error:", error);
      Alert.alert("Playback Error", "Unable to play the recorded audio.");
    }
  };

  downloadAudio = () => {
    if (this.state.audioSrc) {
      try {
        const link = document.createElement("a");
        link.href = this.state.audioSrc;
        link.download = `audio-recording-${new Date()
          .toISOString()
          .slice(0, 19)
          .replace(/:/g, "-")}.webm`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        Alert.alert("Success", "Audio file downloaded successfully!");
      } catch (error) {
        console.error("Download error:", error);
        Alert.alert("Download Error", "Failed to download the audio file.");
      }
    } else {
      Alert.alert("No Audio", "Please record some audio first.");
    }
  };

  resetRecording = () => {
    this.setState({
      status: "",
      audioSrc: null,
      error: null,
      isLoading: false,
      bars: Array.from({ length: this.barCount }, () => this.minBarHeight),
    });
    this.stopVisualization(true);
  };

  // ============================
  // Realtime waveform (Web Audio)
  // ============================
  startVisualization = (stream) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        console.warn("Web Audio API not supported in this browser.");
        return;
      }
      // Close any previous context
      this.stopVisualization();

      this.audioContext = new AudioCtx();
      this.sourceNode = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256; // 128 frequency bins
      this.sourceNode.connect(this.analyser);

      const bufferLength = this.analyser.frequencyBinCount; // 128
      this.dataArray = new Uint8Array(bufferLength);

      const binsPerBar = Math.max(1, Math.floor(bufferLength / this.barCount));

      const draw = () => {
        if (!this.analyser) return; // visualization stopped
        this.analyser.getByteFrequencyData(this.dataArray);

        const bars = new Array(this.barCount).fill(this.minBarHeight);
        for (let i = 0; i < this.barCount; i++) {
          const start = i * binsPerBar;
          const end = Math.min(start + binsPerBar, this.dataArray.length);
          let sum = 0;
          for (let j = start; j < end; j++) sum += this.dataArray[j];
          const avg = sum / Math.max(1, end - start); // 0..255
          const height = Math.max(
            this.minBarHeight,
            Math.round((avg / 255) * this.maxBarHeight)
          );
          bars[i] = height;
        }

        // Update state with minimal overhead
        this.setState({ bars });
        this.animationFrameId = requestAnimationFrame(draw);
      };

      this.animationFrameId = requestAnimationFrame(draw);
    } catch (err) {
      console.error("Failed to initialize visualization:", err);
    }
  };

  stopVisualization = (flatten = false) => {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (flatten) {
      this.setState({
        bars: Array.from({ length: this.barCount }, () => this.minBarHeight),
      });
    }
    try {
      if (this.sourceNode) {
        this.sourceNode.disconnect();
        this.sourceNode = null;
      }
      if (this.analyser) {
        this.analyser.disconnect();
        this.analyser = null;
      }
      if (this.audioContext) {
        // Closing releases the audio thread
        this.audioContext.close();
        this.audioContext = null;
      }
    } catch (e) {
      // No-op
    }
  };

  componentWillUnmount() {
    this.stopVisualization(false);
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {}
  }

  render() {
    const { status, audioSrc, audioType, isLoading, error, bars } = this.state;

    return (
      <View style={styles.container}>
        <View style={styles.controlsContainer}>
          <Text style={styles.title}>Audio Recorder & Analyzer</Text>

          {error && <Text style={styles.errorText}>{error}</Text>}

          {/* Debug Info */}
          <View style={styles.debugContainer}>
            <Text style={styles.debugText}>
              Debug: Status={status}, AudioSrc={audioSrc ? "✓" : "✗"}
            </Text>
          </View>

          {/* Wave Visualization Container */}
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
              {/* Realtime waveform bars */}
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

          {/* Control Buttons */}
          <View style={styles.buttonContainer}>
            <View style={styles.buttonRow}>
              {status !== "recording" &&
                status !== "requesting" &&
                status !== "processing" && (
                  <TouchableOpacity
                    style={[styles.button, styles.recordButton]}
                    onPress={() => this.startRecording()}
                  >
                    <Text style={styles.buttonText}>
                      {audioSrc ? "🎤 New Record" : "🎤 Record"}
                    </Text>
                  </TouchableOpacity>
                )}

              {status === "recording" && (
                <TouchableOpacity
                  style={[styles.button, styles.stopButton]}
                  onPress={() => this.stopRecording()}
                >
                  <Text style={styles.buttonText}>⏹️ Stop</Text>
                </TouchableOpacity>
              )}

              {(status === "requesting" || status === "processing") && (
                <TouchableOpacity
                  style={[styles.button, styles.disabledButton]}
                  disabled={true}
                >
                  <Text style={styles.buttonText}>
                    {status === "requesting"
                      ? "🎤 Starting..."
                      : "📊 Processing..."}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Play button (hidden when native controls are visible) */}
              {!this.state.showPlayer && (
                <TouchableOpacity
                  style={[
                    styles.button,
                    styles.playButton,
                    !audioSrc && styles.disabledButton,
                  ]}
                  onPress={() =>
                    this.setState({ showPlayer: true, status: "playing" })
                  }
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

              {/* Native audio controls (shown while playing) */}
              {this.state.showPlayer && audioSrc && (
                <View style={{ width: "100%" }}>
                  <audio
                    src={audioSrc}
                    controls
                    autoPlay
                    onEnded={() =>
                      this.setState({ showPlayer: false, status: "stopped" })
                    }
                    onPause={() => this.setState({ status: "stopped" })}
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
                onPress={() => this.downloadAudio()}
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

              {/* Reset button - show when there's an error */}
              {(status === "error" || error) && (
                <TouchableOpacity
                  style={[styles.button, styles.resetButton]}
                  onPress={() => this.resetRecording()}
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
}

const styles = StyleSheet.create({
  container: {
    background:
      "linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%)", // Beautiful purple to pink gradient
    borderRadius: 25,
    padding: 25,
    margin: 20,
    shadowColor: "#667eea",
    shadowOffset: {
      width: 0,
      height: 10,
    },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 20,
    backgroundColor: "#667eea", // Fallback for React Native
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  controlsContainer: {
    alignItems: "center",
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#ffffff",
    marginBottom: 25,
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.4)",
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 4,
  },
  waveContainer: {
    background: "linear-gradient(145deg, #1a1a3e, #0f0f23)", // Dark elegant gradient
    borderRadius: 20,
    padding: 20,
    marginVertical: 25,
    width: "100%",
    minHeight: 130,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 12,
    borderWidth: 2,
    borderColor: "rgba(102, 126, 234, 0.4)",
  },
  waveVisualization: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 90,
  },
  waveformBarsContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    width: "100%",
    height: 80,
    marginTop: 12,
    gap: 3,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
    backgroundColor: "#66a3ff",
    shadowColor: "#66a3ff",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 5,
  },
  waveText: {
    color: "#1a1a3e", // Beautiful blue for contrast
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    textShadowColor: "rgba(102, 126, 234, 0.8)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 10,
  },
  buttonContainer: {
    width: "100%",
    alignItems: "center",
    marginVertical: 20,
  },
  buttonRow: {
    flexDirection: "row",
    justifyContent: "center",
    width: "100%",
    flexWrap: "wrap",
    gap: 10,
  },
  button: {
    backgroundColor: "#4CAF50",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 20,
    marginHorizontal: 6,
    marginVertical: 6,
    minWidth: 110,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 6,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  recordButton: {
    background: "linear-gradient(135deg, #e74c3c, #c0392b)",
    backgroundColor: "#e74c3c", // Clean red
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  stopButton: {
    background: "linear-gradient(135deg, #f39c12, #e67e22)",
    backgroundColor: "#f39c12", // Clean orange
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  playButton: {
    background: "linear-gradient(135deg, #3498db, #2980b9)",
    backgroundColor: "#3498db", // Clean blue
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  downloadButton: {
    background: "linear-gradient(135deg, #27ae60, #16a085)",
    backgroundColor: "#27ae60", // Clean green
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  resetButton: {
    background: "linear-gradient(135deg, #9b59b6, #8e44ad)",
    backgroundColor: "#9b59b6", // Purple reset button
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  disabledButton: {
    background: "linear-gradient(135deg, #95a5a6, #7f8c8d)",
    backgroundColor: "#95a5a6", // Clean gray when disabled
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  buttonText: {
    color: "white",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    textShadowColor: "rgba(0, 0, 0, 0.4)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  disabledButtonText: {
    color: "#bdc3c7", // Light gray for disabled text
  },
  statusContainer: {
    marginTop: 25,
    padding: 16,
    background:
      "linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.85))",
    backgroundColor: "rgba(255, 255, 255, 0.9)", // Fallback
    borderRadius: 15,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 8,
    borderWidth: 1,
    borderColor: "rgba(102, 126, 234, 0.2)",
  },
  statusText: {
    fontSize: 16,
    color: "#1a1a3e",
    textAlign: "center",
    fontWeight: "700",
  },
  errorText: {
    color: "#e74c3c",
    fontSize: 15,
    textAlign: "center",
    marginBottom: 18,
    fontWeight: "600",
    background:
      "linear-gradient(135deg, rgba(231, 76, 60, 0.1), rgba(255, 255, 255, 0.1))",
    backgroundColor: "rgba(231, 76, 60, 0.1)", // Fallback
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(231, 76, 60, 0.3)",
  },
  debugContainer: {
    marginBottom: 10,
    padding: 8,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    borderRadius: 8,
  },
  debugText: {
    color: "#ffffff",
    fontSize: 12,
    textAlign: "center",
    fontFamily: "monospace",
  },
  recordingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  pulse: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#e74c3c",
    marginRight: 8,
    animation: "pulse 1s infinite",
  },
  recordingText: {
    color: "#e74c3c",
    fontSize: 14,
    fontWeight: "bold",
  },
});
