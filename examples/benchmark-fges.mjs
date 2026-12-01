// Run after pnpm --filter @kanaries/causal build. Each trial gets a fresh Node
// process and score cache so peak RSS and timings are comparable across engines.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { DenseMatrix, GaussianBicScore, ges } from "../packages/causal/dist/index.js";

function sparseData(columns, samples) {
  let state = 7281;
  const uniform = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state + 1) / 4294967297;
  };
  const rows = Array.from({ length: samples }, () => {
    const row = [];
    for (let column = 0; column < columns; column++) {
      const noise = Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
      // Independent four-variable chains with unit Gaussian innovations.
      row.push(column % 4 === 0 ? noise : 0.8 * row[column - 1] + noise);
    }
    return row;
  });
  return new DenseMatrix(rows);
}

function run(engine, columns, samples) {
  const data = sparseData(columns, samples);
  const start = performance.now();
  const bic = new GaussianBicScore(data);
  let scoreCalls = 0;
  const score = { name: bic.name, score(node, parents) {
    scoreCalls++;
    return bic.score(node, parents);
  } };
  const result = ges({ data, score, engine });
  return {
    elapsedMs: performance.now() - start,
    peakMiB: process.resourceUsage().maxRSS / 1024,
    scoreCalls,
    result
  };
}

function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

const [columns = 48, samples = 600, repeats = 3] = process.argv.slice(2, 5).map(Number);
if (![columns, samples, repeats].every(n => Number.isSafeInteger(n) && n > 0) || samples < 2) {
  throw new Error("Supply positive integer columns, samples (at least 2) and repeats.");
}
const engine = process.argv[5];
if (engine) {
  console.log(JSON.stringify(run(engine, columns, samples)));
} else {
  const trials = { ges: [], fges: [] };
  const script = fileURLToPath(import.meta.url);
  let reference;
  for (let i = 0; i < repeats; i++) {
    for (const name of i % 2 === 0 ? ["ges", "fges"] : ["fges", "ges"]) {
      const output = execFileSync(process.execPath, [script, String(columns), String(samples), "1", name], { encoding: "utf8" });
      const { result, ...measurement } = JSON.parse(output);
      reference ??= result;
      assert.deepEqual(result, reference, "Engines must agree on both graphs, the score and move counts");
      trials[name].push(measurement);
    }
  }
  console.log(JSON.stringify({
    node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model,
    columns, samples, repeats, seed: 7281, edges: reference.cpdag.edges.length,
    forward: reference.forwardSteps, backward: reference.backwardSteps, score: reference.score,
    engines: Object.fromEntries(Object.entries(trials).map(([name, rows]) => [name, {
      medianMs: median(rows.map(row => row.elapsedMs)),
      medianPeakMiB: median(rows.map(row => row.peakMiB)),
      scoreCalls: rows[0].scoreCalls
    }]))
  }, null, 2));
}
