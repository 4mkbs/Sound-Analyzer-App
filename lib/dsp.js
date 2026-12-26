// Signal maths, kept free of React and audio APIs so it can be unit tested.
//
// Levels are in dBFS, where 0 dBFS is a mean square of 1 (a full-scale sine is
// -3.01 dBFS). Add a calibration offset to show an approximate sound level.

const TAU_FAST = 0.125; // IEC "Fast" time constant, seconds
const SILENCE_ENERGY = 1e-14; // -140 dBFS
const LOBE = 3; // bins on each side of a peak that belong to it (Blackman)
// A sine puts this share of its energy in its strongest bin
const PEAK_BIN_SHARE = 0.42 ** 2 / (0.42 ** 2 + 0.5 ** 2 / 2 + 0.08 ** 2 / 2);

export const dbToEnergy = (db) => Math.pow(10, db / 10);
export const energyToDb = (energy) =>
  10 * Math.log10(Math.max(energy, SILENCE_ENERGY));

/** A-weighting in dB, 0 dB at 1 kHz. */
export function aWeightingDb(f) {
  if (f <= 0) return -Infinity;
  const f2 = f * f;
  const num = 12194 ** 2 * f2 * f2;
  const den =
    (f2 + 20.6 ** 2) *
    Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) *
    (f2 + 12194 ** 2);
  return 20 * Math.log10(num / den) + 2.0;
}

/** A-weighting as an energy factor for every FFT bin. */
export function createBinWeights(fftSize, sampleRate) {
  return Float64Array.from({ length: fftSize / 2 }, (_, i) =>
    dbToEnergy(aWeightingDb((i * sampleRate) / fftSize))
  );
}

/**
 * In-place FFT of `size` complex samples. Swap the two arguments, and divide by
 * `size`, for the inverse.
 */
