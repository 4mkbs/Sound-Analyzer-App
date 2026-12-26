import {
  createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { AppState, Platform } from "react-native";
import { CANCELLED } from "../lib/effects";
import { encodeWav, toInt16 } from "../lib/recording";
import { shareFile } from "../lib/shareFile";
import { cutClip, defaultSettings, isEdited, measureClip, processClip, processKey } from "../lib/studio";
import { playClip, renderClip } from "../lib/studioAudio";
import { useSound } from "./useSound";

const WAIT_MS = 250; // after the last change, before processing again

const StudioContext = createContext(null);
export const useStudio = () => useContext(StudioContext);

/** Edits the current recording or opened file, and plays it. */
export function StudioProvider({ children }) {
  const { recording: clip, running, stop: stopMicrophone } = useSound();
  const [settings, setSettings] = useState(null);
  const [before, setBefore] = useState(null); // { samples, measured }
  const [after, setAfter] = useState(null); // { processed, samples, measured }
  const [progress, setProgress] = useState(null); // 0 to 1 while busy
  const [error, setError] = useState(null);
  const [showAfter, setShowAfter] = useState(true);
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef(null);
  const cacheRef = useRef({});
  const processedRef = useRef(null);

  const stop = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current = null;
    setPlaying(false);
  }, []);

  useEffect(() => {
    stop();
    cacheRef.current = {};
    processedRef.current = null;
    setBefore(null);
    setAfter(null);
    setProgress(null);
    setError(null);
    setShowAfter(true);
    setSettings(clip && defaultSettings(clip.seconds));
  }, [clip, stop]);
  useEffect(() => () => playerRef.current?.stop(), []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (Platform.OS !== "web" && next === "background") stop();
    });
    return () => subscription.remove();
  }, [stop]);

  const { from, to } = settings ?? {};
  useEffect(() => {
    if (!clip || to === undefined) return;
    const timer = setTimeout(() => {
      const samples = cutClip(clip, { from, to });
      setBefore({ samples, measured: measureClip(samples, clip.sampleRate) });
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [clip, from, to]);

  useEffect(() => {
    if (!clip || !settings) return;
    const job = {
      cancelled: false,
      onProgress: (share) => !job.cancelled && setProgress(share),
    };
    setProgress(0);
    const run = async () => {
      try {
        const key = processKey(settings);
        if (processedRef.current?.key !== key) {
          const samples = await processClip(clip, settings, cacheRef.current, job);
          if (job.cancelled) return;
          processedRef.current = { key, samples };
        }
        const processed = processedRef.current.samples;
        const samples = await renderClip(processed, clip.sampleRate, settings);
        if (job.cancelled) return;
        setAfter({ processed, samples, measured: measureClip(samples, clip.sampleRate) });
        setError(null);
        setProgress(null);
      } catch (e) {
        if (e === CANCELLED || job.cancelled) return;
        console.error("Could not process the sound", e);
        setError("This sound could not be processed. Try a shorter part.");
        setProgress(null);
      }
    };
    const timer = setTimeout(run, WAIT_MS);
    return () => {
      job.cancelled = true;
      clearTimeout(timer);
    };
  }, [clip, settings]);

  // Equalizer, echo, reverb and volume change while the sound plays
  useEffect(() => {
    if (settings) playerRef.current?.update(settings);
  }, [settings]);

  const start = useCallback(
    (share) => {
      const samples = showAfter ? after.processed : before.samples;
      playerRef.current?.stop();
      const seconds = samples.length / clip.sampleRate;
      const player = playClip({
        samples,
        sampleRate: clip.sampleRate,
        settings: showAfter ? settings : null,
        offset: share < 1 ? share * seconds : 0,
        onEnded: () => playerRef.current === player && stop(),
      });
      player.seconds = seconds;
      playerRef.current = player;
      setPlaying(true);
    },
    [after, before, clip, settings, showAfter, stop]
  );
  // The plot shows the echo and reverb that ring on after the clip
  const shown = showAfter ? after : before;
  const shownSeconds = shown && shown.samples.length / clip?.sampleRate;
  const getPosition = useCallback(
    () => Math.min(1, (playerRef.current?.position ?? 0) / shownSeconds),
    [shownSeconds]
  );

  // Continue at the same place when the sound behind the button changes
  const source = showAfter ? after?.processed : before?.samples;
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const player = playerRef.current;
    if (player && source) startRef.current(player.position / player.seconds);
  }, [source]);

  const value = useMemo(() => {
    const edited = Boolean(clip && settings && isEdited(settings, clip.seconds));
    return {
      clip,
      settings,
      change: (part) => setSettings((now) => ({ ...now, ...part })),
      reset: () => setSettings(defaultSettings(clip.seconds)),
      edited,
      before,
      after,
      progress,
      error,
      showAfter,
      setShowAfter,
      playing,
      canPlay: Boolean(source),
      getPosition,
      play: async () => {
        // Otherwise the microphone would measure the speaker
        if (running) await stopMicrophone();
        startRef.current(0);
      },
      stop,
      save: async () => {
        const name = (clip.name ?? "recording").replace(/[\\/:*?"<>|]/g, "-");
        try {
          await shareFile(
            `${name}${edited ? "-edited" : ""}.wav`,
            encodeWav(toInt16(after.samples), clip.sampleRate),
            "audio/wav"
          );
          setError(null);
        } catch (e) {
          console.error("Could not save the sound", e);
          setError("The file could not be saved.");
        }
      },
    };
  }, [
    clip, settings, before, after, progress, error, showAfter, playing, source, getPosition,
    running, stopMicrophone, stop,
  ]);
  return createElement(StudioContext.Provider, { value }, children);
}
