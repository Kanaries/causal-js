# CAM-UV algorithm

CAM-UV extends causal additive models to systems with unobserved common causes or intermediate variables. It fits a variable as a sum of nonlinear functions of its candidate parents. If residual dependence persists after fitting, the observed variables can still be connected through an unobserved path. CAM-UV uses this distinction to recover some directed relationships and flag pairs that remain dependent. [Maeda and Shimizu, UAI 2021](https://proceedings.mlr.press/v161/maeda21a.html)

## When to use CAM-UV

Use CAM-UV for continuous observations from an acyclic system whose mechanisms are additive across parents and whose structural disturbances are independent. Each parent's contribution can be nonlinear. Strong nonadditive interactions can leave dependence even after a plausible parent set is fitted. Some relationships involving unobserved variables are inherently ambiguous under this model.

## How it works

1. Build neighborhoods from pairwise dependence tests using the Hilbert–Schmidt independence criterion (HSIC).
2. Search small subsets for candidate directed parents. Refit additive regressions and test whether residuals support the proposed direction. Revisit smaller subsets as parents are learned, then prune parents whose residual-dependence evidence disappears.
3. For dependent neighbors with no directed edge between them, test whether the residuals still depend on each other after regressing each variable on its own selected parents.

`camuv({ data, alpha, maxExplanatoryVars, smoother })` defaults to `alpha: 0.01` and a search up to subset size `maxExplanatoryVars: 3`, including the candidate child. The default `"spline"` smoother uses cubic spline terms with backfitting. `"pspline"` fits penalized B-splines and `"polynomial"` uses polynomial terms. These are portable fits, and choosing a different smoother can change the discovered graph. Kernel tests use memory quadratic in the sample count. [CAM-UV implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/camuv.ts)

## Runnable example

The variable `hidden` contributes to both `x3` and `x4` and is omitted from the observed rows.

Save the example as `camuv-example.mjs` in `packages/causal`, then run `node camuv-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, camuv } from "@kanaries/causal";

let seed = 1;
function noise() {
  seed = (seed + 0x6d2b79f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
  return 2 * (((value ^ (value >>> 14)) >>> 0) / 2 ** 32) - 1;
}
const mechanism = (value) => value + 2 * Math.sin(value);

const rows = Array.from({ length: 400 }, () => {
  const hidden = 2 * noise();
  const x0 = 2 * noise();
  const x2 = 2 * noise();
  const x1 = mechanism(x0) + noise();
  const x3 = mechanism(x0) + mechanism(hidden) + noise();
  const x4 = mechanism(x2) + mechanism(hidden) + noise();
  const x5 = mechanism(x2) + noise();
  return [x0, x1, x2, x3, x4, x5];
});

const result = camuv({ data: new DenseMatrix(rows), alpha: 0.01 });
console.log(result.parents);         // [[], [0], [], [0], [2], [2]]
console.log(result.confoundedPairs); // [[3, 4]]
```

## Reading the result

- **`parents[child]`** contains the zero-based column indices of the child's discovered observed parents.
- **`confoundedPairs`** reports pairs with unresolved residual dependence. In the example the generating mechanism is a hidden common cause. In real data the pair alone leaves the hidden path ambiguous.
- **`graph`** uses an ADMG with directed parent edges and bidirected markers for reported confounded pairs. **`maxExplanatoryVars`** records the configured search size. Supply `nodeLabels` to name the columns in the graph. [CAM-UV implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/camuv.ts)
