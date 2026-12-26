import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Segments, Slider, Toggle } from "../component/controls";
import { WaveformPlot } from "../component/plots";
import { ClipWave, CompareSpectrum, Equalizer } from "../component/studioPlots";
import { Button, Card, Screen, Stats, StatusLabel } from "../component/ui";
import { useSound } from "../hooks/useSound";
import { useStudio } from "../hooks/useStudio";
import { formatTime } from "../lib/levels";
import { openAudio } from "../lib/openAudio";
import { MAX_SECONDS } from "../lib/recording";
import { EQ_PRESETS, MAX_EDIT_SECONDS, measureClip, NOISE_DEPTH_DB } from "../lib/studio";
import { type } from "../lib/theme";

function OpenButton() {
  const { openRecording } = useSound();
  const [state, setState] = useState("idle"); // idle | busy | error
  const open = async () => {
    try {
      const clip = await openAudio();
      if (clip) openRecording(clip);
      setState("idle");
    } catch (e) {
      console.error("Could not open the file", e);
      setState("error");
    }
  };
  return (
    <>
      <Button icon="folder-open-outline" label="Open an audio file" onPress={open} />
      {state === "error" ? (
        <StatusLabel status="serious">This file could not be read. Try a WAV, MP3 or M4A file.</StatusLabel>
      ) : null}
    </>
  );
}

function Recorder() {
  const {
    running, status, analysisRef, reading, recorderRef, isRecording, startRecording, finishRecording,
  } = useSound();
  return (
    <Screen
      title="Studio"
      left={
        <Card
          title={isRecording ? "Recording" : "Record a sound"}
          value={isRecording && reading ? formatTime(recorderRef.current?.seconds ?? 0) : null}
          note={`Uncompressed, without voice processing, up to ${MAX_SECONDS / 60} minutes.`}
        >
          <WaveformPlot analysisRef={analysisRef} active={running} height={160} />
          {isRecording ? (
            <Button icon="stop" label="Finish recording" onPress={finishRecording} />
          ) : (
            <Button icon="ellipse" label="Record" tone="record" disabled={status === "starting"} onPress={startRecording} />
          )}
        </Card>
      }
      right={
        isRecording ? null : (
          <Card
            title="Edit a file"
            note="Then trim it, remove noise, use the equalizer and effects, compare before and after, and save it. Files stay on this device."
          >
            <OpenButton />
          </Card>
        )
      }
    />
  );
}

