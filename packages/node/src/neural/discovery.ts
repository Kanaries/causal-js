/// <reference path="./assets.d.ts" />
import { CausalGraph, GRAPH_KIND, type GraphShape, type NumericMatrix } from "@causal-js/core";
import { PythonAdapterError, runPythonJson, type PythonTransportOptions } from "../python/transport";
import gcastle from "./gcastle.py?raw";
import cdt from "./cdt_runner.py?raw";

export const neuralDiscoveryAlgorithms = ["notears-mlp", "gran-dag", "dag-gnn", "cgnn", "sam"] as const;
export type NeuralDiscoveryAlgorithm = (typeof neuralDiscoveryAlgorithms)[number];
export type NeuralDiscoveryDevice = "cpu" | "cuda" | "mps";
type Matrix = readonly (readonly number[])[];

type MethodOptions =
  | { algorithm: "notears-mlp"; threshold?: number }
  | { algorithm: "gran-dag" }
  | { algorithm: "dag-gnn"; threshold?: number; outerIterations?: number }
  | { algorithm: "cgnn"; skeleton: Matrix; runs?: number }
  | { algorithm: "sam"; threshold?: number; runs?: number };

export type NeuralDiscoveryOptions = MethodOptions & PythonTransportOptions & {
  data: NumericMatrix | Matrix;
  nodeLabels?: readonly string[];
  device?: NeuralDiscoveryDevice;
  seed?: number;
  iterations?: number;
  signal?: AbortSignal;
};

export interface NeuralDiscoveryResult {
  graph: GraphShape;
  /** Binary matrix indexed by source row and target column. */
  adjacencyMatrix: number[][];
  /** Upstream connection strengths (NOTEARS-MLP), orientation scores (CGNN) or averaged edge scores (SAM). */
  edgeScores?: number[][];
  algorithm: NeuralDiscoveryAlgorithm;
  backend: "gcastle" | "cdt";
  backendVersion: string;
  seed: number;
  device: NeuralDiscoveryDevice;
}

const commonOptions = ["algorithm", "data", "device", "seed", "nodeLabels", "iterations", "signal",
  "pythonExecutable", "timeoutMs", "maxInputBytes", "maxOutputBytes"];
const methodOptions: Record<NeuralDiscoveryAlgorithm, string[]> = {
  "notears-mlp": ["threshold"], "gran-dag": [], "dag-gnn": ["threshold", "outerIterations"],
  cgnn: ["skeleton", "runs"], sam: ["threshold", "runs"]
};

function invalid(message: string): never {
  throw new PythonAdapterError("invalid_neural_input", message);
}

function squareMatrix(value: unknown, size: number, binary: boolean): value is number[][] {
  return Array.isArray(value) && value.length === size && Array.from(value).every(row =>
    Array.isArray(row) && row.length === size && Array.from(row).every(x => binary ? x === 0 || x === 1 : Number.isFinite(x)));
}

function prepare(options: NeuralDiscoveryOptions) {
  if (!options || !Object.hasOwn(methodOptions, options.algorithm)) invalid("Unknown neural discovery algorithm.");
  const { algorithm, data, device = "cpu", seed = 0 } = options;
  const allowed = new Set([...commonOptions, ...methodOptions[algorithm]]);
  for (const key of Object.keys(options)) if (!allowed.has(key)) invalid(`Unsupported ${algorithm} option: ${key}.`);
  if (device !== "cpu" && device !== "cuda" && device !== "mps") invalid("device must be cpu, cuda or mps.");
  if (device === "mps" && algorithm !== "sam" && algorithm !== "cgnn") {
    throw new PythonAdapterError("neural_device_unsupported", `The gCastle backend for ${algorithm} supports CPU and CUDA.`, "Choose cpu or cuda for this algorithm.");
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) invalid("seed must be an unsigned 32-bit integer.");
  const values: Matrix = Array.isArray(data) ? data : (data as NumericMatrix)?.toArray?.();
  if (!Array.isArray(values) || values.length < 2 || !Array.isArray(values[0]) || values[0].length < 2) {
    invalid("Supply a numeric table with at least two rows and two columns.");
  }
  const n = values[0].length;
  const rows = Array.from(values, row => {
    if (!Array.isArray(row) || row.length !== n || !Array.from(row).every(Number.isFinite)) {
      invalid("All rows must have the same width and contain finite numbers.");
    }
    return Array.from(row);
  });
  const labels = options.nodeLabels ?? Array.from({ length: n }, (_, i) => `X${i + 1}`);
  if (!Array.isArray(labels) || labels.length !== n || !Array.from(labels).every(x => typeof x === "string" && x.trim()) ||
      new Set(labels).size !== n) invalid("Supply one unique nonempty label per column.");
  const request: Record<string, unknown> = { algorithm, rows, device, seed };
  for (const key of ["iterations", "outerIterations", "runs"] as const) {
    if (!(key in options)) continue;
    const val: unknown = Reflect.get(options, key);
    if (val === undefined) continue;
    if (typeof val !== "number" || !Number.isSafeInteger(val) || val < 1) invalid(`${key} must be a positive integer.`);
    request[key] = val;
  }
  if ("threshold" in options && options.threshold !== undefined) {
    const t = options.threshold;
    if (!Number.isFinite(t) || t < 0 || (algorithm === "dag-gnn" && t === 0) || (algorithm === "sam" && t > 1)) {
      invalid("Threshold must be finite and nonnegative, positive for DAG-GNN, and at most one for SAM.");
    }
    request.threshold = t;
  }
  if (algorithm === "cgnn") {
    const s = options.skeleton;
    if (!squareMatrix(s, n, true) || s.some((row, i) => row[i] !== 0 || row.some((x, j) => x !== s[j]![i]))) {
      invalid("CGNN requires a symmetric binary skeleton with zero diagonal, in data column order.");
    }
    request.skeleton = s;
  }
  return { request, labels: [...labels], seed, device };
}

