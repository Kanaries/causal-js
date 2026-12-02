import { expect, it } from "vitest";

import { DenseMatrix, directLingam, discoverGraph, stabilityAnalysis } from "../packages/causal/src";
import { executeNodeAlgorithm } from "../packages/node/src";
import { detectWebRuntimeCapabilities, executeWebAlgorithm } from "../packages/web/src";

it("routes DirectLiNGAM through discovery, stability and the Node/browser CPU executors", async () => {
  const options = { data: new DenseMatrix([[0, 1], [1, 1], [2, -1], [1, 4], [3, 7], [-2, -1]]) };
  const expected = directLingam(options);
  const discovery = { algorithm: "direct-lingam" as const, options };
  expect(discoverGraph(discovery).graph).toEqual(expected.graph);
  const stability = stabilityAnalysis({ discovery, bootstrapSamples: 2, replace: false });
  expect(stability.runSummaries).toHaveLength(2);
  expect(stability.edgeFrequency[0]!.adjacencyFrequency).toBe(expected.graph.edges.length);
  expect(await executeNodeAlgorithm("direct-lingam", options)).toEqual(expected);
  const browser = detectWebRuntimeCapabilities({ navigator: { userAgent: "browser" } });
  expect(await executeWebAlgorithm("direct-lingam", options, browser)).toEqual(expected);
});
