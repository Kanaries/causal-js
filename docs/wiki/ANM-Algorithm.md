# Pairwise ANM algorithm

The pairwise additive noise model (ANM) tests causal direction between two variables. If `Y = f(X) + E` and the disturbance `E` is independent of `X`, the forward fit can explain the data with independent additive noise. The reverse fit often leaves residual dependence, for example when the mechanism is sufficiently nonlinear. [Hoyer et al., NeurIPS 2008](https://proceedings.neurips.cc/paper_files/paper/2008/hash/f7664060cc52bc6f3d620bcedc94a4b6-Abstract.html)

## When to use ANM

Use ANM on paired, independently sampled continuous observations when a two-variable causal model with additive independent noise is plausible. A causal interpretation assumes no latent common cause or feedback. Even when the additive model is appropriate, some distributions admit both directions. Linear Gaussian models are a familiar example.

## How it works

1. Regress `Y` on `X` and subtract the fitted values from `Y`. Test the resulting residuals for independence from `X`.
2. Regress `X` on `Y` and test the reverse residuals for independence from `Y`.
3. Return both directions' statistics and p-values. A small p-value is evidence against predictor–residual independence. A larger p-value reflects a failure to reject at the chosen threshold.

Call `anm(x, y, options?)` with equal-length arrays, at least eight finite pairs, and variation in each variable. The default regressor is deterministic radial basis function (RBF) kernel regression, and the independence test is unconditional KCI. You can provide `options.regressor` with a `fitPredict(predictor, response)` method returning a method name and one finite fitted value per observation, or pass `options.kci` to configure the test. The dense kernel computations are most practical for modest sample sizes. [ANM implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/anm.ts)

## Runnable example

The sample generates a cubic causal relationship with independent Gaussian noise.

Save the example as `anm-example.mjs` in `packages/causal`, then run `node anm-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { anm } from "@kanaries/causal";

let seed = 1948;
function uniform() {
  seed = (seed + 0x6d2b79f5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
  return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
}
let spare;
function normal() {
  if (spare !== undefined) {
    const value = spare;
    spare = undefined;
    return value;
  }
  let radiusInput = uniform();
  while (radiusInput === 0) radiusInput = uniform();
  const radius = Math.sqrt(-2 * Math.log(radiusInput));
  const angle = 2 * Math.PI * uniform();
  spare = radius * Math.sin(angle);
  return radius * Math.cos(angle);
}

const x = [];
const y = [];
for (let index = 0; index < 72; index += 1) {
  const cause = -2 + 4 * uniform();
  x.push(cause);
  y.push(cause ** 3 + 0.45 * normal());
}

const result = anm(x, y);
console.log(result.forwardPValue > 0.05);  // true
console.log(result.backwardPValue < 0.05); // true
```

## Reading the result

- **`forwardPValue`** concerns the hypothesis that the residuals from fitting `y` are independent of `x`. **`backwardPValue`** tests the analogous hypothesis for fitting `x`.
- **`forward`** and **`backward`** contain the test statistic, fitted values, residuals, residual variance, and regression diagnostics.
- The p-values refer to independence hypotheses. If neither direction is rejected, both fits are compatible with those tests. If both are rejected, both additive fits lack support at that threshold. The direct pairwise API returns scores and leaves any direction decision to the caller. [ANM implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/anm.ts)