export function createFft(size) {
  const bits = Math.log2(size);
  const reversed = new Uint32Array(size);
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let i = 0; i < size; i++) {
    reversed[i] = (reversed[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    if (i < size / 2) {
      cos[i] = Math.cos((2 * Math.PI * i) / size);
      sin[i] = Math.sin((2 * Math.PI * i) / size);
    }
  }
  return (re, im) => {
    for (let i = 0; i < size; i++) {
      const j = reversed[i];
      if (i < j) {
        const [r, m] = [re[i], im[i]];
        re[i] = re[j];
        im[i] = im[j];
        re[j] = r;
        im[j] = m;
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let start = 0; start < size; start += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = start + k;
          const b = a + half;
          const wr = cos[k * stride];
          const wi = -sin[k * stride];
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}

/**
 * Blackman-windowed FFT. Returns a function that reads `fftSize` samples and
 * gives the energy in every bin, scaled so that the bins add up to the mean
 * square of the signal. The output array is reused.
 */
export function createSpectrum(fftSize) {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const energy = new Float64Array(fftSize / 2);
  const window = new Float64Array(fftSize);
  const fft = createFft(fftSize);
  let windowPower = 0;
  for (let i = 0; i < fftSize; i++) {
    const phase = (2 * Math.PI * i) / fftSize;
    window[i] = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
    windowPower += window[i] * window[i];
  }
  const scale = 2 / (fftSize * windowPower); // x2: only positive frequencies

  return (samples) => {
    for (let i = 0; i < fftSize; i++) re[i] = samples[i] * window[i];
    im.fill(0);
    fft(re, im);
    for (let k = 0; k < energy.length; k++) {
      energy[k] = scale * (re[k] * re[k] + im[k] * im[k]);
    }
    return energy;
  };
}

/** Level of a sine whose strongest bin has this energy. */
export const peakBinToDb = (energy) => energyToDb(energy / PEAK_BIN_SHARE);

/** Position of a peak between bins, from a parabola through three levels. */
function interpolatePeak(energy, k) {
  if (k <= 0 || k >= energy.length - 1) return k;
  const a = energyToDb(energy[k - 1]);
  const b = energyToDb(energy[k]);
  const c = energyToDb(energy[k + 1]);
  const curve = a - 2 * b + c;
  return curve < 0 ? k + (0.5 * (a - c)) / curve : k;
}

function strongestBin(energy, from, to) {
  let best = Math.max(1, Math.floor(from));
  const end = Math.min(energy.length - 1, Math.ceil(to));
  for (let k = best + 1; k <= end; k++) if (energy[k] > energy[best]) best = k;
  return best;
}

function sumBins(energy, from, to) {
  let sum = 0;
  const end = Math.min(energy.length - 1, to);
  for (let k = Math.max(0, from); k <= end; k++) sum += energy[k];
  return sum;
}

/** Strongest frequency in a range, or null when nothing stands out. */
export function findDominant(energy, sampleRate, fMin = 40, fMax = 16000) {
  const binHz = sampleRate / (energy.length * 2);
  const k = strongestBin(energy, fMin / binHz, fMax / binHz);
  // Compare with the surroundings, one octave wide
  const from = Math.max(1, Math.floor(k / 1.41));
  const to = Math.min(energy.length - 1, Math.max(k + 12, Math.ceil(k * 1.41)));
  const lobe = sumBins(energy, Math.max(from, k - LOBE), k + LOBE);
  const rest = sumBins(energy, from, to) - lobe;
  const width = Math.max(1, to - from - 2 * LOBE);
  const prominenceDb =
    energyToDb(energy[k]) - energyToDb(Math.max(0, rest) / width);
  if (energy[k] < 1e-13 || prominenceDb < 12) return null;
  return { hz: interpolatePeak(energy, k) * binHz, db: peakBinToDb(energy[k]) };
}

/**
 * McLeod pitch method: the first strong peak of the normalised square
 * difference. `clarity` is 1 for a perfectly periodic signal.
 */
export function detectPitch(samples, sampleRate, fMin = 50, fMax = 2500) {
  const n = samples.length;
  const maxLag = Math.min(n >> 1, Math.ceil(sampleRate / fMin) + 1);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i] / n;
  const x = Float32Array.from(samples, (v) => v - mean);

  let power = 0;
  for (let i = 0; i < n; i++) power += 2 * x[i] * x[i];
  if (power / (2 * n) < 1e-12) return null;

  const nsdf = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    if (lag > 0) power -= x[lag - 1] ** 2 + x[n - lag] ** 2;
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
    nsdf[lag] = power > 0 ? (2 * sum) / power : 0;
  }

  // Highest point of every positive stretch after the first zero crossing
  const peaks = [];
  let lag = 1;
  while (lag < maxLag && nsdf[lag] > 0) lag++;
  let best = 0;
  for (; lag < maxLag; lag++) {
    if (nsdf[lag] > 0) {
      if (!best || nsdf[lag] > nsdf[best]) best = lag;
    } else if (best) {
      peaks.push(best);
      best = 0;
    }
  }
  if (best && nsdf[best + 1] < nsdf[best]) peaks.push(best);
  if (!peaks.length) return null;

  const highest = Math.max(...peaks.map((p) => nsdf[p]));
  const p = peaks.find((candidate) => nsdf[candidate] >= 0.9 * highest);
  const [a, b, c] = [nsdf[p - 1], nsdf[p], nsdf[p + 1]];
  const curve = a - 2 * b + c;
  const shift = curve < 0 ? (0.5 * (a - c)) / curve : 0;
  const hz = sampleRate / (p + shift);
  if (hz > fMax || hz < fMin) return null;
  return { hz, clarity: Math.min(1, b - 0.25 * (a - c) * shift) };
}

/**
 * Harmonics, distortion and signal-to-noise ratio of a tone near `f0`.
 * THD compares harmonics 2 to 10 with the fundamental. SNR compares the
 * fundamental with everything that is not a harmonic.
 */
export function analyseHarmonics(energy, sampleRate, f0, count = 10) {
  const binHz = sampleRate / (energy.length * 2);
  if (f0 / binHz < 3 * LOBE) return null;
  const topBin = Math.min(energy.length - 1, Math.floor(20000 / binHz));
  const firstBin = Math.max(1, Math.ceil(20 / binHz));

  let fundamental = f0;
  let excluded = 0;
  let harmonicTotal = 0;
  const found = [];
  for (let n = 1; n <= count; n++) {
    const centre = (n * fundamental) / binHz;
    if (centre + LOBE > topBin) break;
    const reach = n === 1 ? Math.max(2, 0.03 * centre) : 2;
    const k = strongestBin(energy, centre - reach, centre + reach);
    const lobe = sumBins(energy, k - LOBE, k + LOBE);
    if (n === 1) fundamental = interpolatePeak(energy, k) * binHz;

    // Noise beside the peak, so a harmonic is not reported from noise alone
    const gap = Math.min(12, Math.floor(fundamental / binHz / 2));
    const beside =
      sumBins(energy, k - gap, k + gap) - lobe;
    const noise = (Math.max(0, beside) / Math.max(1, 2 * (gap - LOBE))) * (2 * LOBE + 1);
    const level = Math.max(0, lobe - noise);
    found.push({ n, hz: n * fundamental, energy: lobe > 4 * noise ? level : 0 });
    excluded += 2 * LOBE + 1;
    harmonicTotal += lobe;
  }
  if (!found.length || !found[0].energy) return null;

  const base = found[0].energy;
  const distortion = found.slice(1).reduce((sum, h) => sum + h.energy, 0);
  const bins = topBin - firstBin + 1;
  const noise =
    (Math.max(0, sumBins(energy, firstBin, topBin) - harmonicTotal) * bins) /
    Math.max(1, bins - excluded);
  return {
    f0: fundamental,
    harmonics: found.map(({ n, hz, energy: e }) => ({
      n,
      hz,
      relativeDb: e ? energyToDb(e / base) : null,
    })),
    thdPercent: 100 * Math.sqrt(distortion / base),
    snrDb: energyToDb(base) - energyToDb(noise),
  };
}

/** 50 or 60 when mains hum stands out at two or more multiples, else null. */
export function detectHum(energy, sampleRate) {
  const binHz = sampleRate / (energy.length * 2);
  for (const mains of [50, 60]) {
    let hits = 0;
    for (let n = 1; n <= 4; n++) {
      const centre = (n * mains) / binHz;
      const k = strongestBin(energy, centre - 1, centre + 1);
      const lobe = sumBins(energy, k - LOBE, k + LOBE) / (2 * LOBE + 1);
      const around =
        (sumBins(energy, k - 8, k + 8) - lobe * (2 * LOBE + 1)) / 10;
      const offCentre = Math.abs(interpolatePeak(energy, k) * binHz - n * mains);
      if (lobe > 1e-13 && lobe > 10 * around && offCentre < 0.8) hits++;
    }
    if (hits >= 2) return mains;
  }
  return null;
}

/** 0 for a pure tone, near 1 for even noise. */
export function spectralFlatness(energy, sampleRate, fMin = 100, fMax = 8000) {
  const binHz = sampleRate / (energy.length * 2);
  const from = Math.ceil(fMin / binHz);
  const to = Math.min(energy.length - 1, Math.floor(fMax / binHz));
  let logs = 0;
  let sum = 0;
  for (let k = from; k <= to; k++) {
    const e = energy[k] + 1e-20;
    logs += Math.log(e);
    sum += e;
  }
  const n = to - from + 1;
  return Math.exp(logs / n) / (sum / n);
}

/** Time-domain values: RMS and peak in dBFS, crest factor, crossings per second. */
export function measureWaveform(samples, sampleRate) {
  let sum = 0;
  let peak = 0;
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i] / samples.length;
  let crossings = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
    peak = Math.max(peak, Math.abs(samples[i]));
    if (i && samples[i] >= mean !== samples[i - 1] >= mean) crossings++;
  }
  const rmsDb = energyToDb(sum / samples.length);
  const peakDb = energyToDb(peak * peak);
  return {
    rmsDb,
    peakDb,
    crestDb: peakDb - rmsDb,
    zeroCrossingRate: (crossings * sampleRate) / samples.length,
    clipping: peak >= 0.99,
  };
}

