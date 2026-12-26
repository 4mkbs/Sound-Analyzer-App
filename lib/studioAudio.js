// The live part of the Studio. Playback and export use the same chain, so the
// saved file is what you heard.
import {
  AudioContext, AudioManager, ConvolverNode, decodeAudioData, OfflineAudioContext,
} from "react-native-audio-api";
import { Platform } from "react-native";
import { MAX_SECONDS, toInt16 } from "./recording";
import {
  createLimiterCurve, createRoom, echoLevels, EQ_HZ, EQ_Q, isBandUsable, LIMITER_INPUT,
  needsChain, tailSeconds,
} from "./studio";

const DECODE_RATE = 48000;

export function preparePlayback({ keepMicrophone } = {}) {
  if (Platform.OS === "web") return;
  AudioManager.setSystemOptions({
    ios: keepMicrophone
      ? { category: "playAndRecord", mode: "measurement", options: ["defaultToSpeaker"] }
      : { category: "playback", mode: "default", options: [] },
  });
}

function createGain(context, value) {
  const node = context.createGain();
  node.gain.value = value;
  return node;
}

/** Equalizer, echo, reverb, volume and limiter in front of the output. */
function createChain(context, settings) {
  const input = createGain(context, 1);
  let end = input;
  const connect = (node) => {
    end.connect(node);
    end = node;
  };
  const bands = EQ_HZ.map((hz, i) => {
    if (!isBandUsable(hz, context.sampleRate)) return null;
    const filter = context.createBiquadFilter();
    filter.type = "peaking";
    filter.frequency.value = hz;
    filter.Q.value = EQ_Q;
    filter.gain.value = settings.eq[i];
    connect(filter);
    return filter;
  });

  const volume = createGain(context, 10 ** (settings.volume / 20));
  end.connect(volume);

  const { level, feedback } = echoLevels(settings.echo);
  const delay = context.createDelay(1);
  delay.delayTime.value = settings.echoTime;
  const echo = createGain(context, level);
  const repeat = createGain(context, feedback);
  end.connect(delay);
  delay.connect(repeat);
  repeat.connect(delay);
  delay.connect(echo);
  echo.connect(volume);

  const room = createRoom(context.sampleRate);
  const buffer = context.createBuffer(1, room.length, context.sampleRate);
  buffer.copyToChannel(room, 0);
  const reverb = new ConvolverNode(context, { buffer, disableNormalization: true });
  const wet = createGain(context, settings.reverb / 100);
  end.connect(reverb);
  reverb.connect(wet);
  wet.connect(volume);

  const toCurve = createGain(context, 1 / LIMITER_INPUT);
  const limiter = context.createWaveShaper();
  limiter.curve = createLimiterCurve();
  volume.connect(toCurve);
  toCurve.connect(limiter);
  limiter.connect(context.destination);

  return {
    input,
    /** Moves to new settings without clicks. */
    update(next) {
      const glide = (param, value) => param.setTargetAtTime(value, context.currentTime, 0.02);
      const levels = echoLevels(next.echo);
      bands.forEach((band, i) => band && glide(band.gain, next.eq[i]));
      glide(volume.gain, 10 ** (next.volume / 20));
      glide(echo.gain, levels.level);
      glide(repeat.gain, levels.feedback);
      glide(delay.delayTime, next.echoTime);
      glide(wet.gain, next.reverb / 100);
    },
  };
}

function createSource(context, samples, sampleRate, extraSeconds = 0) {
  const length = samples.length + Math.ceil(extraSeconds * sampleRate);
  const buffer = context.createBuffer(1, Math.max(1, length), sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  return source;
}

/** The processed clip with equalizer, echo, reverb and volume, as samples. */
export async function renderClip(samples, sampleRate, settings) {
  if (!needsChain(settings) || !samples.length) return samples;
  const length = samples.length + Math.ceil(tailSeconds(settings) * sampleRate);
  const context = new OfflineAudioContext(1, length, sampleRate);
  const source = createSource(context, samples, sampleRate);
  source.connect(createChain(context, settings).input);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}

/**
 * Plays samples from `offset` seconds, through the chain when `settings` are
 * given. `position` is in seconds.
 */
export function playClip({ samples, sampleRate, settings, offset = 0, onEnded }) {
  preparePlayback();
  const context = new AudioContext({ sampleRate });
  const source = createSource(context, samples, sampleRate, settings ? tailSeconds(settings) : 0);
  const chain = settings && createChain(context, settings);
  source.connect(chain ? chain.input : context.destination);
  let done = false;
  const finish = () => {
    if (done) return false;
    done = true;
    context.close();
    return true;
  };
  source.onended = () => finish() && onEnded();
  const startedAt = context.currentTime;
  source.start(0, offset);
  return {
    update: (next) => chain?.update(next),
    get position() {
      return done ? 0 : offset + context.currentTime - startedAt;
    },
    stop() {
      if (done) return;
      source.stop();
      finish();
    },
  };
}

/** Reads an audio file as mono. `source` is bytes in browsers, a path on phones. */
export async function decodeFile(source) {
  const buffer = await decodeAudioData(source, DECODE_RATE);
  const { sampleRate, numberOfChannels } = buffer;
  const length = Math.min(buffer.length, MAX_SECONDS * sampleRate);
  if (!length) throw new Error("The file has no audio");
  const mono = new Float32Array(length);
  for (let c = 0; c < numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) mono[i] += channel[i] / numberOfChannels;
  }
  return {
    samples: toInt16(mono),
    sampleRate,
    seconds: length / sampleRate,
    shortened: buffer.length > length,
  };
}
