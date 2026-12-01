# Fast Causal Inference

Fast Causal Inference (FCI) uses conditional independence tests to learn which causal graph features can be identified when common causes or selection variables may be unmeasured. Its output is a partial ancestral graph (PAG) that represents an equivalence class of maximal ancestral graphs over the measured variables. [Spirtes, Meek, and Richardson, Causal Inference in the Presence of Latent Variables and Selection Bias](https://arxiv.org/abs/1302.4983) · [Spirtes, An Anytime Algorithm for Causal Inference, AISTATS 2001](https://proceedings.mlr.press/r3/spirtes01a.html)

## Assumptions and implementation

Use FCI with an acyclic causal system whose observed conditional independences are faithful to an ancestral graph, and supply a conditional independence test suitable for the data and sampling process. With finite samples, missed or spurious independence decisions can affect both adjacencies and orientations. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts)

1. Run an adjacency-based skeleton search and record separating sets. As in PC, stable search defers edge deletion until the end of the current conditioning-set size.
2. Start the edges with circle endpoints and use separating sets to orient unshielded colliders. Then search Possible-D-SEP for additional separators that can lie beyond either endpoint's immediate neighbors and prune the corresponding edges.
3. Reorient on the revised skeleton and propagate endpoint marks with rules for colliders, discriminating paths, and other graph patterns. [FCI implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/fci.ts)

## Runnable example

The example supplies exact independence answers from a known DAG, with `U` and `V` hidden from the search. The one data row supplies the observed column count. For continuous observational samples under a Gaussian model, supply your data matrix and use `new FisherZTest(data)` as `ciTest`.

Save the example as `fci-example.mjs` in `packages/causal`, then run `node fci-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, DSeparationTest, DenseMatrix, fci } from "@kanaries/causal";

const observed = ["X", "A", "B", "C"];
const dag = CausalGraph.fromNodeIds([...observed, "U", "V"]);
for (const [from, to] of [
  ["X", "A"], ["A", "C"], ["U", "A"], ["U", "B"], ["V", "B"], ["V", "C"],
]) {
  dag.addDirectedEdge(from, to);
}

const result = fci({
  data: new DenseMatrix([[0, 0, 0, 0]]),
  nodeLabels: observed,
  ciTest: new DSeparationTest(dag, observed),
});

console.log(result.graph.kind); // pag
console.log(result.graph.edges.map(({ node1, endpoint1, endpoint2, node2 }) =>
  [node1, endpoint1, endpoint2, node2].join(" ")
));
// X circle arrow A, A arrow arrow B, A tail arrow C, B arrow arrow C
```

## Options and output

- `alpha` defaults to `0.05` and `stable` to `true`. `depth` limits conditioning-set size in the initial skeleton search. `maxPathLength` bounds the discriminating-path search. Both default to `-1` for an unlimited search. Smaller limits can leave extra adjacencies or fewer resolved endpoints.
- In a PAG edge, a `circle` records unresolved information at that endpoint, and an `arrow` rules out that endpoint as an ancestor of the opposite endpoint and of the selection variables. An `arrow` at both ends is consistent with latent confounding, as in the example's `A ↔ B`. The explicit hidden nodes are absent from the returned PAG.
- `sepsets` uses zero-based column indices, `maxDepth` reports the final initial-skeleton depth, and `testsRun` counts calls to the independence test across stages. Directed edges also carry `pathType` and `visibility` metadata based on graph rules.

[Graph IR format](https://github.com/Kanaries/causal-js/blob/main/docs/graph-ir-format.md) · [FCI options and result types](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
