import { describe, expect, it } from "vitest";
import { DenseMatrix } from "@causal-js/core";

import { createNormalSampler, mulberry32 } from "../../../tests/helpers/rng";
import { pcmciSeries } from "../../../tests/helpers/pcmci-series";
import { orientTimeSeriesGraph } from "./pcmci-orientation";
import { pcmciPlus } from "./pcmci-plus";

const fixture = pcmciSeries(createNormalSampler(mulberry32(1)));

describe("PCMCI+ with analytic ParCorr", () => {
  it("matches Tigramite 5.2.10.1 on PC1, MCI, a lagged collider and propagated contemporaneous direction", () => {
    const result = pcmciPlus({ data: new DenseMatrix(fixture), maxLag: 2 });
    expect(result.effectiveSamples).toBe(496);
    expect(result.laggedParents.map((parents) => parents.map(({ variable, lag }) => [variable, lag])))
      .toEqual([[[0, 1]], [], [[0, 2]], [[0, 2]], []]);
    // Independent reference runner: tests/python/fixtures/pcmci_reference.py.
    const expected = [
      [0, 0, 1, 0.4750129519234456, 3.165413217378615e-29],
      [0, 2, 2, 0.31249550943742027, 1.1884059509184644e-12],
      [1, 2, 0, -0.3861832923478852, 5.122337011948779e-19],
      [2, 3, 0, 0.6378493400284958, 8.869540850086606e-58]
    ] as const;
    expect(result.edges).toHaveLength(expected.length);
    for (const [source, target, lag, value, p] of expected) {
      const edge = result.edges.find((edge) => edge.source === source && edge.target === target && edge.lag === lag)!;
      expect([edge.sourceEndpoint, edge.targetEndpoint]).toEqual(["tail", "arrow"]);
      expect(edge.partialCorrelation).toBeCloseTo(value, 11);
      expect(Math.log(edge.pValue)).toBeCloseTo(Math.log(p), 9);
    }
  });

  it("preserves graph, screening, MCI correlations and significance across extreme measurement units", () => {
    const original = pcmciPlus({ data: new DenseMatrix(fixture), maxLag: 2 });
    const units = [1e-210, 1e190, 1e-190, 1e210, 1];
    const scaled = new DenseMatrix(fixture.map((row) => row.map((value, i) => value * units[i]!)));
    const result = pcmciPlus({ data: scaled, maxLag: 2 });
    expect(result.laggedParents).toEqual(original.laggedParents);
    expect(result.ambiguousTriples).toEqual(original.ambiguousTriples);
    expect(result.edges).toHaveLength(original.edges.length);
    for (const [index, edge] of original.edges.entries()) {
      const { pValue, partialCorrelation, ...link } = result.edges[index]!;
      expect(edge).toMatchObject(link);
      expect(partialCorrelation).toBeCloseTo(edge.partialCorrelation, 12);
      expect(Math.log(pValue)).toBeCloseTo(Math.log(edge.pValue), 10);
    }
  });

  it("rejects blank, non-string, duplicate and missing node labels", () => {
    const rows = new DenseMatrix(fixture.map((r) => [r[0]!, r[1]!]));
    for (const nodeLabels of [["a", " "], ["", "a"], ["a", "a"], [3, "a"], Array(2)]) {
      expect(() => pcmciPlus({ data: rows, maxLag: 2, nodeLabels: nodeLabels as string[] })).toThrow(/node label/);
    }
  });

  it("preserves lag signs and endpoints through a column permutation", () => {
    const order = [2, 4, 0, 3, 1];
    const permuted = new DenseMatrix(fixture.map((row) => order.map((i) => row[i]!)));
    const labels = order.map((i) => String(i));
    const result = pcmciPlus({ data: permuted, nodeLabels: labels, maxLag: 2 });
    expect(result.edges.map((edge) => [labels[edge.source], labels[edge.target], edge.lag].join("/")).sort())
      .toEqual(["0/0/1", "0/2/2", "1/2/0", "2/3/0"]);
    expect(result.nodeLabels).toEqual(labels);
  });

  it("retains unresolved contemporaneous endpoints and the lag unit", () => {
    const normal = createNormalSampler(mulberry32(8));
    const data = new DenseMatrix(Array.from({ length: 400 }, () => {
      const x = normal();
      return [x, 0.8 * x + normal()];
    }));
    const result = pcmciPlus({ data, maxLag: 1, alpha: 0.001 });
    expect(result.edges).toHaveLength(1);
    expect(result.edges[0]).toMatchObject({ source: 0, target: 1, lag: 0, sourceEndpoint: "circle", targetEndpoint: "circle" });
  });

  it("marks a majority tie ambiguous and preserves conflicting orientation proposals", () => {
    // Two lagged parents lead to opposite collider proposals on 0 o-o 1.
    const skeleton = [new Map([[1, true], [2, true]]), new Map([[0, true], [3, true]])];
    const conflicts = orientTimeSeriesGraph(skeleton, (_i, _j, subset) => subset.length === 0);
    expect(conflicts.marks[0]![1]).toBe("x-x");
    const ambiguous = orientTimeSeriesGraph(skeleton, () => true);
    expect(ambiguous.marks[0]![1]).toBe("o-o");
    expect(ambiguous.ambiguousTriples).toHaveLength(2);
  });

  it("rejects invalid lags, incomplete samples, constants and inadequate degrees of freedom", () => {
    const data = new DenseMatrix(fixture);
    expect(() => pcmciPlus({ data, maxLag: 0 })).toThrow(/positive integer/);
    expect(() => pcmciPlus({ data, maxLag: 249 })).toThrow(/observations/);
    expect(() => pcmciPlus({ data, maxLag: 1, alpha: Number.NaN })).toThrow(/alpha/);
    expect(() => pcmciPlus({ data, maxLag: 1, nodeLabels: ["a"] })).toThrow(/label/);
    const incomplete = new DenseMatrix([[NaN], ...fixture.slice(1).map((row) => [row[0]!])]);
    expect(() => pcmciPlus({ data: incomplete, maxLag: 1 })).toThrow(/finite/);
    expect(() => pcmciPlus({ data: new DenseMatrix([[1], [1], [1], [1], [1]]), maxLag: 1 })).toThrow(/nonconstant/);
  });
});
