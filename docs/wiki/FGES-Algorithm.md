# Fast Greedy Equivalence Search (FGES)

Select `engine: "fges"` in `ges()` to reuse insertion and deletion candidates as the search progresses. This single-threaded TypeScript engine is designed for sparse tables and uses the same operators, score convention, and tie order as the default `"ges"` engine. FGES originated as a set of caching and parallelization techniques for greedy search over DAG equivalence classes. [Ramsey et al. (2017)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5380925/) · [GES operators and assumptions](https://github.com/Kanaries/causal-js/wiki/GES-Algorithm)

## Usage

```js
import { DenseMatrix, GaussianBicScore, ges } from "@kanaries/causal";

const data = new DenseMatrix([
  [0, 0, 0], [0, 1, 1.1], [1, 0, 0.9], [1, 1, 2],
  [0, 0, 0.1], [0, 1, 1], [1, 0, 1.1], [1, 1, 2.1]
]);
const options = {
  data,
  score: new GaussianBicScore(data),
  nodeLabels: ["X", "Y", "Z"],
  engine: "fges"
};
const result = ges(options);
console.log(result.cpdag.edges, result.score);
```

Use the CPDAG to report the selected equivalence class. An undirected edge has more than one compatible orientation. The returned `dag` gives one consistent extension. An explicit nonnegative integer `maxParents` bounds the parent set scored by each insertion. The default retains the GES directed-parent pruning heuristic. For causal interpretation, the GES assumptions include acyclicity, causal sufficiency, the Markov condition, and faithfulness. Choose a deterministic decomposable score defined on the candidate parent sets. The built-in Gaussian BIC and discrete BDeu scores are supported. For the task interface, pass the same options to `discoverGraph({ algorithm: "ges", options })` and inspect `agent.provenance.configuration["options.engine"]`.

## Candidate reuse and limits

Each target has a sorted list of locally improving moves. A completed move can change CPDAG orientations beyond its endpoints. The engine compares the previous and completed graphs and rebuilds the lists for changed endpoints and their neighbors. These lists cover changes to parent sets, source adjacencies and local clique conditions. Before accepting an insertion, it checks semi-directed paths on the current graph. A previously blocked insertion can therefore become eligible after a change elsewhere. The backward phase starts with its own lists.

The initial search still considers every ordered pair. The graph and Gaussian score each use quadratic space in the column count. Dense neighborhoods can produce exponentially many subsets and cached candidates. The benchmark below measures the portable implementation on two sparse tables.

## Reproduce the benchmark

Run from the repository root with an installed workspace.

```sh
pnpm --filter @kanaries/causal build
node examples/benchmark-fges.mjs 48 600 3
node examples/benchmark-fges.mjs 96 600 3
```

Each table contains 600 independent samples from disjoint four-variable linear Gaussian chains with coefficient 0.8. The generator uses seed 7281. The script starts a fresh Node process for each trial, alternates the engine order, and checks exact equality of the CPDAG, representative DAG, move counts and score. Timings include Gaussian BIC construction and graph search. Peak resident memory includes the runtime, data, score and search. Values below are medians across three trials per engine on an Apple M4, macOS arm64, Node v24.14.0. [Benchmark source](https://github.com/Kanaries/causal-js/blob/main/examples/benchmark-fges.mjs)

| Columns | Engine | Elapsed | Peak RSS | Local score calls | Selected edges |
| ---: | --- | ---: | ---: | ---: | ---: |
| 48 | GES | 306 ms | 83.9 MiB | 294,448 | 37 |
| 48 | FGES | 84 ms | 78.6 MiB | 26,270 | 37 |
| 96 | GES | 3,645 ms | 154.2 MiB | 2,599,494 | 79 |
| 96 | FGES | 570 ms | 105.7 MiB | 121,008 | 79 |

Score calls include hits in the built-in local-score cache. The 48-column runs returned a score of 331.3110536135472 and the 96-column runs returned 316.12398881628053.
