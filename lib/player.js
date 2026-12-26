import { Platform } from "react-native";
import { AudioContext, AudioManager } from "react-native-audio-api";

/** Plays 16-bit samples. Returns a function that stops early. */
export function playSamples(samples, sampleRate, onEnded) {
  if (Platform.OS !== "web") {
    AudioManager.setSystemOptions({ ios: { category: "playback", mode: "default", options: [] } });
  }
  const context = new AudioContext();
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(Float32Array.from(samples, (v) => v / 32768), 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    context.close();
    onEnded();
  };
  source.onended = finish;
  source.start();
  return () => {
    if (!done) source.stop();
    finish();
  };
}
