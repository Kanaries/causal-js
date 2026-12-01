import type { NumericMatrix } from "@causal-js/core";

import { regularizedIncompleteBeta } from "./special-functions";

export interface ParcorrMeasurement {
  value: number;
  pValue: number;
}

function dot(left: Float64Array, right: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < left.length; i++) sum += left[i]! * right[i]!;
  return sum;
}

function normalize(vector: Float64Array): number {
  const norm = Math.sqrt(dot(vector, vector));
  if (!Number.isFinite(norm) || norm === 0) throw new Error("ParCorr requires finite, nonconstant series on the aligned time window.");
  for (let i = 0; i < vector.length; i++) vector[i] = vector[i]! / norm;
  return norm;
}

function residual(column: Float64Array, basis: readonly Float64Array[]): Float64Array {
  const result = column.slice();
  // Modified Gram–Schmidt with a second pass for nearly collinear covariates.
  for (let pass = 0; pass < 2; pass++) {
    for (const direction of basis) {
      const projection = dot(result, direction);
      for (let i = 0; i < result.length; i++) result[i] = result[i]! - projection * direction[i]!;
    }
  }
  if (normalize(result) < 64 * Number.EPSILON) {
    throw new Error("ParCorr is undefined for collinear series on the aligned time window.");
  }
  return result;
}

/** Each node id is lag * numberOfVariables + column. All tests use the same time indices. */
export function createTimeSeriesParcorr(data: NumericMatrix, maxLag: number) {
  const firstTime = 2 * maxLag;
  const samples = data.rows - firstTime;
  if (samples <= 2) throw new Error("ParCorr requires at least three observations after trimming 2 * maxLag rows.");
  const columns = new Map<number, Float64Array>();

  function column(node: number): Float64Array {
    const cached = columns.get(node);
    if (cached) return cached;
    const variable = node % data.columns;
    const lag = Math.floor(node / data.columns);
    const values = Float64Array.from({ length: samples }, (_, row) => data.at(firstTime + row - lag, variable));
    // Scale before accumulating sums or squares. Subtracting a common anchor
    // first preserves small differences around a large measurement offset.
    const scale = values.reduce((largest, value) => Math.max(largest, Math.abs(value)), 0);
    if (scale === 0) throw new Error("ParCorr requires nonconstant series on the aligned time window.");
    const anchor = values[0]!;
    for (let row = 0; row < samples; row++) {
      const raw = values[row]!;
      const difference = raw - anchor;
      // Opposite-sign finite values near Number.MAX_VALUE can overflow on subtraction.
      values[row] = Number.isFinite(difference) ? difference / scale : raw / scale - anchor / scale;
    }
    const mean = values.reduce((total, value) => total + value, 0) / samples;
    for (let row = 0; row < samples; row++) values[row] = values[row]! - mean;
    normalize(values);
    columns.set(node, values);
    return values;
  }

  const cache = new Map<string, ParcorrMeasurement>();
  return (x: number, y: number, conditions: readonly number[]): ParcorrMeasurement => {
    const z = [...new Set(conditions)].filter((node) => node !== x && node !== y).sort((a, b) => a - b);
    const key = [Math.min(x, y), Math.max(x, y), ...z].join(",");
    const cached = cache.get(key);
    if (cached) return cached;
    const dof = samples - z.length - 2;
    if (dof <= 0) throw new Error("Insufficient aligned observations for the ParCorr conditioning set.");
    const basis: Float64Array[] = [];
    for (const node of z) basis.push(residual(column(node), basis));
    const value = Math.max(-1, Math.min(1, dot(residual(column(x), basis), residual(column(y), basis))));
    const pValue = regularizedIncompleteBeta(dof / 2, 0.5, (1 - Math.abs(value)) * (1 + Math.abs(value)));
    if (!Number.isFinite(pValue)) throw new Error("Nonfinite ParCorr significance.");
    const result = { value, pValue };
    cache.set(key, result);
    return result;
  };
}
