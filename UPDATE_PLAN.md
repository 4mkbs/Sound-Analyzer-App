# Sound Analyzer: update plan

## Resume claims compared with the code

| Claim | Before | On `fix/resume-claims` |
|---|---|---|
| LAF and LAeq metering | Wrong on web: dB-scaled bytes were treated as amplitude | Computed from FFT power, checked against known signals |
| 25 Hz-16 kHz spectrum | Web only; the lowest bands contained no FFT bins | Web only; all bands filled by a longer FFT |
| Android metering | Unweighted level labelled "dBA" | Labelled "dB", with a note that it is unweighted |
| "Sustain 60fps" | Full state update on every frame, never measured | Screen updates limited to 20 per second, still not measured on a phone |

In Chrome, a 1 kHz tone at -23 dBFS reads 71.0 dBA with the default 94 dB offset,
which is the expected value. Browser echo cancellation, noise suppression and
automatic gain are now off, because they change the level being measured.

**Resume wording until milestones 1 and 2 are done:** say the spectrum is on web,
and remove the 60fps claim.

## Limits to be honest about

Phone microphones differ, so readings are estimates until compared with a
reference meter. This is not a certified sound level meter.

## Milestones

| Milestone | Done when |
|---|---|
| 1. Android spectrum | Raw PCM reaches `lib/dsp.js` on Android; LAF, LAeq and spectrum work on a real phone |
| 2. Performance | Frame times recorded on a named phone for 60 seconds, before and after, with the method in the README |
| 3. Replace `expo-av` | It is deprecated; recorder and analyzer use a maintained library |
| 4. Chart | Fixed dB axis with labels. The current one rescales to its own min and max, so steady sound looks noisy |
| 5. Calibration | Offset saved per device; comparison with a reference meter at several levels is documented |
| 6. CI | `npm test` runs before the existing deploy workflow |

For milestone 1, check that the chosen audio library works with the project's Expo
version. It will probably need a development build instead of Expo Go.

After milestone 1, `lib/dsp.js` can be shared with the Noise Map project.
