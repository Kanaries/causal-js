import type { NumericMatrix } from "@causal-js/core";

interface Column {
  values: Float64Array;
  logScale: number;
}

function dot(a: Float64Array, b: Float64Array): number {
  let result = 0;
  for (let i = 0; i < a.length; i++) result += a[i]! * b[i]!;
  return result;
}

/** Center within each environment; fit one shared mechanism on untargeted rows. */
function prepareColumn(data: NumericMatrix, groups: number[][], variable: number): Column {
  let largestDifference = 0;
  let largestValue = 0;
  for (const group of groups) {
    const anchor = data.at(group[0]!, variable);
    for (const row of group) {
      const value = data.at(row, variable);
      largestDifference = Math.max(largestDifference, Math.abs(value - anchor));
      largestValue = Math.max(largestValue, Math.abs(value));
    }
  }
  const scale = Number.isFinite(largestDifference) ? largestDifference : largestValue;
  const values = new Float64Array(groups.reduce((count, rows) => count + rows.length, 0));
  if (scale === 0) return { values, logScale: 0 };
  let offset = 0;
  for (const group of groups) {
    const anchor = data.at(group[0]!, variable);
    let mean = 0;
    for (let t = 0; t < group.length; t++) {
      const raw = data.at(group[t]!, variable);
      const difference = raw - anchor;
      const value = Number.isFinite(difference) ? difference / scale : raw / scale - anchor / scale;
      values[offset + t] = value;
      mean += value / group.length;
    }
    for (let t = 0; t < group.length; t++) values[offset + t] = values[offset + t]! - mean;
    offset += group.length;
  }
  return { values, logScale: Math.log(scale) };
}

function project(values: Float64Array, basis: Float64Array[]): Float64Array {
  const residuals = values.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (const column of basis) {
      const coefficient = dot(column, residuals);
      for (let i = 0; i < values.length; i++) residuals[i] = residuals[i]! - coefficient * column[i]!;
    }
  }
  return residuals;
}

export function makeGiesScore(data: NumericMatrix, rowGroups: number[][], targets: readonly (readonly number[])[]) {
  const penalty = 0.5 * Math.log(data.rows);
  const localModels = Array.from({ length: data.columns }, (_, target) => {
    const groups = rowGroups.filter((_, index) => !targets[index]!.includes(target));
    const columns = new Map<number, Column>();
    function column(k: number) {
      const cached = columns.get(k);
      if (cached) return cached;
      const computed = prepareColumn(data, groups, k);
      columns.set(k, computed);
      return computed;
    }
    const response = column(target);
    const n = response.values.length;
    const totalSS = dot(response.values, response.values);
    if (n <= groups.length || totalSS === 0) {
      throw new Error(`GIES requires within-regime variation in untargeted observations of variable ${target}.`);
    }
    const cache = new Map<string, number>();
    return (inputs: readonly number[]): number => {
      const parents = [...inputs].sort((a, b) => a - b);
      const key = parents.join(",");
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      if (n - groups.length <= parents.length) {
        throw new Error(`Too few untargeted observations for the parent regression of variable ${target}.`);
      }
      const basis: Float64Array[] = [];
      for (const parent of parents) {
        const predictor = column(parent).values;
        const residuals = project(predictor, basis);
        const norm = Math.sqrt(dot(residuals, residuals));
        if (norm <= 64 * Number.EPSILON * Math.sqrt(dot(predictor, predictor))) {
          throw new Error(`Rank-deficient GIES parent regression at variable ${target}.`);
        }
        for (let i = 0; i < n; i++) residuals[i] = residuals[i]! / norm;
        basis.push(residuals);
      }
      const residuals = project(response.values, basis);
      const rss = dot(residuals, residuals);
      if (rss <= totalSS * (64 * Number.EPSILON) ** 2) {
        throw new Error(`GIES residual variance is numerically zero for variable ${target}.`);
      }
      const logVariance = Math.log(rss / n) + 2 * response.logScale;
      const score = -0.5 * n * (1 + logVariance) - penalty * (parents.length + 1);
      cache.set(key, score);
      return score;
    };
  });
  return (target: number, parents: readonly number[]) => localModels[target]!(parents);
}
