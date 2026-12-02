import { expect, it } from "vitest";
import { CausalGraph, DenseMatrix, GRAPH_KIND, discoverGraph, gies, stabilityAnalysis } from "../packages/causal/dist/index.js";
import { executeNodeAlgorithm } from "../packages/causal/dist/node/index.js";
import { detectWebRuntimeCapabilities, executeWebAlgorithm } from "../packages/causal/dist/web/index.js";

it("preserves an interventional orientation across public CPU and task entry points", async () => {
  const regimeIndex = Array.from({ length: 360 }, (_, i) => i % 2);
  const data = new DenseMatrix(regimeIndex.map((regime, i) => {
    const x = (regime ? 4 : 1) * Math.sin(i * 0.321);
    return [x, 1.8 * x + Math.cos(i * 1.213)];
  }));
  const options = { data, regimeIndex, interventionTargets: [[], [0]], nodeLabels: ["X", "Y"] };
  const fit = gies(options);
  const discovery = { algorithm: "gies" as const, options };
  expect(fit.graph.kind).toBe(GRAPH_KIND.interventionalEssential);
  expect(CausalGraph.fromShape(fit.graph).isParentOf("X", "Y")).toBe(true);
  expect(discoverGraph(discovery).graph).toEqual(fit.graph);
  expect(discoverGraph({ ...discovery, graphPreference: "dag" }).graph).toEqual(fit.dag);
  const fallback = discoverGraph({ ...discovery, graphPreference: "cpdag" });
  expect(fallback.primaryGraphField).toBe("graph");
  expect(fallback.agent.degradations.map(d => d.code)).toContain("graph_artifact_fallback");
  expect(await executeNodeAlgorithm("gies", options)).toEqual(fit);
  const browser = detectWebRuntimeCapabilities({ navigator: { userAgent: "browser" } });
  expect(await executeWebAlgorithm("gies", options, browser)).toEqual(fit);

  const result = stabilityAnalysis({ discovery, bootstrapSamples: 3, seed: 9, sampleFraction: 0.5 });
  expect(result.agent.provenance.configuration).toMatchObject({
    "options.regimeCounts": "[90,90]", "options.interventionTargets": "[[],[0]]",
    discoveryConfigurationsVary: false, customImplementation: false
  });
  expect(result.orientationStability[0]).toMatchObject({
    dominantOrientationFrequency: 1, dominantOrientation: { endpoint1: "tail", endpoint2: "arrow" }
  });
});
