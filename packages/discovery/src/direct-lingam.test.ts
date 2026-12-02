import { CausalGraph, DenseMatrix } from "@causal-js/core";
import { describe, expect, it } from "vitest";

import { directLingam } from "./direct-lingam";

// Structural order is deliberately different from column order.
function chainRows(): number[][] {
  let state = 54321;
  const noise = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return -Math.log((state + 0.5) / 2 ** 32) - 1;
  };
  return Array.from({ length: 800 }, () => {
    const root = noise();
    const middle = 1.2 * root + noise();
    const leaf = -0.8 * middle + noise();
    return [leaf, root, middle];
  });
}

describe("DirectLiNGAM", () => {
  it("recovers a sparse non-Gaussian chain and returns original-unit OLS coefficients", () => {
    const rows = chainRows();
    const options = { data: new DenseMatrix(rows), nodeLabels: ["leaf", "root", "middle"] };
    const result = directLingam(options);
    expect(result.causalOrder).toEqual([1, 2, 0]);
    expect(result.graph.kind).toBe("dag");
    expect(result.graph.edges).toHaveLength(2);
    expect(result.adjacencyMatrix[0]![1]).toBe(0);
    // Independent reference from Python lingam 1.13.0 (pwling, sklearn 1.9.1).
    expect(result.adjacencyMatrix[0]![2]).toBeCloseTo(-0.7988471499887768, 10);
    expect(result.adjacencyMatrix[2]![1]).toBeCloseTo(1.1674984713927627, 10);
    const graph = CausalGraph.fromShape(result.graph);
    expect(graph.isParentOf("middle", "leaf")).toBe(true);
    expect(graph.getEdge("root", "middle")?.metadata?.weight).toBe(result.adjacencyMatrix[2]![1]);
    expect(directLingam(options)).toEqual(result);
    expect(options.data.toArray()).toEqual(rows);
  });

  it("keeps the order and support after changing column units and shifts", () => {
    const rows = chainRows();
    const baseline = directLingam({ data: new DenseMatrix(rows) });
    const scaled = rows.map(([leaf, root, middle]) => [10 - 3 * leaf!, 2 * root! - 8, 5 * middle! + 4]);
    const result = directLingam({ data: new DenseMatrix(scaled) });
    expect(result.causalOrder).toEqual(baseline.causalOrder);
    expect(result.adjacencyMatrix[0]![1]).toBe(0);
    expect(result.adjacencyMatrix[0]![2]).toBeCloseTo(-3 / 5 * baseline.adjacencyMatrix[0]![2]!, 10);
    expect(result.adjacencyMatrix[2]![1]).toBeCloseTo(5 / 2 * baseline.adjacencyMatrix[2]![1]!, 10);
  });

  it("retains representable weights when an intermediate original-unit product would overflow", () => {
    let state = 11;
    function sample() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.sqrt((state + 0.5) / 2 ** 32) - 2 / 3;
    }
    const rows = Array.from({ length: 1500 }, () => {
      const a = sample(), b = a + 0.08 * sample();
      return [a, b, 40 * (b - a) + sample()];
    });
    const baseline = directLingam({ data: new DenseMatrix(rows) });
    const scaled = directLingam({ data: new DenseMatrix(rows.map(row => row.map(x => x * 4e307))) });
    expect(scaled.causalOrder).toEqual(baseline.causalOrder);
    for (const [i, row] of baseline.adjacencyMatrix.entries()) {
      for (const [j, weight] of row.entries()) expect(scaled.adjacencyMatrix[i]![j]).toBeCloseTo(weight, 8);
    }
    const tinyWeights = directLingam({ data: new DenseMatrix(rows.map(([a, b, c]) =>
      [a! * 1e199, b! * 1e199, c! * 4e-125])) });
    expect(tinyWeights.adjacencyMatrix[2]!.map(x => x / Number.MIN_VALUE)).toEqual([-33, 33, 0]);
  });

  it("accepts a single variable and retains both independent variables with no edges", () => {
    expect(directLingam({ data: new DenseMatrix([[1], [2]]) }).adjacencyMatrix).toEqual([[0]]);
    const independent = new DenseMatrix([-1, 0, 2].flatMap(x => [-3, 1, 2].map(y => [x, y])));
    expect(directLingam({ data: independent }).adjacencyMatrix).toEqual([[0, 0], [0, 0]]);
  });

  it.each([
    { rows: [[1, 2], [3, 4]], error: /more observations/i },
    { rows: [[NaN], [2]], error: /finite/i },
    { rows: [[0], [Infinity]], error: /finite/i },
    { rows: [[1], [1]], error: /nonconstant/i },
    { rows: [[2, 6], [3, 8], [4, 10]], error: /collinear/i }
  ])("rejects degenerate or invalid input", ({ rows, error }) => {
    expect(() => directLingam({ data: new DenseMatrix(rows) })).toThrow(error);
  });

  it.each([["short"], ["duplicate", "duplicate"], ["ok", " "]])("rejects invalid labels", (...labels) => {
    const data = new DenseMatrix([[0, 1], [1, 2], [-1, 1]]);
    expect(() => directLingam({ data, nodeLabels: labels })).toThrow(/label/);
  });
});