// Import the selected backend only after entering the isolated subprocess.
// Libraries may write progress to either standard stream or a native file descriptor.
function program(moduleSource: string): string {
  return `import json, os, sys
sys.dont_write_bytecode = True
reply = os.fdopen(os.dup(1), "w", encoding="utf-8")
with open(os.devnull, "w") as quiet:
    os.dup2(quiet.fileno(), 1)
    os.dup2(quiet.fileno(), 2)
request = json.load(sys.stdin)
try:
    import torch
    if request["device"] == "cuda" and not torch.cuda.is_available():
        result = {"error": "cuda_unavailable"}
    elif request["device"] == "mps" and not torch.backends.mps.is_available():
        result = {"error": "mps_unavailable"}
    else:
        namespace = {}
        exec(${JSON.stringify(moduleSource)}, namespace)
        result = {"fit": namespace["fit"](request)}
except (ImportError, ModuleNotFoundError):
    result = {"error": "missing_dependency"}
except (Exception, SystemExit):
    result = {"error": "training_failed"}
json.dump(result, reply, allow_nan=False)
reply.close()`;
}

/** Train a single neural estimator locally using the explicitly selected Node/Python backend. */
export async function discoverNeuralGraph(options: NeuralDiscoveryOptions): Promise<NeuralDiscoveryResult> {
  const { request, labels, seed, device } = prepare(options);
  const { algorithm } = options;
  const backend = algorithm === "sam" || algorithm === "cgnn" ? "cdt" : "gcastle";
  const response = await runPythonJson(program(backend === "cdt" ? cdt : gcastle), request,
    { ...options, timeoutMs: options.timeoutMs ?? 3_600_000 }, options.signal);
  if (!response || typeof response !== "object") throw new PythonAdapterError("invalid_neural_result", "Missing neural backend response.");
  if ("error" in response) {
    if (response.error === "missing_dependency") throw new PythonAdapterError("neural_dependency_missing", `The selected Python environment could not import PyTorch and ${backend} with their dependencies.`, "Install the documented Python requirements and set pythonExecutable.");
    if (response.error === "mps_unavailable") throw new PythonAdapterError("neural_mps_unavailable", "The selected PyTorch interpreter has no accessible MPS device.");
    if (response.error === "cuda_unavailable") throw new PythonAdapterError("neural_cuda_unavailable", "The selected PyTorch interpreter has no accessible CUDA device.");
    throw new PythonAdapterError("neural_training_failed", `${algorithm} training failed in ${backend}.`, "Check the Python package versions, data variation and training budget.");
  }
  const fit = "fit" in response ? response.fit : undefined;
  if (!fit || typeof fit !== "object" || !("version" in fit) || typeof fit.version !== "string" ||
      !("adjacency" in fit) || !squareMatrix(fit.adjacency, labels.length, true)) {
    throw new PythonAdapterError("invalid_neural_result", "The backend returned a malformed fit or adjacency matrix.");
  }
  const scores = "weights" in fit ? fit.weights : undefined;
  if (scores !== undefined && !squareMatrix(scores, labels.length, false)) throw new PythonAdapterError("invalid_neural_result", "The backend returned malformed edge scores.");
  const adjacency = fit.adjacency;
  const graph = CausalGraph.fromNodeIds(labels, { kind: GRAPH_KIND.dag, metadata: { algorithm, backend, backendVersion: fit.version, seed, device } });
  const cyclic = () => new PythonAdapterError("neural_cyclic_result", `${algorithm} returned a directed cycle.`, "Review the training budget and the method's supported edge threshold.");
  for (let i = 0; i < labels.length; i++) {
    for (let j = 0; j < labels.length; j++) {
      if (adjacency[i]![j] === 0) continue;
      if (i === j || adjacency[j]![i] === 1) throw cyclic();
      graph.addDirectedEdge(labels[i]!, labels[j]!, scores ? { score: scores[i]![j]! } : undefined);
    }
  }
  if (!graph.validate().valid) throw cyclic();
  return { algorithm, backend, backendVersion: fit.version, seed, device, graph: graph.toShape(), adjacencyMatrix: adjacency,
    ...(scores ? { edgeScores: scores } : {}) };
}
