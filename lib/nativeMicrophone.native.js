import { AudioManager, AudioRecorder } from "react-native-audio-api";

const SAMPLE_RATE = 48000;

/**
 * Streams raw microphone samples. The device may use another sample rate, so
 * every buffer is passed on with its real one.
 * Resolves to a function that stops recording.
 */
export async function startNativeMicrophone(onSamples, onError) {
  const permission = await AudioManager.requestRecordingPermissions();
  if (permission !== "Granted") {
    throw new Error("Microphone permission was not granted");
  }
  AudioManager.setSystemOptions({
    ios: { category: "record", mode: "measurement", options: [] },
  });
  await AudioManager.setAudioSessionActivity(true);

  // "unprocessed" avoids automatic gain and noise suppression where supported
  const recorder = new AudioRecorder({ androidInputPreset: "unprocessed" });
  const stop = async () => {
    recorder.clearOnAudioReady();
    recorder.clearOnError();
    await recorder.stop();
    await AudioManager.setAudioSessionActivity(false);
  };

  recorder.onError(({ message }) => onError(new Error(message)));
  const registered = recorder.onAudioReady(
    { sampleRate: SAMPLE_RATE, bufferLength: 2048, channelCount: 1 },
    ({ buffer }) => onSamples(buffer.getChannelData(0), buffer.sampleRate)
  );
  const started =
    registered.status === "error" ? registered : await recorder.start();
  if (started.status === "error") {
    await stop();
    throw new Error(started.message);
  }
  return stop;
}
