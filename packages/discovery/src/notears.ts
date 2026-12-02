import { CausalGraph, GRAPH_KIND, type GraphShape, type NumericMatrix } from "@causal-js/core";
import { minimize } from "./notears-optimizer";

export interface NotearsOptions {
  data: NumericMatrix;
  nodeLabels?: readonly string[];
  /** Nonnegative L1 penalty on the coefficients (default 0.1). */
  lambda1?: number;
  /** Set coefficients with smaller absolute weight to zero (default 0.3). */
  weightThreshold?: number;
  /** Maximum accepted augmented-Lagrangian iterations (default 100). */
  maxIterations?: number;
  /** Upper bound on the continuous acyclicity residual (default 1e-8). */
  hTolerance?: number;
}

export interface NotearsResult {
  graph: GraphShape;
  /** Thresholded W[source][target], in the original column units. */
  weightedAdjacencyMatrix: number[][];
  /** Numerical diagnostics on the continuous solution before thresholding. */
  diagnostics: {
    converged: true;
    iterations: number;
    innerIterations: number;
    acyclicity: number;
    loss: number;
    l1Penalty: number;
  };
}

// Center each column in bounded units, then restore the original covariance.
// An extra reference point avoids summing a large location offset n times.
function centeredGram(data: NumericMatrix): Float64Array {
  const { rows: n, columns: d } = data;
  const varies = new Array<boolean>(d).fill(false);
  const columns = Array.from({ length: d }, (_, j) => {
    const values = new Float64Array(n);
    let magnitude = 0;
    for (let i = 0; i < n; i++) {
      const value = data.at(i, j);
      if (!Number.isFinite(value)) throw new Error("NOTEARS requires finite observations.");
      values[i] = value;
      if (value !== values[0]) varies[j] = true;
      magnitude = Math.max(magnitude, Math.abs(value));
    }
    const anchor = values[0]!;
    let spread = 0;
    for (const value of values) spread = Math.max(spread, Math.abs(value - anchor));
    if (spread === 0) return values.fill(0);
    // Subtract in the input units when possible, preserving exactly
    // representable differences between nearby values with a large offset.
    const finiteSpread = Number.isFinite(spread);
    const divisor = finiteSpread ? spread : magnitude;
    let mean = 0;
    for (let i = 0; i < n; i++) {
      values[i] = finiteSpread ? (values[i]! - anchor) / divisor : values[i]! / divisor - anchor / divisor;
      mean += values[i]!;
    }
    mean /= n;
    for (let i = 0; i < n; i++) values[i] = ((values[i]! - mean) / Math.sqrt(n)) * divisor;
    return values;
  });
  const gram = new Float64Array(d * d);
  for (let i = 0; i < d; i++) {
    for (let j = i; j < d; j++) {
      let sum = 0;
      let correction = 0;
      for (let t = 0; t < n; t++) {
        const term = columns[i]![t]! * columns[j]![t]!;
        const next = sum + term;
        correction += Math.abs(sum) >= Math.abs(term) ? (sum - next) + term : (term - next) + sum;
        sum = next;
      }
      sum += correction;
      if (!Number.isFinite(sum)) throw new Error("NOTEARS covariance exceeds the numeric range. Rescale the data.");
      if (i === j && sum === 0 && varies[i]) {
        throw new Error("NOTEARS covariance underflows the numeric range. Rescale the data.");
      }
      gram[i * d + j] = gram[j * d + i] = sum;
    }
  }
  return gram;
}

function thresholdedGraph(matrix: number[][], labels: readonly string[]): GraphShape {
  const d = matrix.length;
  // Validate the coefficient matrix before populating GraphIR, where two
  // opposing directed edges would occupy the same endpoint pair.
  const indegree = labels.map((_, j) => matrix.reduce((count, row) => count + Number(row[j] !== 0), 0));
  const roots = indegree.flatMap((count, i) => count === 0 ? [i] : []);
  for (let head = 0; head < roots.length; head++) {
    const row = matrix[roots[head]!]!;
    for (let j = 0; j < d; j++) {
      if (row[j] !== 0 && --indegree[j]! === 0) roots.push(j);
    }
  }
  if (roots.length !== d) {
    throw new Error("NOTEARS thresholded coefficients contain a directed cycle. Increase weightThreshold or reduce hTolerance.");
  }
  const graph = CausalGraph.fromNodeIds(labels, { kind: GRAPH_KIND.dag, metadata: { algorithm: "notears" } });
  for (let i = 0; i < d; i++) {
    for (let j = 0; j < d; j++) {
      const weight = matrix[i]![j]!;
      if (weight !== 0) graph.addDirectedEdge(labels[i]!, labels[j]!, { weight });
    }
  }
  graph.assertValid();
  return graph.toShape();
}

