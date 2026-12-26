import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { WaveformPlot } from "../component/plots";
import { Button, Card, Screen, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { formatTime } from "../lib/levels";
import { playSamples } from "../lib/player";
import { encodeWav, MAX_SECONDS } from "../lib/recording";
import { shareFile } from "../lib/shareFile";
import { type } from "../lib/theme";

function Playback() {
  const { recording, discardRecording, running, stop } = useSound();
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(null);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.(), []);

  const play = async () => {
    // Otherwise the microphone would measure the speaker
    if (running) await stop();
    setPlaying(true);
    stopRef.current = playSamples(recording.samples, recording.sampleRate, () =>
      setPlaying(false)
    );
  };
  const share = async () => {
    try {
      setError(null);
      const time = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
      await shareFile(
        `recording-${time}.wav`,
        encodeWav(recording.samples, recording.sampleRate),
        "audio/wav"
      );
    } catch (e) {
      console.error("Could not share the recording", e);
      setError("The file could not be saved.");
    }
  };
  return (
    <Card title="Your recording" value={formatTime(recording.seconds)}
      note="Kept only until you close the app or record again. Save the file to keep it.">
      <View style={styles.actions}>
        {playing ? (
          <Button icon="stop" label="Stop playing" onPress={() => stopRef.current()} />
        ) : (
          <Button icon="play" label="Play" onPress={play} />
        )}
        <Button icon="download-outline" label="Save WAV" tone="button" onPress={share} />
        <Button icon="trash-outline" label="Discard" onPress={discardRecording} />
      </View>
      {error ? <StatusLabel status="serious">{error}</StatusLabel> : null}
    </Card>
  );
}

export default function RecordScreen() {
  const {
    running, status, analysisRef, reading, recorderRef,
    recording, isRecording, startRecording, finishRecording,
  } = useSound();
  return (
    <Screen
      title="Record"
      left={
        <Card
          title={isRecording ? "Recording" : "Ready to record"}
          value={isRecording && reading ? formatTime(recorderRef.current?.seconds ?? 0) : null}
          note={`Uncompressed WAV without voice processing, up to ${MAX_SECONDS / 60} minutes. Measurements continue while you record.`}
        >
          <WaveformPlot analysisRef={analysisRef} active={running} height={160} />
          {isRecording ? (
            <Button icon="stop" label="Finish recording" onPress={finishRecording} />
          ) : (
            <Button
              icon="ellipse"
              label="Record"
              tone="record"
              disabled={status === "starting"}
              onPress={startRecording}
            />
          )}
        </Card>
      }
      right={
        recording ? (
          <Playback key={recording.seconds} />
        ) : (
          <Card title="Your recording">
            <Text style={type.soft}>Play it back or save it here when you finish.</Text>
          </Card>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
