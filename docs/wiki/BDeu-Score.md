# Bayesian Dirichlet equivalent uniform (BDeu) score

`BDeuScore` compares candidate parent sets for discrete variables. It integrates out the conditional probabilities under a symmetric Dirichlet prior. The equivalent sample size is divided uniformly over the target states and the possible configurations of its parents. [Buntine, *Theory Refinement on Bayesian Networks* (1991)](https://arxiv.org/abs/1303.5709) · [Heckerman, Geiger, and Chickering, *Learning Bayesian Networks: The Combination of Knowledge and Statistical Data* (1995)](https://www.maxchickering.com/publications/ml95.pdf)

## Assumptions

Supply complete, independently sampled rows and encode each variable's categories as distinct numbers. Keep category codes consistent within each column. The model assumes a finite state space for each variable. By default, state cardinalities come from the distinct observed values. If a category exists but is absent in the sample, provide its column's full cardinality in `stateCardinalities`, keyed by zero-based column index. A supplied map should include every column used in scoring.

## How it works in causal.js

The score counts target outcomes within each observed parent configuration. If the target has `r` states and its parents have `q` possible configurations, the prior contributes `samplePrior / (r * q)` to each cell. Unobserved configurations contribute zero to the log marginal likelihood, but they still count toward `q`.

- `samplePrior` is the equivalent sample size and defaults to `1`. It must be finite and positive.
- `structurePrior` sets the expected parent count under the library's structure prior. Its default is `1` for at least three variables, `0.5` for two variables, and `0` for a single variable. For multiple variables, it must be strictly between zero and the number of possible parents. [Score implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/score.ts)

## Runnable example

The rows are expanded from a two-way frequency table for two binary variables that usually have the same value.

Save the example as `bdeu-example.mjs` in `packages/causal`, then run `node bdeu-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { BDeuScore, DenseMatrix, ges } from "@kanaries/causal";

const counts = [
  [0, 0, 30],
  [0, 1, 3],
  [1, 0, 3],
  [1, 1, 30],
];
const rows = counts.flatMap(([x, y, count]) =>
  Array.from({ length: count }, () => [x, y])
);
const data = new DenseMatrix(rows);
const score = new BDeuScore(data, {
  samplePrior: 1,
  stateCardinalities: { 0: 2, 1: 2 },
});

console.log(score.score(1, [0]) < score.score(1, [])); // true

const result = ges({ data, score, nodeLabels: ["X", "Y"] });
console.log(result.cpdag.edges); // X — Y
```

## Reading the result

`score(target, parents)` returns the negative sum of the local log marginal likelihood and the log structure-prior contribution. Lower is better under the same data and prior settings. Nodes and parents use zero-based column indices. The example favors an adjacency, whose direction remains unresolved in the CPDAG. [GES algorithm](https://github.com/Kanaries/causal-js/wiki/GES-Algorithm)
