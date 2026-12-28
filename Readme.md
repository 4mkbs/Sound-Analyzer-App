# Sound Analyzer

A sound level meter, spectrogram, tuner and sound editor for the web and
Android. Everything runs on the device. No audio is uploaded.

**Live:** https://soundanalyzer.mkbs.dev · **Download:** [Android, Windows, macOS, Linux](https://github.com/4mkbs/Sound-Analyzer-App/releases/latest)

| Sound level | Spectrum | Studio |
|---|---|---|
| ![Meter](docs/meter.png) | ![Spectrum](docs/spectrum.png) | ![Studio](docs/studio.png) |

## What it is for

- **Is this room quiet enough?** Compares the average level with WHO guidelines
  for sleeping and studying, and shows NIOSH's daily limit for loud places.
- **Which place is quieter?** Save measurements by name, compare them, export CSV.
- **What is making that noise?** Spectrogram, strongest frequency, 50/60 Hz hum
  warning, and a model that recognises 521 kinds of sound.
- **Music and audio gear.** Tuner for guitar, ukulele and violin, tone and noise
  generator, harmonics, THD and SNR.
- **Improve a recording.** Record or open a file, trim it, remove noise, use the
  equalizer and effects, compare before and after, and save it as WAV.
- **Show the result.** PDF report of the saved measurements.

## Measurements

| Measurement | How |
|---|---|
| Level, min, max, average | A-weighted, Fast (125 ms), LAeq as an energy average |
| Background | Level exceeded 90% of the time (L90) |
| Loud moments | A rise of 12 dB above the recent quiet level |
| Spectrum, spectrogram | 4096-point FFT with Blackman window, 25 Hz to 16 kHz |
| Strongest frequency | Interpolated FFT peak at least 12 dB above its surroundings |
| Pitch | McLeod pitch method, 50 to 2500 Hz |
| Harmonics, THD, SNR | 16384-point FFT, harmonics 2 to 10 |
| RMS, peak, crest factor, zero crossings | Time domain |
| Kind of sound | [YAMNet](https://ai.google.dev/edge/mediapipe/solutions/audio/audio_classifier) (Apache 2.0), on the device |

The web and Android versions share this code (`lib/dsp.js`, `lib/soundAnalysis.js`).
Tests compare it with signals whose exact level, pitch, THD and SNR are known.

## Studio

| Tool | How |
|---|---|
| Equalizer | Ten peaking filters, one octave apart, 31 Hz to 16 kHz, ±12 dB |
| Noise removal | Wiener filter with the decision-directed method of Ephraim and Malah. The noise is estimated from the quietest frames |
| Speed | WSOLA, which keeps the pitch |
| Pitch | WSOLA followed by windowed-sinc resampling, which keeps the length |
| Robot voice | Removes the phase of every frame, which gives one fixed pitch |
| Echo, reverb | Feedback delay, and convolution with a synthetic room |
| Limiter | Leaves samples up to 0.9 alone and bends louder ones, so nothing clips |

Playback and export use the same audio graph, so the saved file is what you
heard. An untouched clip is saved bit for bit. Up to 5 minutes can be edited at
a time.

## Accuracy

Microphones differ by many dB, so levels are **estimates** until you calibrate
against a sound level meter. This app is not a certified instrument. THD and SNR
include the speaker and the microphone, so they suit comparisons, not datasheets.

## Structure

```
microphone ─ raw samples ─► lib/soundAnalysis.js ─► state
   │                                                  ├─► plots, every frame (Skia)
   └─► recording (WAV)                                └─► numbers, 8 times a second (React)
```

| Folder | Contents |
|---|---|
| `lib/` | Measurements, effects, microphone, classifier, files. `.native.js` files are for phones |
| `hooks/useSound.js` | Owns the microphone and shares its state |
| `hooks/useStudio.js` | Edits and plays the current clip |
| `component/`, `screens/` | Plots, shared interface parts, and the five screens |

## Development

```bash
npm install          # also copies the WebAssembly files to public/wasm
npm run web          # http://localhost:8081
npm test
npm run build:web
```

### Releases

Change `version` in `app.json` and push to `main`. GitHub Actions then builds the
Android, iOS, Windows, macOS and Linux apps, starts each one in a test, and
publishes a release when all of them work. The desktop apps are the web build in
Electron (`desktop/`). iOS files are not signed, because that needs a paid Apple
account.

Expo Go does not work, because the app uses native audio libraries.

Made by [4mkbs](https://github.com/4mkbs)
