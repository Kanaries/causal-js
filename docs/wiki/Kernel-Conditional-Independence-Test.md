# Kernel conditional independence test

`KciTest` looks for nonlinear dependence by computing similarity between observations with kernels. The unconditional path uses the Hilbert–Schmidt independence criterion (HSIC) on centered kernel matrices. The conditional path also builds a kernel on the conditioning variables and uses regularized kernel regression to remove their contribution before measuring the remaining association. [Zhang, Peters, Janzing, and Schölkopf, Kernel-based Conditional Independence Test and Application in Causal Discovery, UAI 2011](https://arxiv.org/abs/1202.3775)

## Assumptions and implementation

KCI accepts complete, finite numeric data. The reference null assumes independent observations, and power depends on sample size, the kernel choice and bandwidth, and the dimension of the conditioning set. The implementation constructs dense sample-by-sample kernel matrices and uses matrix decompositions in the conditional path, which can be expensive for large samples. [Kernel implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/kernel-independence.ts)

## Runnable example

Both variables depend on the square of a shared cause `Z`, and their noise terms are independent. KCI detects marginal dependence in the sample and fails to reject independence after conditioning on `Z`.

Save the example as `kci-example.mjs` in `packages/causal`, then run `node kci-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, KciTest } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const data = new DenseMatrix(Array.from({ length: 100 }, () => {
  const z = 2 * uniform() - 1;
  const signal = 4 * z * z;
  return [signal + 0.6 * normal(), signal + 0.6 * normal(), z];
}));

const test = new KciTest(data);
console.log(test.test(0, 1) < 0.05);      // true
console.log(test.test(0, 1, [2]) < 0.05); // false
```

## Options and output

- `test(x, y, conditioningSet)` uses zero-based column indices, returns a p-value, and caches repeat queries. An empty or omitted conditioning set selects the unconditional test.
- `kernelX`, `kernelY`, and `kernelZ` support `"Gaussian"` (the default), `"Linear"`, or `"Polynomial"`. Gaussian bandwidth selection can be `"empirical"` (the default), `"median"`, or `"manual"`.
- `approx: true` selects the default gamma approximation. With `approx: false`, the reference distribution is sampled from the spectrum. `nullSampleSize` controls the draw count, and `randomSeed` controls the conditional branch's simulation.
- Pass the instance as `ciTest` to an algorithm such as `pc({ data, ciTest: test })` or `fci({ data, ciTest: test })`.

[Public KCI wrapper](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts) · [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm) · [FCI algorithm](https://github.com/Kanaries/causal-js/wiki/FCI-Algorithm)
