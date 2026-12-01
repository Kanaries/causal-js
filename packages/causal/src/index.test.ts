import { describe, expect, it } from "vitest";

import {
  DenseMatrix,
  GaussianBicScore,
  discoverGraph,
  ges,
  anm,
  getIdentificationBackendDescriptor,
  identifyEffect,
  listIdentificationBackendDescriptors,
  listIdentificationBackends,
  listIdentificationBackendsForGraphKind,
  runIdentificationBackend
} from "./index";
import { detectNodeRuntimeCapabilities, getDefaultPcNodeWorkerEntry } from "./node/index";
import { detectWebRuntimeCapabilities, getDefaultPcWebWorkerEntry } from "./web/index";

describe("@kanaries/causal facade", () => {
  it("re-exports the portable surface", () => {
    const matrix = new DenseMatrix([
      [1, 2],
      [3, 4]
    ]);

    expect(matrix.rows).toBe(2);
    expect(matrix.columns).toBe(2);
    expect(typeof identifyEffect).toBe("function");
    expect(typeof anm).toBe("function");
    expect(listIdentificationBackends()).toEqual(["dag-first-mvp", "dag-backdoor-only", "id"]);
    expect(listIdentificationBackendDescriptors()).toHaveLength(3);
    expect(listIdentificationBackendsForGraphKind("dag")).toEqual(["dag-first-mvp", "dag-backdoor-only", "id"]);
    expect(getIdentificationBackendDescriptor("dag-first-mvp").label).toBe("DAG-First MVP");
    expect(getIdentificationBackendDescriptor("dag-backdoor-only").label).toBe("DAG Backdoor Only");
    expect(typeof runIdentificationBackend).toBe("function");
  });

  it("runs the FGES engine through discovery and records the selected configuration", () => {
    const data = new DenseMatrix([[0, 0], [1, 1], [2, 3], [3, 5]]);
    const options = { data, score: new GaussianBicScore(data), engine: "fges" as const };
    const result = discoverGraph({ algorithm: "ges", options });
    expect(result.primaryGraphField).toBe("cpdag");
    expect(result.graph).toEqual(ges(options).cpdag);
    expect(result.agent.provenance.configuration["options.engine"]).toBe("fges");
  });

  it("re-exports the node facade", () => {
    const runtime = detectNodeRuntimeCapabilities({
      process: {
        versions: {
          node: "22.0.0"
        }
      }
    });

    expect(runtime.isNodeLike).toBe(true);
    expect(getDefaultPcNodeWorkerEntry().pathname.includes("pc-worker-runtime")).toBe(true);
  });

  it("re-exports the web facade", () => {
    const runtime = detectWebRuntimeCapabilities({
      Worker: class Worker {},
      navigator: {
        userAgent: "test-agent"
      }
    });

    expect(runtime.isBrowserLike).toBe(true);
    expect(getDefaultPcWebWorkerEntry().pathname.includes("pc-worker-runtime")).toBe(true);
  });
});
