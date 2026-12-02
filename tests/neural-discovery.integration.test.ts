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
