# DAG falsification

`falsifyGraph()` checks whether data contradict independence statements implied by a proposed directed acyclic graph (DAG). Under the local Markov property, each node is independent of its non-descendants, excluding its parents, conditional on its parents. The implementation checks graph structure first and derives these local implications. [Pearl, 1995](https://doi.org/10.1093/biomet/82.4.669)

## How causal.js tests a graph

Supply measured data columns in graph node order or give that order explicitly with `observedNodeOrder`. Implications requiring an unobserved endpoint or conditioning variable are omitted. With no explicit test, the implementation selects Pearson chi-square for matrices containing only finite, integer-like entries and Fisher-Z otherwise. Pass `ciTest` to use a test suited to your data, such as `ChiSquareTest` for categorical variables with adequate expected counts. Without data, the function returns structural checks and implied independence statements.

By default, each conclusive test is compared with `alpha` (0.05). With `multipleTestingCorrection: "benjamini-hochberg"`, the function adjusts the available p-values before applying the threshold. Benjamini–Hochberg's false-discovery-rate guarantee depends on the joint behavior of the tests, which may share data and variables. [Benjamini and Hochberg, 1995](https://doi.org/10.1111/j.2517-6161.1995.tb02031.x)

## Runnable example

The proposed DAG `X → Z → Y` implies `X` and `Y` are independent given `Z`. The fixture makes `X` and `Y` agree in 90% of rows within each value of `Z`.

Save the example as `falsify.mjs` in `packages/causal`, then run `node falsify.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, ChiSquareTest, DenseMatrix, falsifyGraph } from "@kanaries/causal";

const graph = CausalGraph.fromNodeIds(["X", "Z", "Y"], { kind: "dag" });
graph.addDirectedEdge("X", "Z");
graph.addDirectedEdge("Z", "Y");

const rows = [];
for (const x of [0, 1]) {
  for (const z of [0, 1]) {
    for (let i = 0; i < 40; i += 1) {
      rows.push([x, z, i < 4 ? 1 - x : x]);
    }
  }
}
const data = new DenseMatrix(rows);
const result = falsifyGraph({
  graph: graph.toShape(),
  data,
  ciTest: new ChiSquareTest(data),
  observedNodeOrder: ["X", "Z", "Y"],
});
console.log(result.overallSummary.falsified); // true
console.log(result.failedImplications.map(({ x, y, conditioningSet }) => [x, y, conditioningSet]));
// [ [ 'Y', 'X', [ 'Z' ] ] ]
```

## Reading the result

`testedImplications` includes each raw p-value, any adjusted p-value, and a status of `passed`, `failed`, or `inconclusive`. `overallSummary.falsified` is true if a test rejects its implied independence and is null when no test produces a conclusive decision. A DAG that passes is a hypothesis that survived those specific tests. The task covers local Markov implications and does not distinguish Markov-equivalent DAGs. [Falsification implementation](https://github.com/Kanaries/causal-js/blob/main/packages/tasks/src/falsify.ts)
