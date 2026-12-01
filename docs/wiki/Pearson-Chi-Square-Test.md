# Pearson chi-square test

`ChiSquareTest` tests whether two categorical variables are independent, optionally within the strata defined by other categorical variables. It compares the observed counts in each contingency table with the counts expected under independence. [Pearson, 1900, original paper](https://jhanley.biostat.mcgill.ca/bios601/Proportion/Pearson1900.pdf)

## When to use it

Use one row per independent observation and encode categories as finite numbers. The implementation maps each distinct value in a column to a category, so the spacing of the numeric labels has no meaning. The chi-square p-value relies on a large-sample approximation. Sparse tables, especially after splitting by several conditioning variables, can make that approximation unreliable.

## How it works

For each observed stratum, the test builds a contingency table. An expected count equals the product of its row and column totals divided by the stratum total. Pearson's statistic sums `(observed − expected)² / expected` over the cells with positive expected counts. The implementation drops empty margins from the degrees-of-freedom calculation, sums the statistics and degrees of freedom across strata, and evaluates the upper tail of the corresponding chi-square distribution.

Construct `new ChiSquareTest(data)` with a `DenseMatrix` and call `test(x, y, conditioningSet?)` with zero-based column indices. Omitting the conditioning set uses a single marginal table. The tested columns must be excluded from the conditioning set. You can also pass the test as the `ciTest` option to `pc()`. [Test implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts) · [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm)

## Runnable example

The two binary variables are associated overall because both depend on the binary stratum variable. Their counts factor into independent margins within each stratum.

Save the example as `pearson-example.mjs` in `packages/causal`, then run `node pearson-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { ChiSquareTest, DenseMatrix } from "@kanaries/causal";

const counts = [
  [0, 0, 0, 45], [0, 1, 0, 15], [1, 0, 0, 15], [1, 1, 0, 5],
  [0, 0, 1, 5], [0, 1, 1, 15], [1, 0, 1, 15], [1, 1, 1, 45],
];
const data = new DenseMatrix(counts.flatMap(([x, y, z, count]) =>
  Array.from({ length: count }, () => [x, y, z])
));
const test = new ChiSquareTest(data);

console.log(test.test(0, 1) < 0.05);      // true
console.log(test.test(0, 1, [2]) > 0.05); // true
```

## Reading the result

`test()` returns the p-value. A small value is evidence against the null hypothesis of independence at the chosen threshold. A large value reflects a failure to reject independence. A query with zero degrees of freedom returns `1`, so check whether both variables actually vary within the strata before interpreting a large p-value. [Test implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)
