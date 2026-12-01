# RCD algorithm

Repetitive Causal Discovery (RCD) learns observed parent relationships in a linear non-Gaussian acyclic model with latent confounders. It searches small variable subsets for a variable whose regression residual is independent of the other members. Repeating this after accounting for common ancestors can expose additional ancestor relationships. [Maeda and Shimizu, AISTATS 2020](https://proceedings.mlr.press/v108/maeda20a.html)

## When to use RCD

Use RCD for continuous variables whose causal effects are linear and whose acyclic data-generating model has independent, non-Gaussian disturbances and satisfies the paper's latent-confounding conditions. Gaussian disturbances can erase the directional asymmetry that makes the method possible. Substantial nonlinearities can leave dependent residuals even when the candidate direction is correct.

## How it works

1. Regress out known common ancestors within each candidate subset. Screen the remaining variables using Shapiro–Wilk tests for non-Gaussianity and Pearson correlation tests.
2. Look for a unique variable whose residual after regression on the other members passes HSIC independence checks. Record the other members as ancestors of that variable and repeat the search.
3. Use partial residual correlations to select direct parents from the ancestor candidates. For pairs without a directed parent link, residual correlation after removing each variable's own parents is evidence of shared confounding.

`rcd({ data, maxExplanatoryNum, corAlpha, indAlpha, shapiroAlpha })` defaults to two explanatory variables per candidate regression and a threshold of `0.01` for each test. Default residualization uses least squares. Setting `mlhsicr: true` opts into a portable approximation that attempts to minimize dependence in the ancestor-search residuals. Higher-order subset searches and repeated dense HSIC tests increase runtime. [RCD implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/rcd.ts)

## Runnable example

This sample includes one directed chain and a separate hidden common cause of `x2` and `x3`.

Save the example as `rcd-example.mjs` in `packages/causal`, then run `node rcd-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, rcd } from "@kanaries/causal";

let seed = 1;
function noise() {
  seed = (seed + 0x6d2b79f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
  return 2 * (((value ^ (value >>> 14)) >>> 0) / 2 ** 32) - 1;
}

const rows = Array.from({ length: 1000 }, () => {
  const hidden = noise();
  const x0 = noise();
  const x1 = 0.9 * x0 + noise();
  const x2 = 0.9 * hidden + 0.6 * noise();
  const x3 = 0.9 * hidden + 0.6 * noise();
  const x4 = 0.7 * x1 + noise();
  return [x0, x1, x2, x3, x4];
});

const result = rcd({ data: new DenseMatrix(rows) });
console.log(result.parents);                         // [[], [0], [], [], [1]]
console.log(result.confoundedPairs);                 // [[2, 3]]
console.log(Number.isNaN(result.adjacencyMatrix[2][3])); // true
```

## Reading the result

- **`parents`** and **`ancestors`** are lists of zero-based column indices per variable. A learned ancestor can be linked to the variable by an indirect path.
- **`confoundedPairs`** lists pairs flagged as sharing latent confounding. **`graph`** expresses these as bidirected edges in an ADMG. The method reports at most one directed or bidirected relationship per pair.
- **`adjacencyMatrix[child][parent]`** contains fitted direct coefficients. Absent entries are zero, and confounded entries are `NaN` in both directions. Use an explicit policy when serializing those values to JSON. Treat the coefficients as parameters of the fitted structural model. [RCD implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/rcd.ts)
