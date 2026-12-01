import { CausalGraph, GRAPH_KIND, type NumericMatrix } from "@causal-js/core";

import type { DirectLingamOptions, DirectLingamResult } from "./contracts";
import { finalizeGraphShape } from "./graph-result";
import { fitResidualAndCoefficients } from "./rcd";

function meanProduct(left: readonly number[], right: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < left.length; i++) sum += left[i]! * right[i]!;
  return sum / left.length;
}

/** Center in bounded units to avoid overflow in the mean and variance. */
function standardizeColumn(values: readonly number[]): { standardized: number[]; scale: number } {
  let magnitude = 0;
  for (const x of values) {
    if (!Number.isFinite(x)) throw new Error("DirectLiNGAM requires finite observations.");
    magnitude = Math.max(magnitude, Math.abs(x));
  }
  if (magnitude === 0) throw new Error("DirectLiNGAM requires nonconstant columns.");
  const origin = values[0]! / magnitude;
  const shifted = values.map(x => x / magnitude - origin);
  const mean = shifted.reduce((sum, x) => sum + x, 0) / shifted.length;
  const centered = shifted.map(x => x - mean);
  const sd = Math.sqrt(meanProduct(centered, centered));
  const scale = sd * magnitude;
  if (!(scale > 0) || !Number.isFinite(scale)) throw new Error("DirectLiNGAM requires nonconstant columns with representable scales.");
  return { standardized: centered.map(x => x / sd), scale };
}

function standardizedResidual(target: number[], source: number[], correlation: number): number[] {
  const residual = target.map((value, i) => value - correlation * source[i]!);
  const sd = Math.sqrt(meanProduct(residual, residual));
  if (!(sd > 1e-7)) throw new Error("DirectLiNGAM requires full-rank data; a residual is constant or nearly collinear.");
  return residual.map(value => value / sd);
}

// Hyvärinen–Smith maximum-entropy approximation for a standardized variable.
// The constant Gaussian entropy cancels in all pairwise differences.
function entropyContrast(values: number[]): number {
  let logCosh = 0;
  let gaussianMoment = 0;
  for (const value of values) {
    const a = Math.abs(value);
    logCosh += a + Math.log1p(Math.exp(-2 * a)) - Math.LN2;
    gaussianMoment += value * Math.exp(-value * value / 2);
  }
  return -79.047 * (logCosh / values.length - 0.37457) ** 2 -
    7.4129 * (gaussianMoment / values.length) ** 2;
}

function estimateOrder(input: number[][]): number[] {
  const columns = [...input];
  const remaining = columns.map((_, index) => index);
  const order: number[] = [];
  while (remaining.length > 1) {
    const contrasts = remaining.map(index => entropyContrast(columns[index]!));
    const scores = remaining.map(() => 0);
    for (let left = 0; left < remaining.length; left++) {
      const x = columns[remaining[left]!]!;
      for (let right = left + 1; right < remaining.length; right++) {
        const y = columns[remaining[right]!]!;
        const correlation = meanProduct(x, y);
        const xOnY = standardizedResidual(x, y, correlation);
        const yOnX = standardizedResidual(y, x, correlation);
        const delta = contrasts[right]! + entropyContrast(xOnY) - contrasts[left]! - entropyContrast(yOnX);
        scores[left]! += Math.min(0, delta) ** 2;
        scores[right]! += Math.max(0, delta) ** 2;
      }
    }
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i]! < scores[best]!) best = i;
    const selected = remaining.splice(best, 1)[0]!;
    order.push(selected);
    const source = columns[selected]!;
    for (const index of remaining) {
      const column = columns[index]!;
      columns[index] = standardizedResidual(column, source, meanProduct(column, source));
    }
  }
  return [...order, remaining[0]!];
}

/** Adaptive Lasso with gamma=1, warm-started on a geometric path. The criterion
 * uses a fixed residual variance estimated from the full order-constrained OLS
 * fit, as in LassoLarsIC. Refit the selected support by least squares. */
