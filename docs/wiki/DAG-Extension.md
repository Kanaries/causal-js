# Consistent DAG extension

A partially directed acyclic graph (PDAG) can leave some edge directions open. A consistent extension orients those edges while preserving the adjacencies, existing arrows, and unshielded colliders. For a completed PDAG (CPDAG), the result is one DAG in the represented Markov equivalence class. [Dor and Tarsi, 1992](https://ftp.cs.ucla.edu/pub/stat_ser/r185-dor-tarsi.pdf)

## How causal.js extends a graph

`resolveDagForTasks()` uses the Dor–Tarsi algorithm when `onUndirected: "extend"` is set. It repeatedly selects a vertex that can become a sink without creating a new unshielded collider, orients its undirected neighbors into it, and removes it from the working graph. If no eligible vertex exists before the graph is exhausted, the graph has no consistent extension.

The bridge defaults to `onUndirected: "reject"`. For a graph with undirected edges, opt in with `onUndirected: "extend"` and supply a graph of kind `cpdag` or `generic`. It rejects graphs marked as PAGs and inputs with circles or bidirected edges. Read the returned `assumptions` and `caveats` before you use the result for adjustment or effect identification. A conclusion from one extension is conditional on the selected orientations. [Discovery-to-task bridge](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/discovery-to-tasks.md)

## Runnable example

Save the example as `extend.mjs` in `packages/causal`, then run `node extend.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, resolveDagForTasks } from "@kanaries/causal";

const graph = CausalGraph.fromNodeIds(["X", "Z", "Y"], { kind: "cpdag" });
graph.addUndirectedEdge("X", "Z");
graph.addUndirectedEdge("Z", "Y");

const result = resolveDagForTasks(graph, { onUndirected: "extend" });
console.log(result.dag.kind, result.wasExtended, result.unresolvedEdgeCount); // dag true 2
console.log(result.dag.edges);
```

`dag` is the extended graph. `unresolvedEdgeCount` counts the undirected edges in the original input that needed an orientation, and `wasExtended` reports whether extension was needed. [Bridge implementation](https://github.com/Kanaries/causal-js/blob/main/packages/tasks/src/bridge.ts)
