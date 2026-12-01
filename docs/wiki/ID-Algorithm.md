# Complete ID algorithm

The ID algorithm derives an unconditional intervention distribution from the joint observational distribution and a causal graph. A bidirected edge in an acyclic directed mixed graph (ADMG) represents an unmeasured common cause. ID handles graphs where directed and bidirected edges coexist between the same nodes, including an `X → Y` edge alongside `X ↔ Y`, called a *bow*. [Shpitser and Pearl, 2006](https://cdn.aaai.org/AAAI/2006/AAAI06-191.pdf)

## How it works

ID recursively restricts the graph to relevant ancestors and splits the post-intervention graph into *districts*, or sets connected by bidirected paths. It identifies the district factors from the current distribution kernel and marginalizes variables outside the outcome. Some factors require ratios of prefix marginals of the recursive kernel. If the recursion reaches ID's failure case, it returns two induced graphs containing a hedge that witnesses non-identifiability for the supplied graph.

The experimental implementation takes an observed DAG or ADMG. Represent hidden confounding with bidirected ADMG edges. Treatment and outcome sets must be disjoint. `identifyById()` accepts joint queries, while `identifyEffect({ backend: "id", ... })` uses singleton treatment and outcome IDs. Conditional interventions (IDC) and counterfactual queries are outside this interface. [ID API and derivation trace](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/id-identification.md)

## Runnable example

In this ADMG, the mediator makes the effect identifiable despite the unmeasured common cause of `X` and `Y`.

Save the example as `id.mjs` in `packages/causal`, then run `node id.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, identifyById } from "@kanaries/causal";

const graph = CausalGraph.fromNodeIds(["X", "M", "Y"], { kind: "admg" });
graph.addDirectedEdge("X", "M");
graph.addDirectedEdge("M", "Y");
graph.addBidirectedEdge("X", "Y");

const result = identifyById({ graph: graph.toShape(), treatment: ["X"], outcome: ["Y"] });
console.log(result.identified); // true
console.log(result.expressionTree);
```

## Reading the result

On success, `expressionTree` can contain probability, product, summation, constant, and quotient nodes. A sum binds variables within its own subtree. If you evaluate the formula numerically, preserve that binding and check that denominator terms are defined for the queried support. On failure, `idFailureWitness` contains the two graphs reached by the recursion. `trace` records the ID steps on both paths. [ID implementation](https://github.com/Kanaries/causal-js/blob/main/packages/tasks/src/id.ts)