const NOTES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/** Nearest note with A4 = 440 Hz, and the distance to it in cents. */
export function toNote(hz) {
  const midi = 69 + 12 * Math.log2(hz / 440);
  const nearest = Math.round(midi);
  return {
    name: NOTES[((nearest % 12) + 12) % 12],
    octave: Math.floor(nearest / 12) - 1,
    cents: Math.round((midi - nearest) * 100),
  };
}

/** Fast level, running average, minimum, maximum and percentiles of a session. */
export function createLevelMeter() {
  const LOWEST = -140;
  const STEP = 0.5;
  const histogram = new Uint32Array(320);
  let count = 0;
  let fastEnergy = null;
  let totalEnergy = 0;
  let time = 0;
  let min = Infinity;
  let max = -Infinity;

  return {
    add(energy, dt) {
      // Start at the first level, or the minimum would show the ramp up
      fastEnergy =
        fastEnergy === null
          ? energy
          : fastEnergy + (1 - Math.exp(-dt / TAU_FAST)) * (energy - fastEnergy);
      totalEnergy += energy * dt;
      time += dt;
      const fast = energyToDb(fastEnergy);
      min = Math.min(min, fast);
      max = Math.max(max, fast);
      const slot = Math.round((fast - LOWEST) / STEP);
      histogram[Math.min(histogram.length - 1, Math.max(0, slot))]++;
      count++;
      return { fast, average: energyToDb(totalEnergy / time), min, max, time };
    },
    /** Level exceeded for `percent` of the time. 90 is the usual background. */
    exceeded(percent) {
      let left = (count * percent) / 100;
      for (let i = histogram.length - 1; i >= 0; i--) {
        left -= histogram[i];
        if (left <= 0) return LOWEST + i * STEP;
      }
      return LOWEST;
    },
  };
}

/** Converts a stream to another, lower rate, with a low-pass filter first. */
export function createResampler(fromRate, toRate) {
  const step = fromRate / toRate;
  // Fourth-order Butterworth low-pass as two biquads
  const w = (2 * Math.PI * 0.42 * toRate) / fromRate;
  const sections = [0.5412, 1.3066].map((q) => {
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b1 = (1 - Math.cos(w)) / a0;
    return { b1, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0, z1: 0, z2: 0 };
  });
  let previous = 0;
  let position = 0; // of the next output, counted from `previous`

  return (samples, emit) => {
    for (let i = 0; i < samples.length; i++) {
      let x = samples[i];
      for (const s of sections) {
        const y = (s.b1 / 2) * x + s.z1;
        s.z1 = s.b1 * x - s.a1 * y + s.z2;
        s.z2 = (s.b1 / 2) * x - s.a2 * y;
        x = y;
      }
      while (position < 1) {
        emit(previous + (x - previous) * position);
        position += step;
      }
      position -= 1;
      previous = x;
    }
  };
}
