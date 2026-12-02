import { CausalGraph, DenseMatrix } from "@causal-js/core";
import { describe, expect, it } from "vitest";
import { notears } from "./notears";
import { createNormalSampler, mulberry32 } from "../../../tests/helpers/rng";
import { acyclicity, objective } from "./notears-objective";

function colliderData(): number[][] {
  let state = 41729;
  const noise = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return ((state + 0.5) / 2 ** 32 - 0.5) * Math.sqrt(12);
  };
  return Array.from({ length: 800 }, () => {
    const driver = noise();
    const other = noise();
    const mid = 1.2 * driver - 0.9 * other + noise();
    const leaf = 0.9 * mid + noise();
    return [leaf, other, driver, mid];
  });
}

describe("linear NOTEARS", () => {
  it("recovers the reference weighted collider and descendant in input units", () => {
    const rows = colliderData();
    const data = new DenseMatrix(rows);
    const result = notears({ data, nodeLabels: ["leaf", "other", "driver", "mid"] });
    // Zheng et al. notears/linear.py, loss_type='l2', lambda1=0.1 on these rows.
    const reference = [[0, 0, 0, 0], [0, 0, 0, -0.76277684], [0, 0, 0, 1.05690693], [0.84398463, 0, 0, 0]];
    for (const [i, row] of reference.entries()) for (const [j, weight] of row.entries()) {
      if (weight === 0) expect(result.weightedAdjacencyMatrix[i]![j]).toBe(0);
      else expect(Math.abs(result.weightedAdjacencyMatrix[i]![j]! - weight)).toBeLessThan(0.008);
    }
    const graph = CausalGraph.fromShape(result.graph);
    expect(graph.getKind()).toBe("dag");
    expect(graph.isParentOf("other", "mid")).toBe(true);
    expect(graph.getEdge("mid", "leaf")?.metadata?.weight).toBe(result.weightedAdjacencyMatrix[3]![0]);
    expect(graph.hasDirectedCycle()).toBe(false);
    expect(result.diagnostics).toMatchObject({ converged: true });
    expect(result.diagnostics.iterations).toBeGreaterThan(1);
    expect(result.diagnostics.innerIterations).toBeGreaterThan(result.diagnostics.iterations);
    expect(result.diagnostics.acyclicity).toBeLessThanOrEqual(1e-8);
    expect(result.diagnostics.loss).toBeGreaterThan(0);
    expect(data.toArray()).toEqual(rows);
  });

  it("respects translations and common units with a correspondingly scaled penalty", () => {
    const rows = colliderData();
    const a = notears({ data: new DenseMatrix(rows), lambda1: 0 });
    const scaled = rows.map(row => row.map((v, j) => (v + 17 * j) * 1e-6));
    const b = notears({ data: new DenseMatrix(scaled), lambda1: 0 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      expect(b.weightedAdjacencyMatrix[i]![j]).toBeCloseTo(a.weightedAdjacencyMatrix[i]![j]!, 3);
    }
    expect(b.diagnostics.l1Penalty).toBe(0);
    expect(b.diagnostics.loss / a.diagnostics.loss).toBeCloseTo(1e-12, 15);
  });

  it.each([0, 0.25])("fits small-variance signals beside a high-variance variable (coupling %s)", (coupling) => {
    const normal = createNormalSampler(mulberry32(157));
    const pairs = Array.from({ length: 180 }, () => {
      const x = normal();
      return [x, 2 * x + 0.7 * normal()] as const;
    });
    const signal = notears({ data: new DenseMatrix(pairs) }).weightedAdjacencyMatrix[0]![1]!;
    expect(signal).toBeGreaterThan(1.5);
    for (const scale of [1e2, 1e4, 1e6]) {
      // The contrast is exactly orthogonal to both columns when coupling is zero.
      // Otherwise corr(x,z) decreases as scale grows but cov(x,z) stays nonzero.
      const rows = pairs.flatMap(([x, y]) => [[x, y, -scale + coupling * x], [x, y, scale + coupling * x]]);
      const result = notears({ data: new DenseMatrix(rows) });
      expect(result.weightedAdjacencyMatrix[0]![1]).toBeCloseTo(signal, 3);
      expect(result.diagnostics.innerIterations).toBeGreaterThan(0);
    }
  });

  it("preserves integer variation through exactly representable large translations", () => {
    const random = mulberry32(300);
    const input = Array.from({ length: 300 }, () => {
      const x = Math.floor(10 * random()) - 5;
      return [x, 2 * x + Math.floor(7 * random()) - 3];
    });
    const translated = input.map(row => row.map(v => v + 8e15));
    expect(translated.map(row => row.map(v => v - 8e15))).toEqual(input);
    const baseline = notears({ data: new DenseMatrix(input) });
    expect(baseline.weightedAdjacencyMatrix[0]![1]).toBeGreaterThan(1.5);
    expect(notears({ data: new DenseMatrix(translated) })).toEqual(baseline);
  });

  it("keeps all isolated variables and solves the zero-weight optimum", () => {
    const data = new DenseMatrix([[1, 0], [3, 0], [5, 0]]);
    const result = notears({ data, maxIterations: 1, weightThreshold: 0 });
    expect(result.weightedAdjacencyMatrix).toEqual([[0, 0], [0, 0]]);
    expect(result.graph.edges).toEqual([]);
    expect(result.graph.nodes).toHaveLength(2);
    expect(result.diagnostics.loss).toBeCloseTo(4 / 3, 12);
    expect(result.diagnostics.acyclicity).toBe(0);
    expect(notears({ data: new DenseMatrix([[7], [7]]) }).weightedAdjacencyMatrix).toEqual([[0]]);
    expect(notears({ data: new DenseMatrix(colliderData()), lambda1: 1e6 }).graph.edges).toEqual([]);
  });

  it("rejects residual directed cycles even when the continuous stopping criterion passes", () => {
    expect(() => notears({ data: new DenseMatrix(colliderData()), weightThreshold: 0 })).toThrow(/directed cycle/);
  });

  it("reports exhausted optimization instead of emitting an unverified graph", () => {
    expect(() => notears({ data: new DenseMatrix(colliderData()), maxIterations: 1 })).toThrow(/failed to converge/);
  });

  it("rejects invalid input and unrepresentable covariance", () => {
    const data = new DenseMatrix([[0, 1], [2, 2]]);
    for (const options of [
      { lambda1: -1 }, { lambda1: NaN }, { weightThreshold: -1 }, { weightThreshold: Infinity },
      { maxIterations: 1.5 }, { hTolerance: 0 }, { hTolerance: NaN },
      { nodeLabels: ["x"] }, { nodeLabels: ["x", "x"] }, { nodeLabels: ["", "x"] }
    ]) expect(() => notears({ data, ...options })).toThrow();
    expect(() => notears({ data: new DenseMatrix([[1]]) })).toThrow(/two observations/);
    expect(() => notears({ data: new DenseMatrix([[2], [Infinity]]) })).toThrow(/finite observations/);
    expect(() => notears({ data: new DenseMatrix([[1e200], [-1e200]]) })).toThrow(/numeric range/);
    expect(() => notears({ data: new DenseMatrix([[1e-200], [-1e-200]]) })).toThrow(/numeric range/);
  });
});

describe("NOTEARS smooth acyclicity and objective", () => {
  it("measures tiny two-cycles and exactly vanishes for a DAG", () => {
    expect(acyclicity(Float64Array.from([0, 2, 0, 0]), 2).h).toBe(0);
    expect(acyclicity(Float64Array.from([0, 2, 3, 0]), 2).h).toBeCloseTo(2 * (Math.cosh(6) - 1), 10);
    const tiny = acyclicity(Float64Array.from([0, 1e-4, 1e-4, 0]), 2);
    expect(tiny.h / 1e-16).toBeCloseTo(1, 13);
  });

  it("matches finite differences for every smooth off-diagonal gradient component", () => {
    const w = Float64Array.from([0, -0.8, 0.4, 0.1, 0, 0.2, 0.7, -0.3, 0]);
    const gram = Float64Array.from([1, 0.2, -0.1, 0.2, 2, 0.4, -0.1, 0.4, 1.2]);
    const value = (v: Float64Array) => objective(v, gram, 3, 22, 1.75, 0);
    const baseline = value(w);
    const delta = 1e-6;
    for (let i = 0; i < 9; i++) {
      if (i % 4 === 0) continue;
      const left = w.slice(), right = w.slice();
      left[i]! -= delta;
      right[i]! += delta;
      const derivative = (value(right).value - value(left).value) / (2 * delta);
      expect(derivative).toBeCloseTo(baseline.gradient[i]!, 7);
    }
  });
});
