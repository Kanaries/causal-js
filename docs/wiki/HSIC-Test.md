# HSIC independence test

The Hilbert–Schmidt Independence Criterion (HSIC) measures dependence between paired observations using kernels. Gaussian kernels let the test detect nonlinear relationships, including ones that can have near-zero linear correlation. [Gretton et al., 2007](https://proceedings.neurips.cc/paper_files/paper/2007/hash/d5cfead94f5350c12c322b5b664544c1-Abstract.html)

## How causal.js computes it

`hsicGammaPValue()` standardizes each input column, builds Gaussian Gram matrices using median-based bandwidths, and centers those matrices before measuring their alignment. The implementation returns `statistic` and `pValue`. With positive estimated null moments it uses a gamma approximation. If those estimates cannot support the approximation, the fallback is 1 for a nonpositive statistic and 0 otherwise. Those fallback values are uncalibrated. Its preprocessing is specific to this public helper. Some discovery algorithms keep their own raw-input variants for parity with their reference implementations. [Kernel independence implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/kernel-independence.ts)

Use paired, independent rows with equal sample counts on both sides. Either side can be a one-dimensional array or a matrix with one row per observation. The gamma approximation needs enough observations and variability for useful calibration. The Gram matrices use quadratic memory in sample size.

## Runnable example

The relationship is quadratic and symmetric around zero.

Save the example as `hsic.mjs` in `packages/causal`, then run `node hsic.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { hsicGammaPValue } from "@kanaries/causal";

const x = Array.from({ length: 81 }, (_, i) => (i - 40) / 20);
const y = x.map((value, i) => value ** 2 + 0.03 * Math.sin(i));
const result = hsicGammaPValue(x, y);
console.log(result.pValue < 0.05); // true
```

The p-value is for unconditional independence. To test independence given other variables, see [Kernel conditional independence](https://github.com/Kanaries/causal-js/wiki/Kernel-Conditional-Independence-Test).
