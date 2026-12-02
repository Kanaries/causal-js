// Run from the repository root after pnpm build and installing the optional
// Python backends. Pass the Python executable as the first argument. Optional
// trailing method IDs select a subset. See the neural discovery guide for the
// source of each estimator and the units of the training budget.
import { strict as assert } from "node:assert";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { DenseMatrix, camuv, notears } from "../packages/causal/dist/index.js";
import * as nodeApi from "../packages/causal/dist/node/index.js";

const pythonExecutable = process.argv[2] || "python3";
const seed = 7139;
const labels = ["outcome", "driver", "mediator", "context"];
const truth = [[1, 2], [3, 2], [2, 0]];
const skeleton = labels.map((_, i) => labels.map((__, j) =>
  Number(truth.some(([a, b]) => (a === i && b === j) || (b === i && a === j)))
));
const samples = 192;
function nonlinearData() {
  let state = seed;
  function uniform() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 0.5) / 2 ** 32;
  }
  const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
  return new DenseMatrix(Array.from({ length: samples }, () => {
    const driver = normal();
    const context = normal();
    const mediator = 1.5 * Math.sin(1.25 * driver) + 0.75 * (context ** 2 - 1) + 0.45 * normal();
    const outcome = 1.1 * Math.tanh(mediator) + 0.2 * mediator + 0.45 * normal();
    return [outcome, driver, mediator, context];
  }));
}

const data = nonlinearData();
const key = (a, b) => [a, b].sort((x, y) => x - y).join(",");
function score(edges) {
  const predicted = new Map();
  for (const e of edges) {
    let a = labels.indexOf(e.node1), b = labels.indexOf(e.node2);
    assert(a !== -1 && b !== -1 && a !== b);
    const pair = key(a, b);
    assert(!predicted.has(pair), "duplicate unordered endpoint pair");
    const directed = (e.endpoint1 === "tail" && e.endpoint2 === "arrow") ||
                     (e.endpoint1 === "arrow" && e.endpoint2 === "tail");
    if (directed && e.endpoint1 === "arrow") [a, b] = [b, a];
    predicted.set(pair, directed ? a + ">" + b : "?");
  }
  const actual = new Map(truth.map(([a, b]) => [key(a, b), a + ">" + b]));
  let correct = 0, reversed = 0, ambiguous = 0, extra = 0;
  for (const [pair, direction] of predicted) {
    if (!actual.has(pair)) extra++;
    else if (actual.get(pair) === direction) correct++;
    else if (direction === "?") ambiguous++;
    else reversed++;
  }
  const missed = actual.size - correct - reversed - ambiguous;
  // A reversal or unresolved orientation counts as one edit on its pair.
  const shd = missed + extra + reversed + ambiguous;
  return { predicted: predicted.size, correct, reversed, ambiguous, missed, extra, shd };
}
const methods = {
  "cam-uv": {}, "linear-notears": {},
  "notears-mlp": { iterations: 8 },
  "gran-dag": { iterations: 320 },
  "dag-gnn": { iterations: 60, outerIterations: 2 },
  "cgnn": { iterations: 32, runs: 1 },
  "sam": { iterations: 160, runs: 1 }
};
const selected = process.argv.slice(3);
console.log(JSON.stringify({ seed, samples, labels, truth, cpu: cpus()[0]?.model, node: process.version, platform: process.platform, arch: process.arch }));
for (const algorithm of selected.length ? selected : Object.keys(methods)) {
  assert(Object.hasOwn(methods, algorithm), "unknown method: " + algorithm);
  const options = { data, nodeLabels: labels };
  const start = performance.now();
  let result;
  if (algorithm === "cam-uv") result = camuv(options);
  else if (algorithm === "linear-notears") result = notears(options);
  else try {
    result = await nodeApi.discoverNeuralGraph({
      ...options, ...methods[algorithm], algorithm, pythonExecutable,
      seed, device: "cpu", timeoutMs: 300_000,
      ...(algorithm === "cgnn" ? { skeleton } : {})
    });
  } catch (error) {
    if (error?.code !== "neural_cyclic_result") throw error;
    console.log(JSON.stringify({ algorithm, budget: methods[algorithm], elapsedMs: Math.round(performance.now() - start),
      status: "rejected-cyclic-output", error: error.message }));
    continue;
  }
  const elapsedMs = Math.round(performance.now() - start);
  console.log(JSON.stringify({ algorithm, budget: methods[algorithm], elapsedMs, ...score(result.graph.edges),
    edges: result.graph.edges.map(e => [e.node1, e.endpoint1, e.endpoint2, e.node2]),
    kind: result.graph.kind, backendVersion: result.backendVersion }));
}