export function notears(options: NotearsOptions): NotearsResult {
  const { data, lambda1 = 0.1, weightThreshold = 0.3, maxIterations = 100, hTolerance = 1e-8 } = options;
  if (!Number.isSafeInteger(data?.columns) || data.columns < 1 || !Number.isSafeInteger(data.rows) || data.rows < 2) {
    throw new Error("NOTEARS requires at least two observations and one variable.");
  }
  if (!Number.isFinite(lambda1) || lambda1 < 0) throw new Error("NOTEARS lambda1 must be finite and nonnegative.");
  if (!Number.isFinite(weightThreshold) || weightThreshold < 0) throw new Error("NOTEARS weightThreshold must be finite and nonnegative.");
  if (!Number.isFinite(hTolerance) || hTolerance <= 0) throw new Error("NOTEARS hTolerance must be finite and positive.");
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 1) throw new Error("NOTEARS maxIterations must be a positive integer.");
  const d = data.columns;
  const labels = options.nodeLabels ?? Array.from({ length: d }, (_, i) => `X${i + 1}`);
  if (!Array.isArray(labels) || labels.length !== d || new Set(labels).size !== d || Array.from(labels).some(id => typeof id !== "string" || !id.trim())) {
    throw new Error("NOTEARS needs one unique, nonempty node label per column.");
  }
  const gram = centeredGram(data);
  // Divide both least-squares loss and L1 by the same scalar. This preserves
  // their tradeoff (and the constrained objective's minimizers) while keeping
  // numerical optimizer tolerances meaningful when all columns change units.
  let scale = 0;
  for (let i = 0; i < d; i++) {
    for (let j = i + 1; j < d; j++) scale = Math.max(scale, Math.abs(gram[i * d + j]!));
  }
  // Bound normalized diagonal values even for an almost-orthogonal design.
  for (let i = 0; i < d; i++) scale = Math.max(scale, Number.EPSILON * gram[i * d + i]!);
  if (scale === 0) scale = 1;
  for (let i = 0; i < gram.length; i++) gram[i]! /= scale;
  const normalizedLambda = Math.min(Number.MAX_VALUE, lambda1 / scale);
  let w: Float64Array = new Float64Array(d * d);
  let rho = 1;
  let dual = 0;
  let previousH = Infinity;
  let innerIterations = 0;
  const maxRho = 1e16;
  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    let solution = minimize(w, gram, d, rho, dual, normalizedLambda);
    innerIterations += solution.iterations;
    while (solution.fit.h > 0.25 * previousH && solution.fit.h > hTolerance && rho < maxRho) {
      rho *= 10;
      // Restart from the last accepted dual iterate, as in the reference algorithm.
      solution = minimize(w, gram, d, rho, dual, normalizedLambda);
      innerIterations += solution.iterations;
    }
    w = solution.w;
    const { h, loss, l1Penalty } = solution.fit;
    if (h <= hTolerance) {
      if (!Number.isFinite(loss * scale) || !Number.isFinite(l1Penalty * scale)) throw new Error("NOTEARS loss exceeds the numeric range. Rescale the data.");
      const weightedAdjacencyMatrix = Array.from({ length: d }, (_, i) =>
        Array.from(w.slice(i * d, (i + 1) * d), x => Math.abs(x) < weightThreshold || x === 0 ? 0 : x));
      return {
        graph: thresholdedGraph(weightedAdjacencyMatrix, labels),
        weightedAdjacencyMatrix,
        diagnostics: { converged: true, iterations: iteration, innerIterations, acyclicity: h, loss: loss * scale, l1Penalty: l1Penalty * scale }
      };
    }
    if (rho >= maxRho) break;
    previousH = h;
    dual += rho * h;
  }
  throw new Error("NOTEARS failed to converge to hTolerance within the iteration or penalty limit.");
}
