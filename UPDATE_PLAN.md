# Sound Analyzer: update plan

## Resume claims compared with the code

| Claim | Before | On `fix/resume-claims` |
|---|---|---|
| LAF and LAeq metering | Wrong on web: dB-scaled bytes were treated as amplitude | Computed from FFT power, checked against known signals |
| 25 Hz-16 kHz spectrum | Web only; the lowest bands contained no FFT bins | Web and Android; every band has FFT bins. **Not yet tried on a phone** |
| Android metering | Unweighted level labelled "dBA" | LAF and LAeq from raw microphone samples, same maths as web. **Not yet tried on a phone** |
| "Sustain 60fps" | Full state update on every frame, never measured | Screen updates limited to 20 per second, still not measured on a phone |

In Chrome, a 1 kHz tone at -23 dBFS reads 71.0 dBA with the default 94 dB offset,
which is the expected value. Browser echo cancellation, noise suppression and
automatic gain are now off, because they change the level being measured.

**Resume wording:** claim the Android spectrum only after milestone 1, and leave
out 60fps until milestone 2.

## Limits to be honest about

Phone microphones differ, so readings are estimates until compared with a
reference meter. This is not a certified sound level meter.

## How Android works now

`react-native-audio-api` delivers raw samples, and `createPcmAnalyser` in
`lib/dsp.js` turns them into the same data the browser gives on web. The app asks
for the `unprocessed` microphone source; how well a phone honours that varies.

The analyzer no longer works in Expo Go, because the library is native code. Use a
development build or an APK.

## Milestones

| Milestone | Done when |
|---|---|
| 1. Phone check | On a real phone: permission, start, stop, leaving the screen, and a 1 kHz tone that peaks in the 1 kHz band |
| 2. Performance | Frame times recorded on a named phone for 60 seconds, with the method in the README |
| 3. Replace `expo-av` | Still used by the recorder, and deprecated |
| 4. Calibration | Offset saved per device; comparison with a reference meter at several levels is documented |
| 5. CI | `npm test` runs before the existing deploy workflow |

`lib/dsp.js` can now be shared with the Noise Map project.
