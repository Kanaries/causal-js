import { describe, expect, it } from "vitest";
import { CausalGraph, DenseMatrix } from "@causal-js/core";

import { createNormalSampler, mulberry32 } from "../../../tests/helpers/rng";
import { emptyGraph, interventionalEssential, type Adjacency } from "./gies-graph";
import { makeGiesScore } from "./gies-score";
import { gies } from "./gies";

function turningFixture() {
  const random = mulberry32(20);
  const noise = createNormalSampler(random);
  const weights = Array.from({ length: 6 }, (_, j) =>
    Array.from({ length: j }, () => random() < 0.55 ? (2 * random() - 1) * 1.6 : 0));
  const interventionTargets = [[], [2], [4, 5]];
  const rows: number[][] = [];
  const regimeIndex: number[] = [];
  for (const [r, targets] of interventionTargets.entries()) {
    for (let t = 0; t < 55; t++) {
      const row: number[] = [];
      for (let j = 0; j < 6; j++) {
        let value = noise();
        if (targets.includes(j)) value = 1.5 * value + 0.7;
        else for (let k = 0; k < j; k++) value += weights[j]![k]! * row[k]!;
        row.push(value);
      }
      rows.push(row);
      regimeIndex.push(r);
    }
  }
  return { data: new DenseMatrix(rows), interventionTargets, regimeIndex };
}

function twoVariableFit(design: number[][]) {
  const noise = createNormalSampler(mulberry32(92));
  const rows: number[][] = [];
  const regimeIndex: number[] = [];
  for (const [r, targets] of design.entries()) {
    for (let i = 0; i < 360; i++) {
      const x = (targets.includes(0) ? 3 : 1) * noise();
      const y = targets.includes(1) ? noise() : x + 0.5 * noise();
      rows.push([x, y]);
      regimeIndex.push(r);
    }
  }
  return { data: new DenseMatrix(rows), interventionTargets: design, regimeIndex, nodeLabels: ["X", "Y"] };
}

describe("GIES on known perfect interventions", () => {
  it("distinguishes observational, single-target and jointly-targeted equivalence", () => {
    for (const targets of [[[]], [[], [0, 1]]]) {
      const { graph } = gies(twoVariableFit(targets));
      expect(graph.edges).toEqual([{ node1: "X", node2: "Y", endpoint1: "tail", endpoint2: "tail" }]);
      expect(graph.interventionTargets).toEqual(targets);
    }
    const fit = gies(twoVariableFit([[], [0]]));
    expect(fit.graph).toBe(fit.interventionalEssentialGraph);
    expect(fit.graph.kind).toBe("interventional-essential");
    expect(fit.graph.metadata?.interventionTargets).toEqual([[], [0]]);
    expect(CausalGraph.fromShape(fit.graph).isParentOf("X", "Y")).toBe(true);
    expect(CausalGraph.fromShape(fit.dag).isParentOf("X", "Y")).toBe(true);
    expect(fit.dag.kind).toBe("dag");
    expect(gies(twoVariableFit([[0], [1]])).graph.edges).toEqual(fit.graph.edges);
  });

  it("matches Python gies 0.0.3 on a turn followed by renewed insertion and deletion", () => {
    const fit = gies(turningFixture());
    const turn = fit.moves.findIndex((move) => move.phase === "turning");
    expect(fit.moves[turn]).toMatchObject({ phase: "turning", from: 0, to: 5 });
    expect(fit.moves[turn]!.delta).toBeCloseTo(10.267635278102894, 9);
    expect(fit.moves.slice(turn + 1).map((m) => m.phase)).toEqual(["forward", "backward"]);
    expect([fit.forwardSteps, fit.backwardSteps, fit.turningSteps]).toEqual([12, 2, 1]);
    // gies.fit_bic(envs, targets) vs. phases=['forward','backward'] on this same fixture.
    expect(fit.score).toBeCloseTo(-460.95932151417804, 9);
    expect(fit.score - fit.moves.slice(turn).reduce((sum, m) => sum + m.delta, 0))
      .toBeCloseTo(-480.41311182311875, 9);
    const arrows = CausalGraph.fromShape(fit.graph).getDirectedEdgePairs().map(({ from, to }) => from + ">" + to).sort();
    expect(arrows).toEqual(["X1>X3", "X1>X4", "X1>X5", "X1>X6", "X2>X3", "X2>X5", "X2>X6", "X3>X4", "X3>X5", "X3>X6"]);
  });

  it("drops only observations targeting the response and retains parents' experimental values", () => {
    const data = new DenseMatrix([[-1,-3], [0,0], [1,2], [-3,1], [0,0], [3,1], [-5,-8], [0,1], [5,12]]);
    const groups = [[0,1,2], [3,4,5], [6,7,8]], targets = [[], [1], [0]];
    const local = makeGiesScore(data, groups, targets);
    // Direct regression of Y on X in environments 0 and 2, after centering each.
    const sxx = 52, sxy = 105, syy = 12 + 2 / 3 + 200 + 2 / 3;
    const expected = -3 * (1 + Math.log((syy - sxy ** 2 / sxx) / 6)) - Math.log(9);
    expect(local(1, [0])).toBeCloseTo(expected, 9);
    const mutated = new DenseMatrix(data.toArray().map(([x,y], i) => i >= 3 && i < 6 ? [x!, 1e6 * y!] : [x!, y!]));
    expect(makeGiesScore(mutated, groups, targets)(1, [0])).toEqual(local(1, [0]));
  });

  it("keeps the class after scaling units, shifting regime means, and interleaving rows", () => {
    const o = turningFixture();
    const fit = gies(o);
    const ids = Array.from({ length: o.data.rows }, (_, i) => (i * 37) % o.data.rows);
    const units = [1e-202, 1e201, 1e-103, 1e80, 1, 1e-20];
    const data = new DenseMatrix(ids.map((i) => o.data.row(i).map((v, j) => (v + 10 * o.regimeIndex[i]!) * units[j]!)));
    const scaled = gies({ ...o, data, regimeIndex: ids.map((i) => o.regimeIndex[i]!) });
    expect(scaled.graph.edges).toEqual(fit.graph.edges);
    for (const [i, m] of scaled.moves.entries()) expect(m.delta).toBeCloseTo(fit.moves[i]!.delta, 8);
  });

  it("rejects undescribed rows, empty regimes, invalid targets, and nonconservative designs", () => {
    const o = twoVariableFit([[0], [1]]);
    expect(() => gies({ ...o, interventionTargets: [[0],[0,1]] })).toThrow(/conservative/);
    expect(() => gies({ ...o, interventionTargets: [[], [0,0]] })).toThrow(/unique/);
    expect(() => gies({ ...o, interventionTargets: [[], [2]] })).toThrow(/column/);
    expect(() => gies({ ...o, interventionTargets: [[], [1], [0]] })).toThrow(/observed rows/);
    expect(() => gies({ ...o, regimeIndex: [] })).toThrow(/one regime/);
    expect(() => gies({ ...o, nodeLabels: ["X", " "] })).toThrow(/label/);
  });
});

