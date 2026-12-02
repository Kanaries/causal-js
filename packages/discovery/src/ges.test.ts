import { describe, expect, it } from "vitest";

import type { LocalScoreFunction } from "@causal-js/core";
import { BDeuScore, DenseMatrix, GaussianBicScore } from "@causal-js/core";

import { mulberry32, createNormalSampler } from "../../../tests/helpers/rng";
import { ges } from "./ges";

function buildChainData(sampleSize: number): DenseMatrix {
  const rows = Array.from({ length: sampleSize }, (_, index) => {
    const t = index + 1;
    const x = Math.sin(t / 4) + Math.cos(t / 15);
    const z = 0.9 * x + Math.sin(t / 9) * 0.03;
    const y = -0.8 * z + Math.cos(t / 7) * 0.03;
    return [x, y, z];
  });

  return new DenseMatrix(rows);
}

class MockLocalScore implements LocalScoreFunction {
  readonly name = "mock";

  private readonly values = new Map<string, number>([
    ["0|", 0],
    ["0|1", -4],
    ["0|2", -6],
    ["0|1,2", -20],
    ["1|", 0],
    ["1|0", -7],
    ["1|2", -3],
    ["1|0,2", -12],
    ["2|", 0]
  ]);

  score(node: number, parents: readonly number[]): number {
    const key = `${node}|${[...parents].sort((left, right) => left - right).join(",")}`;
    return this.values.get(key) ?? 0;
  }
}

class MockSubsetInsertScore implements LocalScoreFunction {
  readonly name = "mock-subset-insert";

  private readonly values = new Map<string, number>([
    ["0|", 0],
    ["0|1", -1],
    ["1|", 0],
    ["1|0", -2],
    ["1|2", -5],
    ["1|0,2", -12],
    ["2|", 0]
  ]);

  score(node: number, parents: readonly number[]): number {
    const key = `${node}|${[...parents].sort((left, right) => left - right).join(",")}`;
    return this.values.get(key) ?? 0;
  }
}

describe.each(["ges", "fges"] as const)("%s", (engine) => {
  it("recovers the correct skeleton on a simple chain", () => {
    const data = buildChainData(220);
    const score = new GaussianBicScore(data);

    const result = ges({
      engine,
      data,
      score,
      nodeLabels: ["X", "Y", "Z"]
    });

    expect(result.cpdag.edges).toEqual([
      { node1: "X", node2: "Z", endpoint1: "tail", endpoint2: "tail" },
      { node1: "Y", node2: "Z", endpoint1: "tail", endpoint2: "tail" }
    ]);
    expect(result.cpdag.kind).toBe("cpdag");
    expect(result.cpdag.metadata?.algorithm).toBe("ges");
    expect(result.dag.kind).toBe("dag");
    expect(result.forwardSteps).toBeGreaterThan(0);
  });

  it("preserves the target structure under stricter operator legality", () => {
    const data = new DenseMatrix([
      [0, 0, 0],
      [1, 1, 1]
    ]);

    const result = ges({
      engine,
      data,
      score: new MockLocalScore(),
      nodeLabels: ["A", "B", "C"]
    });

    expect(result.dag.edges).toEqual([
      { node1: "A", node2: "B", endpoint1: "arrow", endpoint2: "tail" },
      { node1: "A", node2: "C", endpoint1: "arrow", endpoint2: "tail" },
      { node1: "B", node2: "C", endpoint1: "arrow", endpoint2: "tail" }
    ]);
  });

  it("exercises the backward (delete) phase and matches causal-learn's score", () => {
    // Diamond SEM X1 -> {X2, X3} -> X4: forward search overshoots and the
    // backward phase must delete edges. Golden score from causal-learn GES
    // (local_score_BIC) on the identical seeded dataset:
    // -5689.391064347512.
    const rnd = createNormalSampler(mulberry32(17));
    const rows: number[][] = [];
    for (let index = 0; index < 1500; index += 1) {
      const x0 = rnd();
      const x1 = 0.8 * x0 + 0.6 * rnd();
      const x2 = 0.8 * x0 + 0.6 * rnd();
      const x3 = 0.7 * x1 + 0.7 * x2 + 0.4 * rnd();
      rows.push([x0, x1, x2, x3]);
    }
    const data = new DenseMatrix(rows);

    const result = ges({ engine, data, score: new GaussianBicScore(data) });

    expect(result.backwardSteps).toBeGreaterThan(0);
    expect(result.score).toBeCloseTo(-5689.391064347512, 6);
    // CPDAG: X1—X2, X1—X3 undirected; X2 -> X4 <- X3 compelled v-structure.
    const directed = result.cpdag.edges
      .filter((edge) => edge.endpoint1 === "arrow" || edge.endpoint2 === "arrow")
      .map((edge) => (edge.endpoint2 === "arrow" ? `${edge.node1}->${edge.node2}` : `${edge.node2}->${edge.node1}`));
    expect(directed.sort()).toEqual(["X2->X4", "X3->X4"]);
    expect(result.cpdag.edges).toHaveLength(4);
  });

  it("completes on data containing a duplicated column", () => {
    // A duplicated column makes conditional variances degenerate; the BIC
    // score must clamp instead of throwing so GES can finish.
    const rows = Array.from({ length: 120 }, (_, index) => {
      const t = index + 1;
      const x = Math.sin(t / 4) + Math.cos(t / 15);
      const y = -0.8 * x + Math.cos(t / 7) * 0.03;
      return [x, y, x];
    });
    const data = new DenseMatrix(rows);

    const result = ges({ engine, data, score: new GaussianBicScore(data) });

    expect(result.cpdag.kind).toBe("cpdag");
    expect(Number.isFinite(result.score)).toBe(true);
  });

  it("evaluates insert operators with non-empty T subsets", () => {
    const data = new DenseMatrix([
      [0, 0, 0],
      [1, 1, 1]
    ]);

    const result = ges({
      engine,
      data,
      score: new MockSubsetInsertScore(),
      nodeLabels: ["A", "B", "C"]
    });

    expect(result.forwardSteps).toBe(2);
    expect(result.dag.edges.map((edge) => [edge.node1, edge.node2].sort().join("-")).sort()).toEqual([
      "A-B",
      "B-C"
    ]);
  });
});

