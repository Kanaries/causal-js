# G-square test

`GSquareTest` uses the likelihood ratio to test independence between two categorical variables. In a contingency table, the statistic measures how much better the observed counts fit a model that allows association than a model constrained to independence. [Woolf, 1957, the G-test for contingency tables](https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1469-1809.1972.tb00293.x)

## When to use it

Use one row per independent observation, with categorical variables encoded as finite numeric labels. Each distinct value becomes a category. The p-value uses a large-sample chi-square approximation, so conditioning variables with many levels and strata with small expected counts can undermine the calibration.

## How it works

The implementation builds a separate contingency table for each observed combination of conditioning values. It computes expected counts under independence from the margins and sums `2 × observed × log(observed / expected)` across cells and strata. Cells with zero observations contribute zero. Empty margins are omitted when calculating degrees of freedom. The result is the upper-tail chi-square probability using the summed degrees of freedom. The Pearson chi-square test shares the same contingency tables and uses squared deviations to quantify the discrepancy. [Test implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts) · [Pearson chi-square test](https://github.com/Kanaries/causal-js/wiki/Pearson-Chi-Square-Test)

## Runnable example

The sample has equal marginal counts for the two binary variables. Their association changes direction across the two strata, so a test within strata detects the dependence that the marginal test misses.

Save the example as `g-square-example.mjs` in `packages/causal`, then run `node g-square-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, GSquareTest } from "@kanaries/causal";

const counts = [
  [0, 0, 0, 30], [0, 1, 0, 10], [1, 0, 0, 10], [1, 1, 0, 30],
  [0, 0, 1, 10], [0, 1, 1, 30], [1, 0, 1, 30], [1, 1, 1, 10],
];
const data = new DenseMatrix(counts.flatMap(([x, y, z, count]) =>
  Array.from({ length: count }, () => [x, y, z])
));
const test = new GSquareTest(data);

console.log(test.test(0, 1) > 0.05);      // true
console.log(test.test(0, 1, [2]) < 0.05); // true
```

## Reading the result

`test(x, y, conditioningSet?)` takes zero-based indices and returns the p-value. The conditioned null is independence in each stratum. A small value supplies evidence against that null. When the total degrees of freedom are zero the method returns `1`, so inspect effective category counts in that case. Pass a `GSquareTest` instance as `ciTest` to discovery algorithms such as `pc()` when their categorical-data assumptions match your data. [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm)
