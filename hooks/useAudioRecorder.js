import React, { useCallback, useEffect, useRef, useState } from "react";
export function useAudioRecorder({ onStart, onStop } = {}) {
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);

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
    } catch (err) {
      console.error("❌ Failed to start recording:", err);
      let errorMessage = "Failed to start recording. ";
      if (err?.name === "NotAllowedError") {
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

  const stopRecording = useCallback(() => {
    console.log("🛑 Stopping recording...");
    const mr = mediaRecorderRef.current;
    if (mr && mr.state === "recording") {
      setStatus("processing");
      mr.stop();
    } else {
      console.log("❌ No active recording to stop");
      setError("No active recording to stop");
      setStatus("error");
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("");
    setAudioSrc(null);
    setError(null);
  }, []);

  useEffect(() => {
    return () => {
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {}
    };
  }, []);

  return { status, audioSrc, error, startRecording, stopRecording, reset };
}