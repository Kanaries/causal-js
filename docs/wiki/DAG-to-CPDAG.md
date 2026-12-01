# DAG to CPDAG conversion

A completed partially directed acyclic graph (CPDAG) represents all DAGs in the same Markov equivalence class. It keeps an arrow when that direction is shared by all members of the class and uses an undirected edge when the direction can vary. [Chickering, 1995](https://maxchickering.com/publications/uai95.pdf)

## How causal.js converts a DAG

`dagToCpdag()` orders the DAG's edges topologically and labels them compelled or reversible. Unshielded colliders force their incoming directions, and earlier compelled labels can force additional edges under the algorithm's labeling rules. The output contains the same adjacencies as the input. [Graph IR implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/graph-ir.ts)

Supply a fully directed acyclic graph. The function operates on graph structure and uses no dataset. Its result represents observational Markov equivalence for the given DAG and does not carry additional restrictions from interventions or background knowledge.

## Runnable example

The chain has no unshielded collider, so both adjacencies are reversible within its class.

Save the example as `cpdag.mjs` in `packages/causal`, then run `node cpdag.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, dagToCpdag } from "@kanaries/causal";

const dag = CausalGraph.fromNodeIds(["X", "M", "Y"], { kind: "dag" });
dag.addDirectedEdge("X", "M");
dag.addDirectedEdge("M", "Y");

const cpdag = dagToCpdag(dag).toShape();
console.log(cpdag.kind); // cpdag
console.log(cpdag.edges.map(({ endpoint1, endpoint2 }) => [endpoint1, endpoint2]));
// [["tail", "tail"], ["tail", "tail"]]
```

To orient a CPDAG into one member DAG for a downstream task, see [Consistent DAG extension](https://github.com/Kanaries/causal-js/wiki/DAG-Extension).
