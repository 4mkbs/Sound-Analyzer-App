import AsyncStorage from "@react-native-async-storage/async-storage";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Platform } from "react-native";
import labels from "../assets/yamnet-labels.json";
import { loadClassifier } from "../lib/classifier";
import { createLabelPicker, prepareClip } from "../lib/labels";
import { DEFAULT_OFFSET_DB, startMicrophone } from "../lib/microphone";
import { createRecording } from "../lib/recording";
import { createSoundAnalysis, summarise } from "../lib/soundAnalysis";

const TEXT_INTERVAL = 125; // ms between number updates; plots redraw every frame
const CLASSIFY_INTERVAL = 1000;
const SETTINGS_KEY = "settings";
const SESSIONS_KEY = "sessions";

const SoundContext = createContext(null);
export const useSound = () => useContext(SoundContext);

const store = (key, value) =>
  AsyncStorage.setItem(key, JSON.stringify(value)).catch((error) =>
    console.error(`Could not save ${key}`, error)
  );

function describeError(error) {
  if (error.name === "NotAllowedError" || /permission/i.test(error.message)) {
    return "Microphone access is off. Allow it in your settings, then try again.";
  }
  if (error.name === "NotFoundError") return "No microphone was found.";
  return error.message || "The microphone could not start.";
}

