# Missing-value PC

Missing-value PC (MVPC) learns a causal skeleton from continuous data with partially observed columns. Test-wise deletion uses only the rows needed for each conditional independence test. When being observed depends on other variables, selecting those rows can itself induce an association. MVPC models missingness with indicator variables and corrects a subset of the tests that can keep spurious edges. [Tu et al., Causal Discovery in the Presence of Missing Data, AISTATS 2019](https://proceedings.mlr.press/v89/tu19a.html)

## Assumptions and implementation

MVPC inherits PC's assumptions of acyclicity, causal Markov, faithfulness, and causal sufficiency for the substantive variables. This implementation uses Fisher-Z partial-correlation tests and needs sufficient usable rows and nonsingular correlation matrices for the tested subsets. The correction relies on the missingness graph and its detected indicator parents. Self-masking and arbitrary missing-not-at-random mechanisms can fall outside those assumptions. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts)

1. For each column with missing values, form a binary missingness indicator and run a restricted adjacency search for its parents.
2. Learn an initial PC skeleton with test-wise-deletion Fisher-Z. Each query uses the rows with observed values for the tested variables and its conditioning set.
3. Recheck edges using the detected missingness parents. For eligible queries, the implementation fits regressions against missingness predictors, shuffles predictor rows, and applies Fisher-Z to reconstructed data.
4. Orient the corrected skeleton with PC's collider and propagation rules. If a collider policy requests additional tests, it uses test-wise deletion.

[MVPC implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/mvpc.ts) · [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm)

## Runnable example

The example generates independent causes `X` and `Y` of the collider `W`. Making `X` more likely to be missing when `W` is high induces an `X — Y` adjacency in the test-wise-deletion run.

Save the example as `mvpc-example.mjs` in `packages/causal`, then run `node mvpc-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, mvpc } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const data = new DenseMatrix(Array.from({ length: 3000 }, () => {
  const x = normal();
  const y = normal();
  const w = 0.8 * x + 0.8 * y + 0.5 * normal();
  const observedX = w > 0.4 && uniform() < 0.9 ? NaN : x;
  return [observedX, y, w];
}));

const options = { data, nodeLabels: ["X", "Y", "W"], randomSeed: 1 };
const uncorrected = mvpc({ ...options, correction: "none" });
const corrected = mvpc(options);

function hasXY(result) {
  return result.graph.edges.some(({ node1, node2 }) =>
    [node1, node2].includes("X") && [node1, node2].includes("Y")
  );
}

console.log(hasXY(uncorrected)); // true
console.log(hasXY(corrected)); // false
console.log(corrected.missingnessIndicators, corrected.missingnessParents); // [0] [[2]]
```

## Options and output

- Encode missing entries as `NaN`. `correction: "mvcrtn-fisher-z"` is the default, and its predictor shuffle uses `randomSeed` (default `1`). Use `correction: "none"` for the test-wise-deletion baseline.
- `graph` normally has kind `cpdag`. `missingnessIndicators` contains only column indices whose indicators have detected parents. `missingnessParents[i]` lists the parent column indices for `missingnessIndicators[i]`.
- `sepsets` records separating sets as column indices. `maxDepth` describes the initial skeleton search. `testsRun` combines the initial and correction skeleton counts, and `correctionTestsRun` is the count for the second pass.

[MVPC options and result types](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
