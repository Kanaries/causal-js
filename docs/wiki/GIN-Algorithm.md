# GIN algorithm

Generalized Independent Noise (GIN) discovers clusters of observed indicators and estimates a causal order among their latent factors. It uses a linear combination of one group of indicators that cancels shared linear variation with a second group. Statistical independence of the resulting combination from the second group supplies evidence about the latent structure. [Xie et al., NeurIPS 2020](https://proceedings.neurips.cc/paper_files/paper/2020/hash/aa475604668730af60a0a87cc92604da-Abstract.html)

## When to use GIN

Use GIN for continuous measurements from an acyclic linear latent-variable model with independent non-Gaussian disturbances. The method needs enough informative indicators to satisfy its cluster and rank conditions. Multiple indicators of each latent factor, such as measurements from different sensors, are a typical setting. The latent order depends on those measurement assumptions and on the residual-independence tests.

## How it works

1. For a candidate cluster, compute its cross-covariance with the other remaining variables. Use the right singular vector associated with the smallest singular value to form a linear combination of the candidate members.
2. Test that combination against the actual remaining observed columns. Combine those p-values with Fisher's method, keep candidate clusters where the combined p-value is at least `alpha`, and merge overlapping clusters.
3. Split the clusters into groups of indicators and reuse the same test to locate roots among the remaining clusters. Move each recovered root into the causal order and repeat.

`gin({ data, nodeLabels, alpha, indepTestMethod })` takes a numeric matrix with samples in rows. The default test is `"kci"` (unconditional KCI), and `"hsic"` selects HSIC with a gamma approximation. `alpha` defaults to `0.05`, and `latentLabelPrefix` defaults to `"L"`. The cluster search is combinatorial and dense kernels use memory quadratic in the sample count. [GIN implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/gin.ts)

## Runnable example

The first three columns measure one hidden factor and the last three measure a downstream hidden factor. The seed fixes the uniform disturbances.

Save the example as `gin-example.mjs` in `packages/causal`, then run `node gin-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, gin } from "@kanaries/causal";

let seed = 3;
function noise() {
  seed = (seed + 0x6d2b79f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
  return 2 * (((value ^ (value >>> 14)) >>> 0) / 2 ** 32) - 1;
}

const rows = Array.from({ length: 500 }, () => {
  const first = noise();
  const second = 0.8 * first + noise();
  return [
    ...[1, 0.9, 0.8].map((loading) => loading * first + noise()),
    ...[1, 0.85, 0.75].map((loading) => loading * second + noise()),
  ];
});

const result = gin({ data: new DenseMatrix(rows), indepTestMethod: "hsic" });
console.log(result.causalOrder);       // [[0, 1, 2], [3, 4, 5]]
console.log(result.remainingClusters); // []
```

## Reading the result

- **`causalOrder`** lists ordered clusters and **`remainingClusters`** lists clusters whose order is unresolved. Both use zero-based observed column indices.
- **`graph`** is a `generic` graph with measured nodes and inferred latent nodes. The implementation adds directed links from earlier to later ordered factors and undirected links between unresolved factors. Interpret the ordered links as part of the estimated ordering. Each earlier-to-later link can represent an indirect relationship.
- **`indepTestMethod`** records the selected test. The implementation tests the columns identified by their original indices even after other variables have been removed from the search. [GIN implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/gin.ts)
