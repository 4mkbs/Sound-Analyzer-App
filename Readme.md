# Sound Analyzer

A sound level meter, spectrogram, tuner and distortion meter for the web and
Android. Every measurement runs on the device. No audio is uploaded.

**Live:** https://soundanalyzer.mkbs.dev

| Sound level | Spectrum |
|---|---|
| ![Meter](docs/meter.png) | ![Spectrum](docs/spectrum.png) |

## What it is for

- **Is this room quiet enough?** Compares the average level with WHO guidelines
  for sleeping and studying, and shows NIOSH's daily limit for loud places.
- **Which place is quieter?** Save measurements by name, compare them, export CSV.
- **What is making that noise?** Spectrogram, strongest frequency, 50/60 Hz hum
  warning, and a model that recognises 521 kinds of sound.
- **Music and audio gear.** Tuner, harmonics, THD and SNR.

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
| `lib/` | Measurements, microphone, classifier, recording. `.native.js` files are for phones |
| `hooks/useSound.js` | Owns the microphone and shares its state |
| `component/`, `screens/` | Plots, shared interface parts, and the five screens |

## Development

```bash
npm install          # also copies the WebAssembly files to public/wasm
npm run web          # http://localhost:8081
npm test
npm run build:web
npm run build:android:apk   # needs an Expo account
```

Expo Go does not work, because the app uses native audio libraries.

Made by [4mkbs](https://github.com/4mkbs)
