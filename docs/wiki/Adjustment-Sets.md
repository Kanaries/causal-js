# Adjustment sets

Covariate adjustment identifies a total effect when a measured set blocks the relevant noncausal paths and avoids variables that would distort the causal effect. In `Z → X → Y` with `Z → Y`, adjusting for `Z` blocks the path `X ← Z → Y` while preserving the causal path. [Pearl, 1995](https://doi.org/10.1093/biomet/82.4.669)

## How causal.js checks a set

The implementation uses a constructive adjustment criterion. It first finds the non-treatment nodes on directed paths from treatment to outcome and excludes them and their descendants from adjustment. It then removes the first edge of each such path to form the *proper backdoor graph* and checks d-separation of treatment and outcome given the candidate set in that graph. [Van der Zander, Liśkiewicz, and Textor, 2014](https://proceedings.mlr.press/r12/zander14a.html)

Both functions take a directed acyclic graph (DAG) and one treatment and one outcome. You can include latent nodes to represent unmeasured causes. The search considers only measured covariates. A set's validity is conditional on the supplied graph, and numerical adjustment also requires sufficient overlap for the treatment values under study.

## Runnable example

Save the example as `adjustment.mjs` in `packages/causal`, then run `node adjustment.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, findAdjustmentSets, isAdjustmentSet } from "@kanaries/causal";

const graph = CausalGraph.fromNodeIds(["X", "Y", "Z"], { kind: "dag" });
graph.addDirectedEdge("Z", "X");
graph.addDirectedEdge("Z", "Y");
graph.addDirectedEdge("X", "Y");

const query = { graph: graph.toShape(), treatment: "X", outcome: "Y" };
const result = findAdjustmentSets(query);
console.log(result.canonicalSet); // ["Z"]
console.log(isAdjustmentSet({ ...query, adjustmentSet: [] }).valid); // false
```

## Reading the result

`canonicalSet` is computed separately from enumeration. It uses the eligible measured ancestors of treatment or outcome if that set passes validation, and returns `null` otherwise. An empty array means that adjusting for no covariates is valid. Each entry in `candidateSets` includes the variable list, minimality, and a witness with the tested conditioning set and forbidden node IDs. Use `isAdjustmentSet()` to evaluate a single proposed set without enumeration.

Enumerating covariate subsets is exponential in the number of eligible nodes. `maxSetSize` bounds the search, and `maxResults` limits the returned list. Counts describe the subsets actually searched. [Adjustment implementation](https://github.com/Kanaries/causal-js/blob/main/packages/tasks/src/adjustment.ts)
