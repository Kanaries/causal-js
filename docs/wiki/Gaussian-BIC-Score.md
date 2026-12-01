# Gaussian BIC score

`GaussianBicScore` compares candidate parent sets for a continuous variable. Its Bayesian information criterion trades better fit against the cost of adding parents. Search algorithms sum these local scores over the nodes of a DAG. [Schwarz, *Estimating the Dimension of a Model* (1978)](https://projecteuclid.org/journals/annals-of-statistics/volume-6/issue-2/Estimating-the-Dimension-of-a-Model/10.1214/aos/1176344136.full)

## Assumptions

Use a complete sample of independent rows and continuous variables whose local conditional relationships can be modeled by linear Gaussian regressions. Bind the score to the same matrix and column order as the discovery method. Use a discrete score such as BDeu for categorical data. [BDeu score](https://github.com/Kanaries/causal-js/wiki/BDeu-Score)

## How it works in causal.js

The implementation estimates residual variance from the covariance and correlation matrices. Its local objective, up to terms common to all parent sets for the target, is `n * log(residualVariance) + penaltyDiscount * parentCount * log(n)`. A better fit lowers the first term. Each additional parent raises the second. `penaltyDiscount` defaults to `2`. Increasing it charges more for additional parents.

Local scores are cached by target and parent set. A numerical floor on the residual variance ratio keeps almost-perfect fits finite. Constant targets use a fixed variance convention. [Score implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/score.ts)

## Runnable example

This toy dataset has a strong linear relationship between columns `X` and `Y`.

Save the example as `gaussian-bic-example.mjs` in `packages/causal`, then run `node gaussian-bic-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, GaussianBicScore, ges } from "@kanaries/causal";

const data = new DenseMatrix(Array.from({ length: 30 }, (_, index) => {
  const x = index - 15;
  const noise = (index % 3) - 1;
  return [x, 2 * x + noise];
}));
const score = new GaussianBicScore(data);

const withoutX = score.score(1, []);
const withX = score.score(1, [0]);
console.log(withX < withoutX); // true

const result = ges({ data, score, nodeLabels: ["X", "Y"] });
console.log(result.cpdag.edges); // X — Y
```

## Reading the result

`score(target, parents)` returns a lower-is-better number and uses zero-based column indices. Compare values for the same target and data under the same score settings. Here the local score prefers using `X` as a parent of `Y` over giving `Y` no parents. GES returns an undirected edge because the two directions are Markov equivalent in this two-variable example. [GES algorithm](https://github.com/Kanaries/causal-js/wiki/GES-Algorithm)
