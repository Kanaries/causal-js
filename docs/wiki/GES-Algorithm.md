# Greedy Equivalence Search (GES)

GES learns a completed partially directed acyclic graph (CPDAG) by scoring whole classes of Markov-equivalent DAGs. It starts from an empty graph and uses local scores to decide which insertions and deletions improve the fit. The CPDAG retains the directions shared by all DAGs in the selected class. [Chickering, *Optimal Structure Identification With Greedy Search* (2002)](https://jmlr.org/papers/v3/chickering02b.html)

## Assumptions

For a causal interpretation, the modeled variables should admit an acyclic, causally sufficient model, with the usual Markov and faithfulness assumptions. Use a decomposable, lower-is-better score bound to the same data and column order. Score equivalence gives equivalent DAGs the same score, while local consistency is needed for the original algorithm's large-sample recovery result. Use `GaussianBicScore` for linear Gaussian relationships or `BDeuScore` for discrete categories. Both model independently sampled rows. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts) · [Gaussian BIC score](https://github.com/Kanaries/causal-js/wiki/Gaussian-BIC-Score) · [BDeu score](https://github.com/Kanaries/causal-js/wiki/BDeu-Score)

## How it works in causal.js

1. **Forward search.** Test valid insertions, including compatible orientations around their endpoints. Apply the insertion with the largest score decrease and repeat until no insertion improves the score.
2. **Backward search.** Starting from the resulting CPDAG, test valid deletions and keep taking the deletion with the largest score decrease. Local rescoring makes each comparison depend on the affected variable's parent set.
3. **Graph conversion.** After each move, convert the modified graph through a consistent DAG extension to recover its CPDAG. The result includes that CPDAG and an accompanying representative DAG.

If supplied, `maxParents` must be a nonnegative integer and bounds the candidate parent set used to score each insertion. The default retains a directed-parent pruning heuristic. Search is greedy and can miss the global score optimum. The implementation runs the insert and delete phases, so `reverseSteps` is always `0`. [GES implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/ges.ts)

For wide, sparse graphs, select `engine: "fges"` to reuse locally improving candidates between moves. [FGES engine and benchmark](https://github.com/Kanaries/causal-js/wiki/FGES-Algorithm)

## Runnable example

It uses the same simulated Gaussian collider as the PC guide. [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm)

Save the example as `ges-example.mjs` in `packages/causal`, then run `node ges-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, GaussianBicScore, ges } from "@kanaries/causal";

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
const result = ges({ data, score, nodeLabels });

console.log(result.cpdag.kind); // cpdag
console.log(result.cpdag.edges); // X → Z and Y → Z
console.log(result.forwardSteps, result.backwardSteps); // 2 0
```

## Reading the result

- `cpdag` represents the equivalence class. A tail-to-tail edge is undirected because its direction varies within the class.
- `dag` is one consistent extension. Treat directions on edges left undirected in the CPDAG as choices made by that extension.
- `score` is the search objective, with lower values preferred on the same data and scoring configuration. `forwardSteps` and `backwardSteps` count accepted moves. [GES result contract](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
