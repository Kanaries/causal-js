import { objective } from "./notears-objective";

type Vector = Float64Array;
interface Curvature { s: Vector; y: Vector; sy: number; }

function dot(a: Vector, b: Vector): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

// At zero, the minimum-norm subgradient implements the L1 KKT condition.
function pseudoGradient(w: Vector, grad: Vector, d: number, lambda1: number): Vector {
  return grad.map((g, index) => {
    if (index % (d + 1) === 0) return 0;
    if (w[index] !== 0) return g + Math.sign(w[index]!) * lambda1;
    return Math.sign(g) * Math.max(0, Math.abs(g) - lambda1);
  });
}

function searchDirection(pg: Vector, history: Curvature[], inverseCurvature: Vector, l1: boolean): Vector {
  const direction = pg.slice();
  const coefficients = new Float64Array(history.length);
  for (let k = history.length - 1; k >= 0; k--) {
    const { s, y, sy } = history[k]!;
    coefficients[k] = dot(s, direction) / sy;
    for (let i = 0; i < pg.length; i++) direction[i]! -= coefficients[k]! * y[i]!;
  }
  // The least-squares Hessian has diagonal S[source,source] for every
  // coefficient leaving that source. This scales optimizer steps only.
  for (let i = 0; i < pg.length; i++) direction[i]! *= inverseCurvature[i]!;
  if (history.length) {
    const last = history[history.length - 1]!;
    let yy = 0;
    for (let i = 0; i < pg.length; i++) yy += last.y[i]! ** 2 * inverseCurvature[i]!;
    const scale = last.sy / yy;
    for (let i = 0; i < pg.length; i++) direction[i]! *= scale;
  }
  for (let k = 0; k < history.length; k++) {
    const { s, y, sy } = history[k]!;
    const beta = dot(y, direction) / sy;
    for (let i = 0; i < pg.length; i++) direction[i]! += (coefficients[k]! - beta) * s[i]!;
  }
  return direction.map((v, i) => l1 && v * pg[i]! <= 0 ? 0 : -v);
}

/** Orthant-wise limited-memory BFGS. Each line search evaluates the actual
 * nonsmooth objective and backs off trials whose matrix exponential overflows. */
export function minimize(initial: Vector, gram: Vector, d: number, rho: number, dual: number, lambda1: number) {
  let w = initial;
  const evaluate = (v: Vector) => objective(v, gram, d, rho, dual, lambda1);
  let fit = evaluate(w);
  if (!Number.isFinite(fit.value)) throw new Error("NOTEARS objective exceeds the numeric range.");
  const history: Curvature[] = [];
  const inverseCurvature = gram.map((_, i) => {
    const variance = gram[Math.floor(i / d) * (d + 1)]!;
    return variance > 0 ? Math.min(Number.MAX_VALUE, 1 / variance) : 1;
  });
  const gradientScales = gram.map((value, i) => Math.max(Math.abs(value), lambda1,
    1e-6 * Math.sqrt(gram[Math.floor(i / d) * (d + 1)]!) * Math.sqrt(gram[(i % d) * (d + 1)]!)));
  let smallChanges = 0;
  for (let iter = 0; iter < 2500; iter++) {
    const pg = pseudoGradient(w, fit.gradient, d, lambda1);
    let maxGradient = 0;
    for (let i = 0; i < pg.length; i++) {
      if (pg[i] !== 0) maxGradient = Math.max(maxGradient, Math.abs(pg[i]!) / gradientScales[i]!);
    }
    if (maxGradient <= 1e-6 || (smallChanges >= 4 && maxGradient <= 1e-3)) return { w, fit, iterations: iter };
    const direction = searchDirection(pg, history, inverseCurvature, lambda1 > 0);
    // Keep the zero diagonal fixed, including with zero regularization.
    for (let i = 0; i < d; i++) direction[i * d + i] = 0;

    let accepted = false;
    for (let step = 1; step >= 2 ** -60; step *= 0.5) {
      const candidate = w.map((v, i) => {
        const trial = v + step * direction[i]!;
        if (lambda1 === 0) return trial;
        const orthant = Math.sign(v) || -Math.sign(pg[i]!);
        return trial * orthant > 0 ? trial : 0;
      });
      const s = candidate.map((v, i) => v - w[i]!);
      const slope = dot(pg, s);
      if (!(slope < 0)) break;
      const next = evaluate(candidate);
      if (!Number.isFinite(next.value) || next.value > fit.value + 1e-4 * slope) continue;
      const y = next.gradient.map((v, i) => i % (d + 1) === 0 ? 0 : v - fit.gradient[i]!);
      const sy = dot(s, y);
      if (sy > 1e-12 * Math.sqrt(dot(s, s) * dot(y, y))) {
        if (history.length === 12) history.shift();
        history.push({ s, y, sy });
      }
      const relativeChange = (fit.value - next.value) / Math.max(1, Math.abs(fit.value));
      smallChanges = relativeChange <= 1e-12 ? smallChanges + 1 : 0;
      w = candidate;
      fit = next;
      accepted = true;
      break;
    }
    if (!accepted) {
      if (history.length) { history.length = 0; continue; }
      throw new Error("NOTEARS inner line search failed. Check the column scales and regularization.");
    }
  }
  throw new Error("NOTEARS inner optimizer did not converge.");
}
