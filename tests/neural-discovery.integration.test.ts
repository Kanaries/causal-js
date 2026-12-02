import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";

it("keeps neural discovery opt-in across all published ESM and CJS entry points", async () => {
  const require = createRequire(import.meta.url);
  for (const entry of ["index", "web/index", "node/index"]) {
    const file = resolve("packages/causal/dist", entry);
    const entries = [await import(pathToFileURL(file + ".js").href), require(file + ".cjs")];
    for (const api of entries) {
      if (entry !== "node/index") {
        expect(api.discoverNeuralGraph).toBeUndefined();
        continue;
      }
      expect(api.neuralDiscoveryAlgorithms).toEqual(["notears-mlp", "gran-dag", "dag-gnn", "cgnn", "sam"]);
      await expect(api.discoverNeuralGraph({ algorithm: "cgnn", data: [[1, 2], [3, 4]] })).rejects.toMatchObject({ code: "invalid_neural_input" });
    }
  }
});

const mpsPython = process.env.CAUSAL_JS_MPS_PYTHON;
it.skipIf(!mpsPython)("trains both CDT estimators on Apple MPS through the built Node entry", async () => {
  const { discoverNeuralGraph } = await import(pathToFileURL(resolve("packages/causal/dist/node/index.js")).href);
  const data = Array.from({ length: 48 }, (_, i) => {
    const x = Math.sin(0.37 * i);
    return [x, x * x + 0.1 * Math.cos(1.13 * i)];
  });
  for (const options of [
    { algorithm: "cgnn", skeleton: [[0, 1], [1, 0]] },
    // A high cutoff lets this short training smoke test exercise SAM's DAG output.
    { algorithm: "sam", threshold: 1 }
  ]) {
    const fit = await discoverNeuralGraph({ ...options, data, device: "mps", pythonExecutable: mpsPython, iterations: 3, runs: 1, seed: 37 });
    expect(fit).toMatchObject({ device: "mps", backend: "cdt", graph: { kind: "dag", metadata: { device: "mps" } } });
    expect(fit.edgeScores.flat()).toHaveLength(4);
    expect(fit.edgeScores.flat().every(Number.isFinite)).toBe(true);
  }
}, 120_000);
