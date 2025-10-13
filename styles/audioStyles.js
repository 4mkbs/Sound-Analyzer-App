import { StyleSheet } from "react-native";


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
export default styles;