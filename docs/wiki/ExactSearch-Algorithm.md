# Exact DAG Search (ExactSearch)

`exactSearch()` finds a directed acyclic graph (DAG) that minimizes a decomposable score over the admissible graph space. It uses the fact that a variable's parents must precede it in a topological order. A partial order can therefore be summarized by the set of variables that have already been placed. [Silander and Myllymäki, *A Simple Approach for Finding the Globally Optimal Bayesian Network Structure* (2006)](https://arxiv.org/abs/1206.6875)

## Assumptions

Supply a lower-is-better local score bound to the input matrix, such as `GaussianBicScore` for independently sampled linear Gaussian data. Decomposability lets the search sum one term per variable and its parent set. The optimum is defined by that score and any graph constraints. A causal interpretation additionally requires that the observed DAG model and the score's statistical assumptions are appropriate. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts) · [Gaussian BIC score](https://github.com/Kanaries/causal-js/wiki/Gaussian-BIC-Score)

## How it works in causal.js

Both backends build tables for finding the best feasible parents of a variable given an available set of predecessors.

- **`searchMethod: "dp"`** uses the Silander–Myllymäki recurrence. For each subset, it tries each possible last variable, adds that variable's best feasible local score to the optimal score of the remaining subset, and keeps the minimum. The limit is 18 variables.
- **`searchMethod: "astar"`** is the default. It searches for a lowest-cost path in the order graph and uses a lower bound on the score of variables still to be placed. `usePathExtension` defaults to `true`. The optional conflict-based heuristic is enabled with `useKCycleHeuristic`. The limit is 24 variables. [Yuan, Malone, and Wu, *Learning Optimal Bayesian Networks Using A\* Search* (2011)](https://ijcai.org/proceedings/2011/364)

The number of candidate parent sets can grow exponentially with the number of variables. Set `maxParents` or provide `superGraph` to narrow the search within the backend's hard limits. `superGraph` and `includeGraph` take square adjacency matrices in data-column order, with `[parent][child]` indexing. An entry of `1` in `superGraph` permits an arrow. An entry of `1` in `includeGraph` requires an arrow. Required arrows must be permitted, form an acyclic graph, and stay within the parent bound. [ExactSearch implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/exact-search.ts)

## Runnable example

The two searches use the same data and require the arrow from `X` to `Z`.

Save the example as `exact-search-example.mjs` in `packages/causal`, then run `node exact-search-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, GaussianBicScore, exactSearch } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const data = new DenseMatrix(Array.from({ length: 1000 }, () => {
  const x = normal();
  const y = normal();
  return [x, y, 0.9 * x + 0.8 * y + 0.5 * normal()];
}));
const score = new GaussianBicScore(data);
const nodeLabels = ["X", "Y", "Z"];
const options = {
  data,
  score,
  nodeLabels,
  maxParents: 2,
  includeGraph: [
    [0, 0, 1],
    [0, 0, 0],
    [0, 0, 0],
  ],
};

const dp = exactSearch({ ...options, searchMethod: "dp" });
const astar = exactSearch({ ...options, searchMethod: "astar" });

console.log(dp.dag.edges); // X → Z and Y → Z
console.log(astar.cpdag.kind); // cpdag
console.log(Math.abs(dp.score - astar.score) < 1e-8); // true
```

## Reading the result

- `dag` is an optimal feasible DAG. Ties may be resolved differently by the two backends.
- `cpdag` describes the ordinary Markov equivalence class of the selected DAG. Consult `dag` to see the required directions when the CPDAG leaves an edge undirected.
- `score` is the optimal objective value, with lower values preferred on the same data and score. `evaluatedParentSets` counts the candidate parent sets scored. `evaluatedOrderStates` counts subset states visited by DP or expanded by A*. [ExactSearch result contract](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
