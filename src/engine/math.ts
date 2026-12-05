/**
 * Stochastic & Numerical Computation Core
 * Deterministic PRNG (Mulberry32) + statistical distributions + quantile analytics.
 */

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleUniform(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

export function sampleNormal(rng: () => number, mean: number, stdDev: number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z0 * stdDev;
}

export function sampleTriangular(
  rng: () => number,
  min: number,
  mode: number,
  max: number
): number {
  if (max <= min) return min;
  const clampedMode = Math.min(max, Math.max(min, mode));
  const f = (clampedMode - min) / (max - min);
  const u = rng();
  if (u < f) {
    return min + Math.sqrt(u * (max - min) * (clampedMode - min));
  }
  return max - Math.sqrt((1 - u) * (max - min) * (max - clampedMode));
}

/**
 * Beta sampling via Cheng's / Johnk's / Gamma sum method for PERT-Beta distribution.
 */
function sampleGamma(rng: () => number, alpha: number): number {
  if (alpha < 1) {
    const u = Math.max(1e-12, rng());
    return sampleGamma(rng, alpha + 1) * Math.pow(u, 1 / alpha);
  }
  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    let x = 0;
    let v = 0;
    do {
      x = sampleNormal(rng, 0, 1);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
      return d * v;
    }
  }
}

export function samplePert(
  rng: () => number,
  min: number,
  mode: number,
  max: number,
  lambda = 4
): number {
  if (max <= min) return min;
  const clampedMode = Math.min(max, Math.max(min, mode));
  const alpha = 1 + lambda * ((clampedMode - min) / (max - min));
  const beta = 1 + lambda * ((max - clampedMode) / (max - min));
  const g1 = sampleGamma(rng, alpha);
  const g2 = sampleGamma(rng, beta);
  const b = g1 / (g1 + g2);
  return min + b * (max - min);
}

export function quantile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = p * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function variance(values: number[], avg?: number): number {
  if (values.length <= 1) return 0;
  const m = avg ?? mean(values);
  let ss = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - m;
    ss += d * d;
  }
  return ss / (values.length - 1);
}

export function stdDev(values: number[], avg?: number): number {
  return Math.sqrt(variance(values, avg));
}

export function cvarBottom10(sortedAsc: number[]): number {
  if (sortedAsc.length === 0) return 0;
  const cutoff = Math.max(1, Math.floor(sortedAsc.length * 0.1));
  let sum = 0;
  for (let i = 0; i < cutoff; i++) sum += sortedAsc[i];
  return sum / cutoff;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}