function selectParents(rows: number[][], correlation: number[][], target: number, candidates: number[]): number[] {
  const n = rows.length;
  const fit = fitResidualAndCoefficients(rows, target, candidates, 0);
  const full = fit.coefficients;
  const variance = meanProduct(fit.residuals, fit.residuals) * n / (n - candidates.length - 1);
  if (!(variance > 0) || !Number.isFinite(variance)) throw new Error("DirectLiNGAM cannot estimate a positive noise variance.");
  const cross = candidates.map(parent => correlation[parent]![target]!);
  const gram = candidates.map(i => candidates.map(j => correlation[i]![j]!));
  const weights = full.map(Math.abs);
  let lambdaMax = 0;
  for (let j = 0; j < candidates.length; j++) lambdaMax = Math.max(lambdaMax, weights[j]! * Math.abs(cross[j]!));

  const coefficients = full.map(() => 0);
  let best: number[] = [];
  let bestBic = Infinity;
  function evaluate(beta: number[]): void {
    const support = candidates.filter((_, i) => beta[i] !== 0);
    // Relative to the full-model residual sum of squares, by OLS orthogonality.
    const delta = beta.map((value, i) => value - full[i]!);
    let excess = 0;
    for (let i = 0; i < delta.length; i++) {
      for (let j = 0; j < delta.length; j++) excess += delta[i]! * gram[i]![j]! * delta[j]!;
    }
    const bic = n * Math.max(0, excess) / variance + support.length * Math.log(n);
    if (bic < bestBic) { bestBic = bic; best = support; }
  }
  evaluate(coefficients);
  if (lambdaMax === 0) return best;
  // Optimize 1/(2n) ||y-Xb||² + lambda * sum |b_j|/|b_OLS,j|.
  // All predictor columns have unit mean square.
  for (let step = 1; step <= 64; step++) {
    const lambda = lambdaMax * 10 ** (-4 * step / 64);
    let change = Infinity;
    for (let sweep = 0; sweep < 10000 && change > 1e-9; sweep++) {
      change = 0;
      for (let j = 0; j < candidates.length; j++) {
        if (weights[j] === 0) continue;
        let partial = cross[j]!;
        for (let k = 0; k < candidates.length; k++) {
          if (k !== j) partial -= gram[j]![k]! * coefficients[k]!;
        }
        const next = Math.sign(partial) * Math.max(0, Math.abs(partial) - lambda / weights[j]!) / gram[j]![j]!;
        change = Math.max(change, Math.abs(next - coefficients[j]!));
        coefficients[j] = next;
      }
    }
    if (change > 1e-9) throw new Error("DirectLiNGAM adaptive Lasso did not converge; check for collinear predictors.");
    evaluate(coefficients);
  }
  evaluate(full);
  return best;
}

function readColumns(data: NumericMatrix): { standardized: number[]; scale: number }[] {
  if (!Number.isSafeInteger(data?.columns) || data.columns < 1 || !Number.isSafeInteger(data.rows) || data.rows <= data.columns) {
    throw new Error("DirectLiNGAM requires at least one variable and more observations than variables.");
  }
  return Array.from({ length: data.columns }, (_, i) => {
    const column = data.column(i);
    if (column.length !== data.rows) throw new Error("DirectLiNGAM data column length does not match its row count.");
    return standardizeColumn(column);
  });
}

// Keep powers of two separate so the intermediate product or scale ratio
// cannot overflow/underflow when the final original-unit coefficient fits.
function originalUnitWeight(beta: number, responseScale: number, predictorScale: number): number {
  if (beta === 0) return 0;
  const exponent = (x: number) => Math.min(1023, Math.floor(Math.log2(x)));
  const eb = exponent(Math.abs(beta)), ey = exponent(responseScale), ex = exponent(predictorScale);
  const fraction = (beta / 2 ** eb) * (responseScale / 2 ** ey) / (predictorScale / 2 ** ex);
  const shift = exponent(Math.abs(fraction));
  const power = eb + ey - ex + shift;
  const mantissa = fraction / 2 ** shift;
  // Scale through the smallest normal number to round subnormal results once.
  const weight = power < -1022 ? (mantissa * 2 ** (power + 1022)) * 2 ** -1022 : mantissa * 2 ** power;
  if (!Number.isFinite(weight) || weight === 0) {
    throw new Error("DirectLiNGAM coefficient is outside the representable numeric range; rescale the columns.");
  }
  return weight;
}

export function directLingam(options: DirectLingamOptions): DirectLingamResult {
  const inputs = readColumns(options.data);
  const labels = options.nodeLabels ?? inputs.map((_, i) => `X${i + 1}`);
  if (labels.length !== inputs.length || [...labels].some(label => typeof label !== "string" || !label.trim()) ||
    new Set(labels).size !== labels.length) throw new Error("DirectLiNGAM needs one distinct, nonempty node label per column.");

  const columns = inputs.map(input => input.standardized);
  const causalOrder = estimateOrder(columns);
  const rows = columns[0]!.map((_, i) => columns.map(column => column[i]!));
  const correlation = columns.map(x => columns.map(y => meanProduct(x, y)));
  const adjacencyMatrix = columns.map(() => new Array<number>(columns.length).fill(0));
  const graph = new CausalGraph(labels.map(id => ({ id })), { kind: GRAPH_KIND.dag });
  for (let i = 1; i < causalOrder.length; i++) {
    const child = causalOrder[i]!;
    const parents = selectParents(rows, correlation, child, causalOrder.slice(0, i));
    if (parents.length === 0) continue;
    const { coefficients } = fitResidualAndCoefficients(rows, child, parents, 0);
    for (let j = 0; j < parents.length; j++) {
      const parent = parents[j]!;
      const weight = originalUnitWeight(coefficients[j]!, inputs[child]!.scale, inputs[parent]!.scale);
      if (weight === 0) continue;
      adjacencyMatrix[child]![parent] = weight;
      graph.addDirectedEdge(labels[parent]!, labels[child]!, { weight });
    }
  }
  return {
    graph: finalizeGraphShape(graph, { algorithm: "direct-lingam", preferredKind: GRAPH_KIND.dag, metadata: { causalOrder: [...causalOrder] } }),
    causalOrder,
    adjacencyMatrix
  };
}
