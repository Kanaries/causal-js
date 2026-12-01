# Greedy Relaxations of the Sparsest Permutation (GRaSP)

GRaSP searches over permutations of variables. Each permutation defines a topological ordering, with possible parent arrows going from earlier variables to later ones. The algorithm improves the ordering with a *tuck* operation that moves a variable and intervening ancestors ahead of one of its current parents. The paper studies several versions of this search and the assumptions for their consistency. [Lam, Andrews, and Ramsey, *Greedy Relaxations of the Sparsest Permutation Algorithm* (2022)](https://proceedings.mlr.press/v180/lam22a.html)

## Assumptions

The implementation needs a compatible, decomposable, lower-is-better local score bound to the data. For example, `GaussianBicScore` models linear Gaussian relationships in independently sampled rows. An acyclic, causally sufficient system and a suitable statistical score are needed for causal interpretation. The finite-depth JavaScript search is heuristic and can depend on the starting order. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts) · [Gaussian BIC score](https://github.com/Kanaries/causal-js/wiki/Gaussian-BIC-Score)

## How it works in causal.js

1. Shuffle the variables to obtain a starting order. For each variable, a grow-shrink search considers parent choices among earlier variables, adding and removing parents according to the local score.
2. Try tucks along current parent-child edges and rescore the affected portion of the ordering. Accept a score-improving move and allow bounded lookahead through score-neutral moves. After an initial tuck, the lookahead only tries covered parent-child edges, for which the child has exactly the same parents as the parent plus that parent itself.
3. Build the DAG from the final ordering and parent sets, then convert it to a CPDAG.

Use `depth` to control lookahead. The default is `3`, and deeper search can cost more. Use `randomSeed` to reproduce the initial shuffle and the order of candidate exploration. Without a seed, the search uses `Math.random`. [GRaSP implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/grasp.ts)

## Runnable example

The generated samples come from the collider `X → Z ← Y`, and the separate search seed makes the permutation search repeatable.

Save the example as `grasp-example.mjs` in `packages/causal`, then run `node grasp-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, GaussianBicScore, grasp } from "@kanaries/causal";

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
const result = grasp({ data, score, nodeLabels, depth: 3, randomSeed: 42 });

console.log(result.cpdag.edges); // X → Z and Y → Z
console.log(result.order.map(index => nodeLabels[index])); // ["X", "Y", "Z"]
console.log(result.edgeCount); // 2
```

## Reading the result

- `order` holds the final topological order of the representative `dag` as zero-based input column indices.
- `cpdag` represents the equivalence class of that DAG. The selected order may assign directions to adjacencies that remain undirected in the CPDAG.
- `score` is the total lower-is-better objective for the final DAG. `edgeCount` and `depth` report the size of the selected graph and the configured lookahead. [GRaSP result contract](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
