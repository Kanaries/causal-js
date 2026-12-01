# Missing-value Fisher-Z test

`MvFisherZTest` runs a Fisher-Z test after dropping rows with missing values in any column involved in the current query. The set of usable rows can differ across queries. This test-wise-deletion approach preserves rows with gaps in columns that the query never uses. [Tu et al., Causal Discovery in the Presence of Missing Data, AISTATS 2019](https://proceedings.mlr.press/v89/tu19a.html)

## Assumptions and implementation

The test applies the same partial-correlation and approximate Gaussian null model as Fisher-Z on the retained rows. For inferences about the full data, a missingness assumption must connect the retained rows to the target conditional independence. Missing completely at random is a sufficient case for keeping the distribution unchanged. Selection on a variable related to multiple tested columns can induce an association. The correction stage in `mvpc()` addresses some such cases under its missingness-graph assumptions. [Fisher-Z test](https://github.com/Kanaries/causal-js/wiki/Fisher-Z-Test) · [Missing-value PC](https://github.com/Kanaries/causal-js/wiki/MVPC-Algorithm)

The implementation caches p-values by query and reports an error when there are no overlapping rows or the effective sample size satisfies `n - k - 3 <= 0`, where `k` is the size of the conditioning set. The retained correlation submatrix must be invertible. [Missing-value Fisher-Z implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)

## Runnable example

This example checks that the conditional p-value matches an ordinary Fisher-Z test on exactly the rows used by the query.

Save the example as `mv-fisher-z-example.mjs` in `packages/causal`, then run `node mv-fisher-z-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, FisherZTest, MvFisherZTest } from "@kanaries/causal";

const rows = [
  [1, 4, NaN], [2, 3, 1], [3, 5, 1], [4, 2, 2],
  [5, 7, 2], [6, 4, 3], [7, 6, 4], [8, 8, 3],
  [9, 5, NaN], [NaN, 8, 4],
];
const marginalRows = rows.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
const conditionalRows = marginalRows.filter(([, , z]) => Number.isFinite(z));
const test = new MvFisherZTest(new DenseMatrix(rows));

const conditionalP = test.test(0, 1, [2]);
const referenceP = new FisherZTest(new DenseMatrix(conditionalRows)).test(0, 1, [2]);

console.log(marginalRows.length, conditionalRows.length); // 9 7
console.log(Math.abs(conditionalP - referenceP) < 1e-12); // true
```

## Input and output

Encode missing cells as `NaN`. `test(x, y, conditioningSet)` takes zero-based column indices and returns a p-value. Omitting the conditioning set selects the marginal test. The result describes the query under the model for the retained observations. [Missing-value Fisher-Z implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)
