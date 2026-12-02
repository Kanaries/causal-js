/** Dense row-major workspace for the linear NOTEARS objective. */
type Matrix = Float64Array;

function multiply(a: Matrix, b: Matrix, d: number): Matrix {
  const out = new Float64Array(d * d);
  for (let i = 0; i < d; i++) {
    for (let k = 0; k < d; k++) {
      const coeff = a[i * d + k]!;
      if (coeff === 0) continue;
      for (let j = 0; j < d; j++) out[i * d + j]! += coeff * b[k * d + j]!;
    }
  }
  return out;
}

function norm1(matrix: Matrix, d: number): number {
  let max = 0;
  for (let j = 0; j < d; j++) {
    let sum = 0;
    for (let i = 0; i < d; i++) sum += Math.abs(matrix[i * d + j]!);
    max = Math.max(max, sum);
  }
  return max;
}

/** Compute exp(A) - I for A = W ∘ W. Nonnegative terms preserve the tiny
 * cycle contributions near a DAG which would be lost by subtracting d from a trace. */
export function acyclicity(w: Matrix, d: number): { h: number; gradient: Matrix } {
  const a = w.map(x => x * x);
  const norm = norm1(a, d);
  const gradient = new Float64Array(d * d);
  if (!Number.isFinite(norm)) return { h: Infinity, gradient };
  const squarings = Math.max(0, Math.ceil(Math.log2(norm) + 1));
  const scale = 2 ** -squarings;
  for (let i = 0; i < a.length; i++) a[i]! *= scale;
  let remainder: Matrix = a.slice();
  let term: Matrix = a;
  // ||A_scaled||_1 <= 1/2. At order 20 the Taylor tail is below 1e-26.
  // Iterate at least d terms (or until exact nilpotence) so long cycles on
  // a near-triangular graph also contribute to h and its derivative.
  for (let k = 2; k <= Math.max(20, d); k++) {
    term = multiply(term, a, d);
    let nonzero = false;
    for (let i = 0; i < term.length; i++) {
      term[i]! /= k;
      remainder[i]! += term[i]!;
      if (term[i] !== 0) nonzero = true;
    }
    if (!nonzero) break;
  }
  for (let i = 0; i < squarings; i++) {
    const square = multiply(remainder, remainder, d);
    for (let j = 0; j < remainder.length; j++) remainder[j] = 2 * remainder[j]! + square[j]!;
    if (!Number.isFinite(norm1(remainder, d))) return { h: Infinity, gradient };
  }
  let h = 0;
  for (let i = 0; i < d; i++) {
    h += remainder[i * d + i]!;
    for (let j = 0; j < d; j++) {
      gradient[i * d + j] = 2 * w[i * d + j]! * (remainder[j * d + i]! + Number(i === j));
    }
  }
  return { h, gradient };
}

export function objective(w: Matrix, gram: Matrix, d: number, rho: number, dual: number, lambda1: number) {
  const cycle = acyclicity(w, d);
  const offset = w.slice();
  for (let i = 0; i < d; i++) offset[i * d + i]! -= 1;
  const gradient = multiply(gram, offset, d);
  let loss = 0;
  let lossChange = 0;
  let l1Penalty = 0;
  for (let i = 0; i < w.length; i++) {
    loss += 0.5 * offset[i]! * gradient[i]!;
    // L(W)-L(0), evaluated directly. A large fixed response variance would
    // mask the improvement from fitting a different response in a line search.
    lossChange += 0.5 * w[i]! * (gradient[i]! - gram[i]!);
    l1Penalty += lambda1 * Math.abs(w[i]!);
    gradient[i]! += (rho * cycle.h + dual) * cycle.gradient[i]!;
  }
  return { loss, l1Penalty, h: cycle.h, gradient, value: lossChange + l1Penalty + cycle.h * (0.5 * rho * cycle.h + dual) };
}