// Independent definition (Theorem 10): ordinary skeleton and v-structures,
// plus the mutilated skeleton for each regime. Union directed edges across all
// matching DAGs to obtain their essential graph without using GIES orientation rules.
function fourNodeDags(): Adjacency[] {
  const result: Adjacency[] = [];
  for (let code = 0; code < 3 ** 6; code++) {
    const dag = emptyGraph(4);
    let digits = code;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const mark = digits % 3;
      if (mark === 1) dag[i]![j] = 1;
      if (mark === 2) dag[j]![i] = 1;
      digits = Math.floor(digits / 3);
    }
    const pending = new Set([0,1,2,3]);
    while (pending.size) {
      const root = [...pending].find((j) => [...pending].every((i) => !dag[i]![j]));
      if (root === undefined) break;
      pending.delete(root);
    }
    if (!pending.size) result.push(dag);
  }
  return result;
}

it("matches exact I-MEC enumeration for all 543 four-node DAGs under three intervention designs", () => {
  const dags = fourNodeDags();
  expect(dags).toHaveLength(543);
  for (const design of [[[]], [[], [0]], [[0,1], [2,3]]]) {
    const groups = new Map<string, Adjacency[]>();
    const separated = emptyGraph(4);
    for (const dag of dags) {
      const bits: number[] = [];
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        bits.push(+(!!(dag[i]![j] || dag[j]![i])));
        for (const set of design) {
          bits.push(+((!!dag[i]![j] && !set.includes(j)) || (!!dag[j]![i] && !set.includes(i))));
          if (set.includes(i) !== set.includes(j)) separated[i]![j] = separated[j]![i] = 1;
        }
        for (let k = 0; k < 4; k++) bits.push(+(!dag[i]![j] && !dag[j]![i] && !!dag[i]![k] && !!dag[j]![k]));
      }
      const key = bits.join("");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(dag);
    }
    for (const group of groups.values()) {
      const union = emptyGraph(4);
      for (const dag of group) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        if (dag[i]![j]) union[i]![j] = 1;
      }
      for (const dag of group) expect(interventionalEssential(dag, separated)).toEqual(union);
    }
  }
});
