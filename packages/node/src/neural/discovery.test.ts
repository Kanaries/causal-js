import { afterEach, describe, expect, it, vi } from "vitest";
import { DenseMatrix } from "@causal-js/core";
import * as transport from "../python/transport";
import { discoverNeuralGraph, type NeuralDiscoveryOptions } from "./discovery";

const data = new DenseMatrix([[1, 2], [2, 4], [3, 5], [4, 3]]);
afterEach(() => vi.restoreAllMocks());

describe("optional neural discovery", () => {
  it("forwards the requested accelerator and reports it on the result and graph", async () => {
    const execute = vi.spyOn(transport, "runPythonJson").mockResolvedValue({
      fit: { adjacency: [[0, 1], [0, 0]], version: "test" }
    });
    for (const device of ["mps", "cuda"] as const) {
      for (const method of [{ algorithm: "sam" }, { algorithm: "cgnn", skeleton: [[0, 1], [1, 0]] }] as const) {
        const result = await discoverNeuralGraph({ ...method, data, device });
        expect(execute.mock.lastCall?.[1]).toMatchObject({ algorithm: method.algorithm, device });
        expect(result.device).toBe(device);
        expect(result.graph.metadata?.device).toBe(device);
      }
    }
    for (const algorithm of ["notears-mlp", "dag-gnn", "gran-dag"] as const) {
      await expect(discoverNeuralGraph({ algorithm, data, device: "mps" })).rejects.toMatchObject({ code: "neural_device_unsupported" });
      await discoverNeuralGraph({ algorithm, data, device: "cuda" });
      expect(execute.mock.lastCall?.[1]).toMatchObject({ algorithm, device: "cuda" });
    }
  });

  it("preserves source/target order, scores, and a snapshot of the labels", async () => {
    const execute = vi.spyOn(transport, "runPythonJson").mockResolvedValue({
      fit: { adjacency: [[0, 0], [1, 0]], weights: [[0, 0.1], [0.9, 0]], version: "0.6.0" }
    });
    const nodeLabels = ["child", "parent"];
    const pending = discoverNeuralGraph({ algorithm: "sam", data, nodeLabels, runs: 2, iterations: 10, threshold: 0.6 });
    nodeLabels.reverse();
    const result = await pending;
    expect(execute.mock.calls[0]![1]).toEqual({
      algorithm: "sam", rows: data.toArray(), device: "cpu", seed: 0, runs: 2, iterations: 10, threshold: 0.6
    });
    expect(result.graph.edges).toEqual([expect.objectContaining({ node1: "child", node2: "parent", endpoint1: "arrow",
      endpoint2: "tail", metadata: { score: 0.9 } })]);
    expect(result.backend).toBe("cdt");
    expect(result.edgeScores?.[0]?.[1]).toBe(0.1);
  });

  it("rejects unsupported options, malformed skeletons, and nonfinite data before spawning", async () => {
    const execute = vi.spyOn(transport, "runPythonJson");
    for (const invalid of [
      { algorithm: "gran-dag", threshold: 0.2 }, { algorithm: "cgnn" },
      { algorithm: "cgnn", skeleton: [[0, 1], [0, 0]] }, { algorithm: "sam", runs: 0 },
      { algorithm: "dag-gnn", threshold: 0 }, { algorithm: "notears-mlp", data: [[1, 2], [0, NaN]] }
    ]) await expect(discoverNeuralGraph({ data, ...invalid } as NeuralDiscoveryOptions)).rejects.toMatchObject({ code: "invalid_neural_input" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("rejects cycles and malformed scores before exposing a DAG", async () => {
    const rows = [[0, 1, 2], [4, 3, 2], [1, 3, 1]];
    const execute = vi.spyOn(transport, "runPythonJson");
    for (const adjacency of [[[0, 1, 0], [1, 0, 0], [0, 0, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]]]) {
      execute.mockResolvedValue({ fit: { version: "1.0.4", adjacency } });
      await expect(discoverNeuralGraph({ algorithm: "dag-gnn", data: rows })).rejects.toMatchObject({ code: "neural_cyclic_result" });
    }
    execute.mockResolvedValue({ fit: { version: "0.6.0", adjacency: [[0, 0], [0, 0]], weights: [[0, Infinity], [0, 0]] } });
    await expect(discoverNeuralGraph({ algorithm: "sam", data })).rejects.toMatchObject({ code: "invalid_neural_result" });
  });

  it("distinguishes absent dependencies, unavailable CUDA and training failures", async () => {
    const execute = vi.spyOn(transport, "runPythonJson");
    for (const [error, code] of [["missing_dependency", "neural_dependency_missing"], ["cuda_unavailable", "neural_cuda_unavailable"], ["mps_unavailable", "neural_mps_unavailable"], ["training_failed", "neural_training_failed"]]) {
      execute.mockResolvedValue({ error });
      await expect(discoverNeuralGraph({ algorithm: "notears-mlp", data })).rejects.toMatchObject({ code });
    }
  });
});
