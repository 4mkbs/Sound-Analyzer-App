import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Audio } from "expo-av";

export function useAudioRecorder({ onStart, onStop } = {}) {
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const expoRecordingRef = useRef(null);

  const [status, setStatus] = useState("ready");
  const [audioSrc, setAudioSrc] = useState(null);
  const [error, setError] = useState(null);

  // Revoke previous blob URL when replaced
  useEffect(() => {
    return () => {
      if (audioSrc && audioSrc.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(audioSrc);
        } catch {}
      }
    };
  }, [audioSrc]);

  const startRecording = useCallback(async () => {
    try {
      console.log("🎤 Starting recording...");
      setStatus("requesting");
      setError(null);
      setAudioSrc(null);

      // Platform-specific recording
      if (Platform.OS === "web") {
        // Web: use MediaRecorder API
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            sampleRate: 44100,
          },
        });
        streamRef.current = stream;
        console.log("✅ Microphone access granted");

        if (onStart) onStart(stream);

        const mr = new MediaRecorder(stream, {
          mimeType: "audio/webm;codecs=opus",
        });
        mediaRecorderRef.current = mr;
        chunksRef.current = [];

        mr.ondataavailable = (e) => {
          if (e.data.size > 0) {
            chunksRef.current.push(e.data);
            console.log("📊 Recording data chunk:", e.data.size, "bytes");
          }
        };

        mr.onstop = () => {
          console.log("⏹️ Recording stopped, creating blob...");
          if (onStop) onStop();
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          console.log("✅ Audio blob created:", blob.size, "bytes");

          if (blob.size > 0) {
            const audioUrl = URL.createObjectURL(blob);
            setAudioSrc(audioUrl);
            setStatus("stopped");
            setError(null);
          } else {
            setError("Recording failed - no audio data captured");
            setStatus("error");
          }

          try {
            streamRef.current?.getTracks().forEach((t) => t.stop());
          } catch {}
        };

        mr.onerror = (event) => {
          console.error("❌ MediaRecorder error:", event.error);
          setError(
            `Recording error: ${event.error?.message || event.message || event}`
          );
          setStatus("error");
        };

        mr.start(1000);
        setStatus("recording");
        console.log("🔴 Recording started successfully");
      } else {
        // Native (Android/iOS): use Expo AV
        console.log("📱 Using Expo AV for native platform");
        
        const { status: permissionStatus } = await Audio.requestPermissionsAsync();
        if (permissionStatus !== "granted") {
          throw new Error("Microphone permission denied");
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });

        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );
        expoRecordingRef.current = recording;
        console.log("✅ Recording started with Expo AV");

        if (onStart) onStart(null); // No stream object on mobile

        setStatus("recording");
      }
    } catch (err) {
      console.error("❌ Failed to start recording:", err);
      let errorMessage = "Failed to start recording. ";
      if (err?.name === "NotAllowedError" || err?.message?.includes("permission")) {
        errorMessage =
          "Microphone permission denied. Please allow microphone access.";
      } else if (err?.name === "NotFoundError") {
        errorMessage = "No microphone found. Please connect a microphone.";
      } else if (err?.name === "NotSupportedError") {
        errorMessage = "Audio recording not supported in this browser.";
      } else {
        errorMessage += err?.message || String(err);
      }
      setError(errorMessage);
      setStatus("error");
    }
  }, [onStart, onStop]);

  const stopRecording = useCallback(async () => {
    console.log("🛑 Stopping recording...");
    setStatus("processing");

    try {
      if (Platform.OS === "web") {
        const mr = mediaRecorderRef.current;
        if (mr && mr.state === "recording") {
          mr.stop();
        } else {
          console.log("❌ No active recording to stop");
          setError("No active recording to stop");
          setStatus("error");
        }
      } else {
        // Native platform
        const recording = expoRecordingRef.current;
        if (recording) {
          await recording.stopAndUnloadAsync();
          const uri = recording.getURI();
          console.log("✅ Recording saved to:", uri);
          
          if (onStop) onStop();
          
          setAudioSrc(uri);
          setStatus("stopped");
          expoRecordingRef.current = null;
        } else {
          console.log("❌ No active recording to stop");
          setError("No active recording to stop");
          setStatus("error");
        }
      }
    } catch (err) {
      console.error("❌ Failed to stop recording:", err);
      setError(`Failed to stop recording: ${err?.message || String(err)}`);
      setStatus("error");
    }
  }, [onStop]);

  const reset = useCallback(() => {
    setStatus("ready");
    setAudioSrc(null);
    setError(null);
  }, []);

  useEffect(() => {
    return () => {
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        if (expoRecordingRef.current) {
          expoRecordingRef.current.stopAndUnloadAsync();
        }
      } catch {}
    };
  }, []);

  return { status, audioSrc, error, startRecording, stopRecording, reset };
}