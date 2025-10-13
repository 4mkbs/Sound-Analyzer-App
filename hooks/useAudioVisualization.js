import React, { useCallback, useEffect, useRef, useState } from "react";
export function useAudioVisualization({
  barCount = 32,
  maxBarHeight = 60,
  minBarHeight = 4,
} = {}) {
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const dataArrayRef = useRef(null);
  const rafRef = useRef(null);

  const [bars, setBars] = useState(
    Array.from({ length: barCount }, () => minBarHeight)
  );

  const stop = useCallback(
    (flatten = false) => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (flatten) {
        setBars(Array.from({ length: barCount }, () => minBarHeight));
      }
      try {
        if (sourceRef.current) {
          sourceRef.current.disconnect();
          sourceRef.current = null;
        }
        if (analyserRef.current) {
          analyserRef.current.disconnect();
          analyserRef.current = null;
        }
        if (audioContextRef.current) {
          audioContextRef.current.close();
          audioContextRef.current = null;
        }
      } catch {}
    },
    [barCount, minBarHeight]
  );

  const start = useCallback(
    (stream) => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
          console.warn("Web Audio API not supported in this browser.");
          return;
        }
        // reset any existing
        stop(false);

        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        sourceRef.current = source;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyserRef.current = analyser;
        source.connect(analyser);

        const bufferLength = analyser.frequencyBinCount; // 128
        const dataArray = new Uint8Array(bufferLength);
        dataArrayRef.current = dataArray;
        const binsPerBar = Math.max(1, Math.floor(bufferLength / barCount));

        const draw = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArrayRef.current);

          const nextBars = new Array(barCount).fill(minBarHeight);
          for (let i = 0; i < barCount; i++) {
            const startIdx = i * binsPerBar;
            const endIdx = Math.min(
              startIdx + binsPerBar,
              dataArrayRef.current.length
            );
            let sum = 0;
            for (let j = startIdx; j < endIdx; j++)
              sum += dataArrayRef.current[j];
            const avg = sum / Math.max(1, endIdx - startIdx);
            const height = Math.max(
              minBarHeight,
              Math.round((avg / 255) * maxBarHeight)
            );
            nextBars[i] = height;
          }
          setBars(nextBars);
          rafRef.current = requestAnimationFrame(draw);
        };

        rafRef.current = requestAnimationFrame(draw);
      } catch (e) {
        console.error("Failed to initialize visualization:", e);
      }
    },
    [barCount, maxBarHeight, minBarHeight, stop]
  );

  useEffect(() => () => stop(false), [stop]);

  return { bars, start, stop };
}