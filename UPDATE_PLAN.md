# Sound Analyzer: update plan

## Resume claims compared with the code

| Claim | Status on `fix/resume-claims` |
|---|---|
| LAF and LAeq metering | Done, checked against known signals |
| 25 Hz-16 kHz spectrum | Done. Web tested in Chrome, **Android not yet tried on a phone** |
| 60fps | Chrome on Intel UHD 620: median frame 16.7 ms, 95th percentile 16.8 ms on the Spectrum screen, over 180 frames. **Not measured on a phone** |

Claim Android features and 60fps on Android only after milestone 1.

## Decisions

- **One analysis engine for both platforms.** It reads raw samples, so the browser
  and the phone cannot disagree.
- **LiteRT.js instead of MediaPipe** on web. MediaPipe sends usage metrics to
  Google and needs user consent for that.
- **Default offset 130 dB on Android.** Android asks for 94 dB SPL to be recorded
  at -36 dBFS from the unprocessed source. Browsers give no such number, so 94 dB
  there is only a guess.
- **Daytime sky design.** White glass cards over a sky with slowly drifting clouds,
  which stand still when the device asks for reduced motion. Phones skip the card
  blur to keep the plots fast. The spectrogram runs from pale to deep blue with
  evenly falling brightness, and the low, mid and high colours were checked for
  contrast and colour blindness.

## Milestones

| Milestone | Done when |
|---|---|
| 1. Phone check | On a real phone: permission, start, stop, background, recording, playback, sound identification, and frame times for 60 seconds |
| 2. Real sounds | Sound identification tried on at least 50 own recordings, with the results in the README |
| 3. Accuracy | Compared with a reference meter at several levels |
| 4. Store release | Privacy policy, store texts, signed build |

`lib/dsp.js` and `lib/soundAnalysis.js` can be shared with the Noise Map project.
