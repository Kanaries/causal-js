import { expect, it } from "vitest";
import { CausalGraph, DenseMatrix, discoverGraph, notears, stabilityAnalysis } from "../packages/causal/dist/index.js";
import { executeNodeAlgorithm } from "../packages/causal/dist/node/index.js";
import { detectWebRuntimeCapabilities, executeWebAlgorithm } from "../packages/causal/dist/web/index.js";

it("returns the same weighted linear DAG through browser, Node and task entry points", async () => {
  const rows = Array.from({ length: 360 }, (_, i) => {
    const x = Math.sin(0.321 * i);
    return [x, 1.8 * x + Math.cos(1.213 * i)];
  });
  const options = { data: new DenseMatrix(rows), nodeLabels: ["X", "Y"] };
  const discovery = { algorithm: "notears" as const, options };
  const fit = notears(options);
  expect(CausalGraph.fromShape(fit.graph).isParentOf("X", "Y")).toBe(true);
  expect(fit.weightedAdjacencyMatrix[0]![1]).toBeGreaterThan(0.3);
  expect(fit.diagnostics.acyclicity).toBeLessThanOrEqual(1e-8);
  expect(discoverGraph(discovery).graph).toEqual(fit.graph);
  expect(await executeNodeAlgorithm("notears", options)).toEqual(fit);
  const browser = detectWebRuntimeCapabilities({ navigator: { userAgent: "browser" } });
  expect(await executeWebAlgorithm("notears", options, browser)).toEqual(fit);
  const result = stabilityAnalysis({ discovery, bootstrapSamples: 2, seed: 9 });
  expect(result.runSummaries.every(summary => summary.graphKind === "dag")).toBe(true);
  expect(result.agent.provenance.configuration).toMatchObject({
    "options.lambda1": 0.1, "options.weightThreshold": 0.3
  });
});
