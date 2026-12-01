import type { NumericMatrix } from "@causal-js/core";

import { assertValidAlpha } from "./ci-validation";
import { createTimeSeriesParcorr, type ParcorrMeasurement } from "./pcmci-parcorr";
import { orientTimeSeriesGraph, subsetsOfSize } from "./pcmci-orientation";

export interface PcmciPlusOptions {
  /** Time-ordered, equally spaced, complete, continuous observations (time × variables). */
  data: NumericMatrix;
  /** Largest candidate lag in sampling intervals. Must be a positive integer. */
  maxLag: number;
  alpha?: number;
  nodeLabels?: readonly string[];
}

export interface TimeSeriesParent {
  variable: number;
  /** Positive lag means an earlier observation. */
  lag: number;
}

export interface PcmciPlusEdge {
  /** Column indices. A positive lag denotes source(t − lag) to target(t). */
  source: number;
  target: number;
  lag: number;
  sourceEndpoint: "tail" | "circle" | "conflict";
  targetEndpoint: "arrow" | "circle" | "conflict";
  /** Largest skeleton MCI p-value and its signed partial correlation. */
  pValue: number;
  partialCorrelation: number;
}

export interface PcmciPlusResult {
  nodeLabels: string[];
  maxLag: number;
  alpha: number;
  effectiveSamples: number;
  edges: PcmciPlusEdge[];
  /** Ranked PC1 screening sets, indexed by target. */
  laggedParents: TimeSeriesParent[][];
  ambiguousTriples: { left: TimeSeriesParent; middle: number; right: number }[];
}

type Test = ReturnType<typeof createTimeSeriesParcorr>;

function screenLaggedParents(target: number, candidates: number[], test: Test, alpha: number): number[] {
  const minimum = new Map(candidates.map((node) => [node, Infinity]));
  let parents = candidates;
  for (let depth = 0; depth < parents.length; depth++) {
    const retained: number[] = [];
    for (const source of parents) {
      // PC1 tests the single strongest subset for each candidate at a depth.
      const conditions = parents.filter((id) => id !== source).slice(0, depth);
      const { value, pValue } = test(source, target, conditions);
      if (pValue <= alpha) {
        minimum.set(source, Math.min(minimum.get(source)!, Math.abs(value)));
        retained.push(source);
      }
    }
    parents = retained.sort((a, b) => minimum.get(b)! - minimum.get(a)!);
  }
  return parents;
}

/**
 * PCMCI+ with linear ParCorr, PC1 screening and majority collider decisions.
 * The result describes a stationary time-series graph, including lag-zero uncertainty.
 */
export function pcmciPlus({ data, maxLag, alpha = 0.01, nodeLabels }: PcmciPlusOptions): PcmciPlusResult {
  assertValidAlpha(alpha);
  if (!Number.isSafeInteger(maxLag) || maxLag < 1) throw new Error("maxLag must be a positive integer.");
  if (!Number.isSafeInteger(data.columns) || data.columns < 1) throw new Error("Expected one or more time series.");
  if (!Number.isSafeInteger(data.rows) || data.rows <= 2 * maxLag + 2) throw new Error("Too few observations for the requested maxLag.");
  const width = data.columns;
  const variables = Array.from({ length: width }, (_, index) => index);
  if (nodeLabels !== undefined && (!Array.isArray(nodeLabels) || nodeLabels.length !== width
    || variables.some((i) => typeof nodeLabels[i] !== "string" || !nodeLabels[i]!.trim())
    || new Set(nodeLabels).size !== width)) {
    throw new Error("Expected one unique, nonempty string node label per variable.");
  }
  const labels = nodeLabels === undefined ? variables.map((i) => `X${i + 1}`) : [...nodeLabels];
  for (let t = 0; t < data.rows; t++) {
    for (const i of variables) {
      if (!Number.isFinite(data.at(t, i))) throw new Error(`Expected finite data at time ${t}, column ${i}.`);
    }
  }
  const test = createTimeSeriesParcorr(data, maxLag);
  const candidates = variables.flatMap((i) => Array.from({ length: maxLag }, (_, l) => (l + 1) * width + i));
  const parents = variables.map((target) => screenLaggedParents(target, candidates, test, alpha));

  function mci(source: number, target: number, contemporaneous: readonly number[]): ParcorrMeasurement {
    const offset = source - source % width;
    // Source parents are relative to source time, potentially 2 * maxLag in the past.
    return test(source, target, [...contemporaneous, ...parents[target]!,
      ...parents[source % width]!.map((parent) => parent + offset)]);
  }

  const skeleton = variables.map((target) =>
    new Map<number, ParcorrMeasurement>([...variables.filter((i) => i !== target), ...parents[target]!]
      .map((node) => [node, { pValue: -1, value: 0 }])));
  for (let depth = 0; depth < width; depth++) {
    // Freeze same-time neighborhoods for this level of stable skeleton search.
    const neighbors = skeleton.map((links) => variables.filter((i) => links.has(i)));
    let anyTest = false;
    for (const i of variables) {
      for (const j of variables) {
        for (let lag = 0; lag <= maxLag; lag++) {
          const node = lag * width + i;
          const previous = skeleton[j]!.get(node);
          if (!previous) continue;
          const eligible = neighbors[j]!.filter((k) => k !== node);
          if (eligible.length < depth) continue;
          anyTest = true;
          for (const subset of subsetsOfSize(eligible, depth)) {
            const observed = mci(node, j, subset);
            if (observed.pValue > alpha) {
              skeleton[j]!.delete(node);
              if (lag === 0) skeleton[i]!.delete(j);
              break;
            }
            if (observed.pValue >= skeleton[j]!.get(node)!.pValue) skeleton[j]!.set(node, observed);
          }
        }
      }
    }
    if (!anyTest) break;
  }

  const { marks, ambiguousTriples } = orientTimeSeriesGraph(skeleton,
    (source, target, subset) => mci(source, target, subset).pValue > alpha);
  const edges: PcmciPlusEdge[] = [];
  for (const target of variables) {
    for (const [node, measurement] of skeleton[target]!) {
      const lag = Math.floor(node / width);
      const source = node % width;
      if (lag > 0) {
        edges.push({ source, target, lag, sourceEndpoint: "tail", targetEndpoint: "arrow",
          pValue: measurement.pValue, partialCorrelation: measurement.value });
        continue;
      }
      const mark = marks[source]![target]!;
      if (mark === "<--" || (mark !== "-->" && source > target)) continue;
      const opposite = skeleton[source]!.get(target)!;
      const evidence = opposite.pValue > measurement.pValue ? opposite : measurement;
      const symmetric = mark === "x-x" ? "conflict" : "circle";
      edges.push({ source, target, lag, sourceEndpoint: mark === "-->" ? "tail" : symmetric,
        targetEndpoint: mark === "-->" ? "arrow" : symmetric, pValue: evidence.pValue, partialCorrelation: evidence.value });
    }
  }
  const decode = (node: number): TimeSeriesParent => ({ variable: node % width, lag: Math.floor(node / width) });
  return { nodeLabels: labels, maxLag, alpha, effectiveSamples: data.rows - 2 * maxLag,
    edges, laggedParents: parents.map((list) => list.map(decode)),
    ambiguousTriples: ambiguousTriples.map(({ left, middle, right }) => ({ left: decode(left), middle, right })) };
}
