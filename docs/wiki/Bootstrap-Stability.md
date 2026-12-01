# Bootstrap stability analysis

`stabilityAnalysis()` reruns a discovery method on resampled rows and reports how often each pair is adjacent and each endpoint pattern appears. It measures sensitivity to sample perturbations under the chosen discovery configuration. [Friedman, Goldszmidt, and Wyner, 1999](https://arxiv.org/abs/1301.6695)

## How causal.js resamples

Each run draws `max(1, round(rows × sampleFraction))` rows. Sampling is with replacement by default. Set `replace: false` and use a fraction below one for subsampling. A fixed `seed` makes the row draws reproducible. Independent rows are the usual basis for row bootstrap. Time series and clustered samples may require a different resampling design.

Pass the same `discovery` configuration you would give `discoverGraph()`. The implementation rebinds supported built-in data-dependent tests and scores. Use `createDiscoveryOptions` to reconstruct custom options for each resampled dataset. Aggregated runs must report the same node IDs and node types. [Bootstrap options](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/stability-analysis.md)

## Runnable example

This fixture has a strong association between two variables and lets PC leave the direction unresolved.

Save the example as `stability.mjs` in `packages/causal`, then run `node stability.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, FisherZTest, stabilityAnalysis } from "@kanaries/causal";

const data = new DenseMatrix(Array.from({ length: 120 }, (_, i) => {
  const x = (i % 15) - 7;
  return [x, 2 * x + (Math.floor(i / 15) % 3) - 1];
}));
const result = stabilityAnalysis({
  discovery: {
    algorithm: "pc",
    options: { data, ciTest: new FisherZTest(data), nodeLabels: ["X", "Y"] },
  },
  bootstrapSamples: 10,
  seed: 42,
});
console.log(result.runSummaries.length); // 10
console.log(result.edgeFrequency[0].adjacencyFrequency); // 1
```

## Reading the result

`edgeFrequency` includes adjacency and absence frequencies for each pair. `orientationStability` gives the frequencies of individual endpoint patterns. Both use all bootstrap runs as the denominator, including runs where the edge is absent. `consensusGraph` uses the dominant endpoint pattern for each adjacent pair that meets the threshold. It is a generic graph when at least one edge qualifies and `null` otherwise. A high frequency describes reproducibility under the chosen data and settings. It gives no additional causal identification beyond the discovery method. [Stability implementation](https://github.com/Kanaries/causal-js/blob/main/packages/tasks/src/stability.ts)
