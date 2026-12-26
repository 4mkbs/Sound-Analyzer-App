// Browser microphone. Metro picks microphone.native.js on phones.

// Runs on the audio thread and sends blocks of samples to the app
const WORKLET = `
registerProcessor("samples", class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(1024); this.length = 0; }
  process([[channel]]) {
    if (channel) {
      this.block.set(channel, this.length);
      this.length += channel.length;
      if (this.length === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(1024);
        this.length = 0;
      }
    }
    return true;
  }
});`;

// Browsers do not say how sensitive the microphone is, so this is only a guess
export const DEFAULT_OFFSET_DB = 94;

/**
 * Streams raw samples to onSamples(samples, sampleRate).
 * Resolves to a function that stops the microphone.
 */
export async function startMicrophone(onSamples, onError) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot use the microphone on this page.");
  }
  // Browser voice processing changes the level, so turn it off
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
  });
  const context = new AudioContext();
  const stop = async () => {
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") await context.close();
  };

  try {
    const url = URL.createObjectURL(
      new Blob([WORKLET], { type: "text/javascript" })
    );
    await context.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(context, "samples", {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node.port.onmessage = ({ data }) => onSamples(data, context.sampleRate);
    context.createMediaStreamSource(stream).connect(node);
    stream.getAudioTracks()[0].onended = () =>
      onError(new Error("The microphone was disconnected."));
    await context.resume();
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
