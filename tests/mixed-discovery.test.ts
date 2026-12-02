import { describe, expect, it } from "vitest";
import {
  DegenerateGaussianLrt, DenseMatrix, discoverGraph, encodeMixedData, executeSerializablePcTask,
  fci, pc, stabilityAnalysis
} from "@kanaries/causal";

const types = ["continuous", "categorical", "continuous", "categorical"] as const;
const rows = Array.from({ length: 144 }, (_, i) => {
  const channel = (i * 7 + Math.floor(i / 4)) % 3;
  const paid = (i * 3 + Math.floor(i / 7)) % 2;
  const cost = Math.sin(i * 0.93) + 0.2 * channel;
  return [cost, channel, Math.cos(i * 0.51) + 0.19 * cost + 0.04 * paid, paid];
});
const data = new DenseMatrix(rows);
const ciTest = new DegenerateGaussianLrt(data, { columnTypes: types });

describe("mixed table discovery", () => {
  it("agrees with Gaussian log likelihoods from NumPy slogdet and exact chi-square tails", () => {
    // Explicit K-1 indicators; n*(logdet(XZ)+logdet(YZ)-logdet(Z)-logdet(XYZ)).
    expect(ciTest.test(0, 1)).toBeCloseTo(0.0226803615163966, 11);
    expect(ciTest.test(0, 1, [2, 3])).toBeCloseTo(0.009622177009391136, 11);
    expect(ciTest.test(0, 2, [1, 3])).toBeCloseTo(0.009976932694578175, 11);
    expect(ciTest.test(1, 3, [0, 2])).toBeCloseTo(0.39136334747286927, 11);
    expect(ciTest.test(1, 0, [3, 2])).toBe(ciTest.test(0, 1, [2, 3]));
  });

  it("preserves the inference after changing nominal reference levels, labels and measurement units", () => {
    const renamed = encodeMixedData([...rows].reverse().map(([x, a, y, b]) =>
      [x! * 1e90, ["web", "store", "phone"][a!]!, y! * 1e-130, Boolean(b)]), types);
    const other = new DegenerateGaussianLrt(renamed, { columnTypes: types });
    expect(other.test(0, 1, [2, 3])).toBeCloseTo(ciTest.test(0, 1, [2, 3]), 11);
    for (const search of [pc, fci]) {
      expect(search({ data: renamed, ciTest: other }).graph.edges).toEqual(search({ data, ciTest }).graph.edges);
    }
  });

  it("accepts the worker protocol and preserves the schema across bootstrap samples", () => {
    const options = { columnTypes: types, minCategoryCount: 4 };
    const discovery = { algorithm: "pc" as const, options: { data, ciTest: new DegenerateGaussianLrt(data, options) } };
    const local = discoverGraph(discovery);
    expect(executeSerializablePcTask({ data: rows, ciTest: { kind: "dg-lrt", options } }).graph.edges).toEqual(local.graph.edges);
    const stability = stabilityAnalysis({ discovery, bootstrapSamples: 3 });
    expect(stability.runSummaries).toHaveLength(3);
    expect(local.agent.provenance.configuration["options.ciTest.columnTypes"]).toBe(JSON.stringify(types));
  });

  it("rejects unidentified designs, invalid measurement declarations and sparse categories", () => {
    const binary = { columnTypes: ["continuous", "categorical"] as const };
    expect(() => encodeMixedData([[1, "yes"], ["oops", "no"]], binary.columnTypes)).toThrow(/continuous/);
    expect(() => encodeMixedData([[1, NaN]], binary.columnTypes)).toThrow(/invalid/i);
    expect(() => new DegenerateGaussianLrt(data, { columnTypes: ["categorical"] })).toThrow(/column type/);
    expect(() => new DegenerateGaussianLrt(new DenseMatrix([[1, 0], [2, 0], [3, 1]]), binary)).toThrow(/rare/);
    const duplicate = new DenseMatrix(rows.map(row => [row[0]!, row[0]!]));
    expect(() => new DegenerateGaussianLrt(duplicate, { columnTypes: ["continuous", "continuous"] }).test(0, 1)).toThrow(/singular/);
    expect(() => ciTest.test(1, 2, [1])).toThrow(/indices/);
    expect(() => ciTest.test(-1, 0)).toThrow(/indices/);
  });
});