/** Owns the microphone and shares its measurements with every screen. */
export function SoundProvider({ children }) {
  const [status, setStatus] = useState("idle"); // idle | starting | running
  const [error, setError] = useState(null);
  const [reading, setReading] = useState(null); // copy of the analysis state
  const [settings, setSettings] = useState({
    offsetDb: DEFAULT_OFFSET_DB,
    calibrated: false,
  });
  const [sessions, setSessions] = useState([]);
  const [recording, setRecording] = useState(null); // the finished recording
  const [isRecording, setIsRecording] = useState(false);
  const [classifier, setClassifier] = useState({ status: "off", results: [] });

  const analysisRef = useRef(null); // plots read this on every frame
  const recorderRef = useRef(null);
  const stopMicrophoneRef = useRef(null);
  const startedToRecordRef = useRef(false);
  // Changes on every start and stop, so a start that is still waiting for
  // permission can tell that it is no longer wanted
  const attemptRef = useRef(0);

  useEffect(() => {
    AsyncStorage.multiGet([SETTINGS_KEY, SESSIONS_KEY])
      .then(([[, savedSettings], [, savedSessions]]) => {
        if (savedSettings) setSettings(JSON.parse(savedSettings));
        if (savedSessions) setSessions(JSON.parse(savedSessions));
      })
      .catch((e) => console.error("Could not read saved data", e));
  }, []);

  const finishRecording = useCallback(() => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    setIsRecording(false);
    if (recorder?.seconds) {
      setRecording({
        samples: recorder.toSamples(),
        sampleRate: recorder.sampleRate,
        seconds: recorder.seconds,
        title: "Your recording",
        name: `recording-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`,
      });
    }
  }, []);

  const stop = useCallback(async () => {
    attemptRef.current += 1;
    const stopMicrophone = stopMicrophoneRef.current;
    stopMicrophoneRef.current = null;
    finishRecording();
    const state = analysisRef.current?.state;
    if (state?.level) setReading({ ...state });
    setStatus("idle");
    try {
      await stopMicrophone?.();
    } catch (e) {
      console.error("Could not stop the microphone", e);
    }
  }, [finishRecording]);

  const start = useCallback(async () => {
    const attempt = ++attemptRef.current;
    setError(null);
    setReading(null);
    setStatus("starting");
    analysisRef.current = null;

    const onSamples = (samples, sampleRate) => {
      if (attemptRef.current !== attempt) return;
      if (analysisRef.current?.state.sampleRate !== sampleRate) {
        analysisRef.current = createSoundAnalysis(sampleRate);
      }
      analysisRef.current.push(samples);
      if (recorderRef.current && !recorderRef.current.add(samples)) {
        finishRecording();
      }
    };
    const fail = (e) => {
      if (attemptRef.current !== attempt) return;
      console.error("Microphone error", e);
      setError(describeError(e));
      stop();
    };

    try {
      const stopMicrophone = await startMicrophone(onSamples, fail);
      if (attemptRef.current !== attempt) return void stopMicrophone();
      stopMicrophoneRef.current = stopMicrophone;
      setStatus("running");
    } catch (e) {
      fail(e);
    }
  }, [finishRecording, stop]);

  useEffect(() => () => void stopMicrophoneRef.current?.(), []);

  const running = status === "running";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      const state = analysisRef.current?.state;
      if (state?.level) setReading({ ...state });
    }, TEXT_INTERVAL);
    activateKeepAwakeAsync().catch(() => {}); // not available in every browser
    // Phones cut off the microphone in the background
    const subscription = AppState.addEventListener("change", (next) => {
      if (Platform.OS !== "web" && next === "background") stop();
    });
    return () => {
      clearInterval(timer);
      deactivateKeepAwake().catch(() => {});
      subscription.remove();
    };
  }, [running, stop]);

  const classifierOn = classifier.status === "on";
  useEffect(() => {
    if (!running || !classifierOn) return;
    const pick = createLabelPicker(labels);
    let cancelled = false;
    let timer;
    const next = async () => {
      try {
        const clip = analysisRef.current?.getClip();
        const input = clip && prepareClip(clip);
        if (input) {
          const classify = await loadClassifier();
          const results = pick(await classify(input));
          if (!cancelled) setClassifier({ status: "on", results });
        }
      } catch (e) {
        console.error("Could not identify the sound", e);
        if (!cancelled) setClassifier({ status: "error", results: [] });
        return;
      }
      if (!cancelled) timer = setTimeout(next, CLASSIFY_INTERVAL);
    };
    next();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [running, classifierOn]);

  const toggleClassifier = useCallback(async () => {
    if (classifier.status === "on") {
      setClassifier({ status: "off", results: [] });
      return;
    }
    setClassifier({ status: "loading", results: [] });
    try {
      await loadClassifier();
      setClassifier({ status: "on", results: [] });
    } catch (e) {
      console.error("Could not load the sound model", e);
      setClassifier({ status: "error", results: [] });
    }
  }, [classifier.status]);

  const updateSettings = useCallback((next) => {
    setSettings(next);
    store(SETTINGS_KEY, next);
  }, []);
  const updateSessions = useCallback((next) => {
    setSessions(next);
    store(SESSIONS_KEY, next);
  }, []);

  const value = useMemo(
    () => ({
      status,
      running,
      error,
      reading,
      analysisRef,
      start,
      stop,
      ...settings,
      setOffset: (offsetDb) => updateSettings({ offsetDb, calibrated: true }),
      resetCalibration: () =>
        updateSettings({ offsetDb: DEFAULT_OFFSET_DB, calibrated: false }),
      sessions,
      saveSession: (name) => {
        const summary = summarise(analysisRef.current?.state, settings.offsetDb);
        if (!summary) return false;
        const savedAt = Date.now();
        updateSessions([
          { id: String(savedAt), name, savedAt, calibrated: settings.calibrated, ...summary },
          ...sessions,
        ]);
        return true;
      },
      removeSession: (id) => updateSessions(sessions.filter((s) => s.id !== id)),
      recording,
      isRecording,
      startRecording: async () => {
        setRecording(null);
        startedToRecordRef.current = !running;
        if (!running) await start();
        // The microphone may have been refused or stopped meanwhile
        if (!stopMicrophoneRef.current) return;
        const waitForRate = () => {
          const rate = analysisRef.current?.state.sampleRate;
          if (rate) {
            recorderRef.current = createRecording(rate);
            setIsRecording(true);
          } else if (stopMicrophoneRef.current) {
            setTimeout(waitForRate, 20);
          }
        };
        waitForRate();
      },
      // Leaves the microphone on only when it was on before
      finishRecording: () => (startedToRecordRef.current ? stop() : finishRecording()),
      openRecording: setRecording,
      discardRecording: () => setRecording(null),
      recorderRef,
      classifier,
      toggleClassifier,
    }),
    [
      status, running, error, reading, start, stop, settings, updateSettings,
      sessions, updateSessions, recording, isRecording, finishRecording,
      classifier, toggleClassifier,
    ]
  );
  return createElement(SoundContext.Provider, { value }, children);
}