function ClipCard() {
  const { discardRecording } = useSound();
  const { clip, settings, change, before, after, showAfter, playing, getPosition, progress, error, save } = useStudio();
  const whole = useMemo(
    () => measureClip(Float32Array.from(clip.samples, (v) => v / 32768), clip.sampleRate).envelope,
    [clip]
  );
  const shown = showAfter ? after : before;
  const { measured } = shown ?? {};
  return (
    <Card title={clip.title ?? clip.name} value={formatTime(clip.seconds)}>
      <ClipWave
        whole={whole}
        part={measured?.envelope}
        partIsEdited={showAfter}
        from={settings.from}
        to={settings.to}
        seconds={clip.seconds}
        onTrim={change}
        playing={playing}
        getPosition={getPosition}
      />
      <Stats
        items={[
          { label: "Length", value: measured && measured.seconds.toFixed(1), unit: "s" },
          { label: "Average level", value: measured?.rmsDb.toFixed(1), unit: "dBFS" },
          { label: "Peak", value: measured?.peakDb.toFixed(1), unit: "dBFS" },
        ]}
      />
      <View style={styles.pair}>
        <View style={styles.half}>
          <Toggle label="Fade in" value={settings.fadeIn} onChange={(fadeIn) => change({ fadeIn })} />
        </View>
        <View style={styles.half}>
          <Toggle label="Fade out" value={settings.fadeOut} onChange={(fadeOut) => change({ fadeOut })} />
        </View>
      </View>
      {error ? <StatusLabel status="serious">{error}</StatusLabel> : null}
      {clip.shortened ? (
        <Text style={type.small}>Only the first {MAX_SECONDS / 60} minutes of this file were opened.</Text>
      ) : null}
      {clip.seconds > MAX_EDIT_SECONDS ? (
        <Text style={type.small}>Up to {MAX_EDIT_SECONDS / 60} minutes can be edited at a time. Move the handles to choose the part.</Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          icon="download-outline"
          label={progress === null ? "Save WAV" : `Working ${Math.round(progress * 100)}%`}
          tone="button"
          disabled={progress !== null || !after}
          onPress={save}
        />
        <Button icon="trash-outline" label="Discard" onPress={discardRecording} />
      </View>
    </Card>
  );
}

const samePreset = (eq) =>
  Object.keys(EQ_PRESETS).find((name) => EQ_PRESETS[name].every((gain, i) => gain === eq[i]));

function Editor() {
  const { clip, settings, change, reset, edited, before, after } = useStudio();
  const percent = (key, label) => (
    <Slider
      label={label} text={settings[key] ? `${settings[key]}%` : "Off"} value={settings[key]}
      min={0} max={100} step={5} onChange={(value) => change({ [key]: value })}
    />
  );
  return (
    <Screen
      title="Studio"
      left={
        <>
          <ClipCard />
          <Card title="Equalizer" value="dB">
            <Segments
              label="Equalizer preset" options={Object.keys(EQ_PRESETS)} value={samePreset(settings.eq)}
              onChange={(name) => change({ eq: EQ_PRESETS[name] })}
            />
            <Equalizer gains={settings.eq} sampleRate={clip.sampleRate} onChange={(eq) => change({ eq })} />
          </Card>
        </>
      }
      right={
        <>
          <Card title="Clean up" note="Noise removal lowers steady sounds such as a fan. A held note is steady too, so leave it off for music.">
            <Text style={type.soft}>Remove noise</Text>
            <Segments
              label="Remove noise" options={Object.keys(NOISE_DEPTH_DB)} value={settings.noise}
              onChange={(noise) => change({ noise })}
            />
            <Slider
              label="Volume" text={`${settings.volume > 0 ? "+" : ""}${settings.volume} dB`} value={settings.volume}
              min={-24} max={24} step={1} onChange={(volume) => change({ volume })}
            />
          </Card>
          <Card title="Effects">
            {percent("echo", "Echo")}
            {settings.echo ? (
              <Slider
                label="Echo delay" text={`${settings.echoTime.toFixed(2)} s`} value={settings.echoTime}
                min={0.05} max={1} step={0.05} onChange={(echoTime) => change({ echoTime })}
              />
            ) : null}
            {percent("reverb", "Reverb")}
            <Slider
              label="Speed" text={`${settings.speed.toFixed(2)}×`} value={settings.speed} origin={1}
              min={0.5} max={2} step={0.05} onChange={(speed) => change({ speed })}
            />
            <Slider
              label="Pitch"
              text={settings.pitch ? `${settings.pitch > 0 ? "+" : ""}${settings.pitch} semitone${Math.abs(settings.pitch) === 1 ? "" : "s"}` : "Original"}
              value={settings.pitch} min={-12} max={12} step={1} onChange={(pitch) => change({ pitch })}
            />
            <Toggle label="Robot voice" value={settings.robot} onChange={(robot) => change({ robot })} />
            <Button icon="refresh" label="Undo all changes" disabled={!edited} onPress={reset} />
          </Card>
          <Card title="Before and after" note="Average loudness of each frequency in the selected part.">
            <CompareSpectrum before={before?.measured} after={after?.measured} />
          </Card>
        </>
      }
    />
  );
}

export default function StudioScreen() {
  const { clip, settings } = useStudio();
  return clip && settings ? <Editor /> : <Recorder />;
}

/** Play and compare, in the bottom bar so it stays next to every slider. */
export function StudioBar() {
  const { playing, play, stop, canPlay, showAfter, setShowAfter } = useStudio();
  return (
    <View style={styles.bar}>
      <View style={styles.half}>
        <Segments
          label="Version to play" options={["Before", "After"]} value={showAfter ? "After" : "Before"}
          onChange={(option) => setShowAfter(option === "After")}
        />
      </View>
      <View style={styles.half}>
        {playing ? (
          <Button icon="stop" label="Stop playing" onPress={stop} />
        ) : (
          <Button icon="play" label="Play" tone="button" disabled={!canPlay} onPress={play} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  pair: { flexDirection: "row", gap: 24 },
  half: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
});
