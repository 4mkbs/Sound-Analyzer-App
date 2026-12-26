import { AudioContext } from "react-native-audio-api";
import { preparePlayback } from "./studioAudio";

const FADE = 0.015; // seconds, against clicks
const NOISE_SECONDS = 4;

/** White noise has equal energy per hertz, pink noise per octave. */
export function createNoise(kind, sampleRate) {
  const noise = new Float32Array(NOISE_SECONDS * sampleRate);
  // Paul Kellet's filter for pink noise
  let [a, b, c] = [0, 0, 0];
  let energy = 0;
  for (let i = 0; i < noise.length; i++) {
    const white = Math.random() * 2 - 1;
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    noise[i] = kind === "Pink" ? a + b + c + white * 0.1848 : white;
    energy += noise[i] ** 2;
  }
  // 3 dB below the sine, because the peaks of noise are higher
  const scale = 0.25 / Math.sqrt(energy / noise.length);
  return noise.map((v) => v * scale);
}

const PAN = { Left: -1, Both: 0, Right: 1 };

/** Starts a test tone or noise. Keeps the microphone usable for measuring it. */
export function startTone({ shape, hz, volume, side }) {
  preparePlayback({ keepMicrophone: true });
  const context = new AudioContext();
  const gain = context.createGain();
  const pan = context.createStereoPanner();
  pan.pan.value = PAN[side];
  gain.connect(pan);
  pan.connect(context.destination);

  let source;
  const isNoise = shape === "White" || shape === "Pink";
  if (isNoise) {
    const noise = createNoise(shape, context.sampleRate);
    const buffer = context.createBuffer(1, noise.length, context.sampleRate);
    buffer.copyToChannel(noise, 0);
    source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
  } else {
    source = context.createOscillator();
    source.type = shape.toLowerCase();
    source.frequency.value = hz;
  }
  source.connect(gain);
  // Squaring makes the slider follow hearing better
  const amplitude = (percent) => 0.5 * (percent / 100) ** 2 * (isNoise ? 2 : 1);
  const now = context.currentTime;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(amplitude(volume), now + FADE);
  source.start();

  return {
    update(next) {
      const time = context.currentTime;
      if (!isNoise) source.frequency.setTargetAtTime(next.hz, time, FADE);
      gain.gain.setTargetAtTime(amplitude(next.volume), time, FADE);
      pan.pan.setTargetAtTime(PAN[next.side], time, FADE);
    },
    stop() {
      gain.gain.setTargetAtTime(0, context.currentTime, FADE);
      setTimeout(() => context.close(), 100);
    },
  };
}

/** One soft note to tune a string by. */
export function playNote(hz) {
  const tone = startTone({ shape: "Triangle", hz, volume: 60, side: "Both" });
  const timer = setTimeout(tone.stop, 2000);
  return () => {
    clearTimeout(timer);
    tone.stop();
  };
}
