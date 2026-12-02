# Greedy Interventional Equivalence Search

`gies()` learns an interventional essential graph from a continuous data table and known perfect intervention targets. For example, two correlated variables can have an undirected observational edge. Randomizing just one of them can distinguish which orientation agrees with both environments. Randomizing both together does not, by itself, distinguish their two orientations. [Hauser and Bühlmann, JMLR 2012](https://jmlr.org/papers/v13/hauser12a.html)

## A randomized intervention on X

This example generates observational data from `X → Y` and a second environment in which an external randomizer generates `X` at a larger variance. The mechanism for `Y` is shared. The fixed seed makes the example reproducible.

```js
import { DenseMatrix, gies } from "@kanaries/causal";

let state = 92;
function uniform() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return (state + 0.5) / 4294967296;
}
function noise() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const rows = [];
const regimeIndex = [];
for (let i = 0; i < 720; i++) {
  const regime = i % 2;
  const x = (regime === 0 ? 1 : 3) * noise();
  rows.push([x, x + 0.5 * noise()]);
  regimeIndex.push(regime);
}
const options = {
  data: new DenseMatrix(rows),
  nodeLabels: ["X", "Y"],
  interventionTargets: [[], [0]],
  regimeIndex
};
const fit = gies(options);
console.log(fit.graph.kind, fit.graph.edges);
// interventional-essential, X -> Y
console.log(fit.score, fit.forwardSteps, fit.backwardSteps, fit.turningSteps);
```

## Data and assumptions

- Rows are independent observations, columns are measured variables. `regimeIndex[row]` selects the row's environment. Rows from different environments can be interleaved.
- `interventionTargets[regime]` lists the column indices whose mechanisms were replaced. An empty array specifies observation. Multiple targets per intervention and repetitions of a target set across environments are supported. Every declared environment must have samples, and each variable must remain untargeted in at least one observed environment. This last property is called a *conservative* intervention family.
- Interpret orientations causally under an acyclic, causally sufficient linear Gaussian structural model with independent errors, faithful distributions, correctly labeled perfect interventions and invariant coefficients for untargeted mechanisms. The fit centers each variable separately within each environment, matching the Python reference's treatment of intercepts. Pure changes in means disappear during centering.
- Each response must show within-environment variation among its untargeted rows. Candidate parent regressions need sufficient independent observations, full column rank and positive residual variance. Degenerate fits and missing or infinite inputs raise an error.

## Score and search

For response `j`, the regression pools rows from environments in which `j` was untouched. Values of experimentally targeted **predictors** in those rows still contribute to the regression. With `n_j` eligible rows, residual variance `RSS_j / n_j`, parent set `P_j` and total row count `N`, the local score is

```text
−(n_j / 2) × [1 + log(RSS_j / n_j)] − (log N / 2) × (|P_j| + 1).
```

The reported score sums these terms. A larger value indicates a better fit under this criterion. The Gaussian normalizing constant and the densities of the external interventions are omitted. The score and the 0.001 minimum improvement threshold follow the Python reference. [gies 0.0.3](https://pypi.org/project/gies/0.0.3/) · [Reference implementation](https://github.com/juangamella/gies)

Starting from the empty graph, forward search adds an arrow, backward search removes one, and turning search reverses one. Each phase chooses the best improvement across representatives of the current equivalence class. The three phases repeat until none improves the score. This implementation considers feasible parent sets at the affected endpoints and seeks a consistent DAG extension. For a reversal, the two endpoints must admit consecutive positions in some topological order of that representative. After a move, arrows retain their direction if the design separates their endpoints or the graph strongly protects the direction. The remaining orientations are relaxed according to Algorithm 1 of the paper. Dense undirected neighborhoods can have exponentially many candidate parent sets.

## Results and workflow

- `graph` and `interventionalEssentialGraph` refer to the same result, with graph kind `interventional-essential`. A directed edge has that orientation in every DAG in the selected interventional equivalence class. An undirected edge admits both directions. The result retains the intervention target sets.
- `dag` is one complete directed representative of that class. The task API `discoverGraph({ algorithm: "gies", options })` returns the interventional essential graph by default. Use `graphPreference: "dag"` when a downstream computation explicitly needs a representative. Any additional orientations selected for that representative depend on this choice.
- `moves` records the phase, column indices and score gain per step. For a turn, `from` and `to` give the direction **after** reversal. A turn can enable new insertions and deletions on the next pass.
- `stabilityAnalysis` resamples within each environment. It multiplies each environment's row count by `sampleFraction`, rounds to the nearest integer (at least one row), and draws that many rows with replacement from the same environment. Row and regime labels stay paired. Bootstrap replicates still need enough within-environment variation to estimate the local models.

The reference fixture uses six variables, 165 observations and targets `[]`, `[2]` and `[4, 5]`. Python GIES with only forward and backward phases scores −480.4131. With turning and iteration, both implementations score −460.9593 and select the same ten directed edges. Additional tests compare all 543 four-node DAGs with exact equivalence-class enumeration under three intervention designs. [Regression tests](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/gies.test.ts)
