# D-separation

D-separation reads conditional independences implied by the paths in a directed acyclic graph (DAG). Two nodes are d-separated by a conditioning set when that set blocks every path between them. If the distribution satisfies the graphical Markov property for the DAG, d-separation implies conditional independence. [Geiger, Verma, and Pearl, 1990](https://dang.cs.technion.ac.il/journal_papers/geiger1990identifying.pdf)

## When to use it

Use `DSeparationTest` when the graph is already known, for instance to inspect its implications or give a discovery algorithm an oracle for a synthetic DAG. The constructor accepts a `CausalGraph` with only directed edges and no directed cycles. You can include explicit latent nodes in the DAG and supply a separate `observedNodeIds` list to map observed data columns to graph nodes.

## How it works

A path is blocked when it contains a conditioned non-collider, or when it contains a collider with neither the collider nor any descendant in the conditioning set. A collider is a node with both adjacent path arrows pointing into it. The implementation traverses a queue of nodes paired with the direction of arrival, using the conditioning set and its ancestors to determine which edges can be followed. The search stops if it reaches the target along an active path. [D-separation implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)

## Runnable example

In this DAG, `C` is a collider between `A` and `B`. Conditioning on `C` or its descendant `D` opens the path.

Save the example as `d-separation-example.mjs` in `packages/causal`, then run `node d-separation-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, DSeparationTest, GRAPH_KIND } from "@kanaries/causal";

const observed = ["A", "B", "C", "D"];
const dag = CausalGraph.fromNodeIds(observed, { kind: GRAPH_KIND.dag });
dag.addDirectedEdge("A", "C");
dag.addDirectedEdge("B", "C");
dag.addDirectedEdge("C", "D");

const oracle = new DSeparationTest(dag, observed);
console.log(oracle.test(0, 1));      // 1, d-separated
console.log(oracle.test(0, 1, [2])); // 0, d-connected given C
console.log(oracle.test(0, 1, [3])); // 0, d-connected given D
```

## Reading the result

`test(x, y, conditioningSet?)` uses zero-based positions in the observed-node list. If the list is omitted, the graph's node order supplies the mapping. The result is `1` for d-separation and `0` for d-connection. These values are graph-oracle answers expressed through the conditional-independence test interface. Their interpretation follows the graph supplied to the constructor. [D-separation implementation](https://github.com/Kanaries/causal-js/blob/main/packages/core/src/ci.ts)