it.each([0, 1])("enforces an explicit maxParents of %i on inserted parent sets", (maxParents) => {
  const parentCounts: number[] = [];
  const score = { name: "prefer-edges", score: (_node: number, parents: readonly number[]) => {
    parentCounts.push(parents.length);
    return -parents.length;
  } };
  const data = new DenseMatrix([[1, 2, 3]]);
  const result = ges({ data, score, maxParents });
  expect(result.dag.edges).toHaveLength(maxParents === 0 ? 0 : 2);
  expect(Math.max(...parentCounts)).toBeLessThanOrEqual(maxParents);
});


describe("incremental GES search", () => {
  it("retains the exhaustive tie order across independent target caches", () => {
    const data = new DenseMatrix([[1, 2, 3, 4, 5]]);
    const score = { name: "tied improvements", score: (_node: number, parents: readonly number[]) => -parents.length };
    const result = ges({ data, score, maxParents: 1, engine: "fges" });
    expect(result).toEqual(ges({ data, score, maxParents: 1 }));
    expect(result.cpdag.edges.map(edge => [edge.node1, edge.node2])).toEqual([
      ["X1", "X2"], ["X1", "X3"], ["X1", "X4"], ["X1", "X5"]
    ]);
    expect(ges({ data, score, engine: "fges", maxParents: 0 }).cpdag.edges).toEqual([]);
  });

  it.each([3, 12, 35, 99])("preserves multi-step CPDAG orientations and scores (seed %i)", (seed) => {
    const normal = createNormalSampler(mulberry32(seed));
    const data = new DenseMatrix(Array.from({ length: 700 }, () => {
      const a = normal();
      const b = normal();
      const c = a + b + 0.5 * normal();
      const d = 0.8 * c + 0.5 * normal();
      const e = b - d + 0.5 * normal();
      const f = a + d + 0.5 * normal();
      const g = f - e + 0.5 * normal();
      return [g, f, e, d, c, b, a];
    }));
    const result = ges({ data, score: new GaussianBicScore(data), engine: "fges" });
    expect(result.forwardSteps).toBeGreaterThan(5);
    expect(result.cpdag.edges.some(edge => edge.endpoint1 === "arrow" || edge.endpoint2 === "arrow")).toBe(true);
    expect(result).toEqual(ges({ data, score: new GaussianBicScore(data) }));

    const binary = new DenseMatrix(data.toArray().map(row => row.map(v => Number(v > 0))));
    const options = { data: binary, maxParents: 2 };
    expect(ges({ ...options, score: new BDeuScore(binary), engine: "fges" }))
      .toEqual(ges({ ...options, score: new BDeuScore(binary) }));
  });

  it("reuses candidates for untouched targets during sparse search", () => {
    const data = new DenseMatrix([Array.from({ length: 16 }, (_, index) => index)]);
    const run = (engine: "ges" | "fges") => {
      let calls = 0;
      const score = { name: "independent pairs", score: (node: number, parents: readonly number[]) => {
        calls++;
        return parents.length - (parents.includes(node ^ 1) ? 5 : 0);
      } };
      return { result: ges({ data, score, engine }), calls };
    };
    const baseline = run("ges");
    const incremental = run("fges");
    expect(incremental.result.cpdag.edges).toHaveLength(8);
    expect(incremental.result).toEqual(baseline.result);
    expect(incremental.calls).toBeLessThan(baseline.calls / 2);
  });
});
