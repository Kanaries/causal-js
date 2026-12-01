# Fisher-Z test

`FisherZTest` tests whether the partial correlation between two continuous variables is zero given a set of other variables. Under a multivariate Gaussian model, zero partial correlation is equivalent to conditional independence. Fisher's transform makes the sampling distribution of the correlation approximately normal. [Fisher, 1921](https://digital.library.adelaide.edu.au/items/002ad8fb-c23c-407b-8a89-f036d8da6030) · [Kalisch and Bühlmann, Gaussian PC, JMLR 2007](https://jmlr.org/papers/v8/kalisch07a.html)

## Assumptions and implementation

Use independent observations, finite numeric columns, and enough observations for the normal approximation. A query with `n` rows and `k` conditioning variables requires `n - k - 3 > 0`. Constant columns and singular correlation submatrices prevent estimation. Non-Gaussian relationships, such as a symmetric quadratic dependence, can have zero correlation even when the variables are dependent.

The implementation builds and reuses the full correlation matrix. For each query it inverts the submatrix for the selected columns to obtain partial correlation `r`, then compares `sqrt(n - k - 3) * abs(atanh(r))` to a standard normal distribution. Repeat queries are cached. [Fisher-Z implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)

## Runnable example

Both `X` and `Y` depend on their common cause `Z`. The independent errors leave them conditionally independent given `Z`.

Save the example as `fisher-z-example.mjs` in `packages/causal`, then run `node fisher-z-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, FisherZTest } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const data = new DenseMatrix(Array.from({ length: 300 }, () => {
  const z = normal();
  return [z + 0.5 * normal(), -z + 0.5 * normal(), z];
}));

const test = new FisherZTest(data);
console.log(test.test(0, 1) < 0.05);      // true
console.log(test.test(0, 1, [2]) < 0.05); // false
```

## Input and output

`test(x, y, conditioningSet)` takes zero-based column indices and returns a two-sided p-value. Omit the third argument for a marginal test. A small p-value is evidence against the null hypothesis of zero partial correlation. Pass the same test instance as `ciTest` to an algorithm such as `pc({ data, ciTest: test })`. For `NaN` inputs with a defensible missingness model, see the test-wise-deletion variant. [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm) · [Missing-value Fisher-Z test](https://github.com/Kanaries/causal-js/wiki/Missing-Value-Fisher-Z-Test)
