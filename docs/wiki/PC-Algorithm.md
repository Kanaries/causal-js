# PC algorithm

PC infers adjacencies and arrow directions by testing conditional independence between pairs of observed variables. Under its assumptions and with exact independence information, PC recovers a completed partially directed acyclic graph (CPDAG) representing the Markov equivalence class of the causal DAG. DAGs in the same class imply the same conditional independences. [Spirtes and Glymour, 1991](https://doi.org/10.1177/089443939100900106) · [Colombo and Maathuis, 2014](https://www.jmlr.org/papers/v15/colombo14a.html)

## When to use PC

Use PC when an acyclic causal model is appropriate, the modeled variables have no unmeasured common causes, and the sample is free of selection bias. The method assumes the causal Markov and faithfulness conditions, which connect the distribution's conditional independences with d-separation in the graph. Choose a test that matches the data and sampling assumptions. For example, use `FisherZTest` for continuous data under the Gaussian model, or `ChiSquareTest` for discrete data with adequate counts. If latent common causes or selection bias are plausible, consider `fci()`, which returns a partial ancestral graph (PAG). [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts)

## How it works

1. **Find the skeleton.** Start with a complete undirected graph. Test pairs first without conditioning, then with conditioning sets of increasing size drawn from the remaining neighbors of either endpoint. In the implementation, a p-value greater than `alpha` is a failure to reject independence and triggers deletion of that edge. PC records the conditioning set as a *separating set*. With `stable: true`, PC applies deletions after finishing the current conditioning-set size, keeping the neighborhoods fixed throughout that round.
2. **Orient unshielded colliders.** In a triple `X — Z — Y` with no edge between `X` and `Y`, the default rule uses the recorded separating sets for `X` and `Y`. If every recorded set excludes `Z`, the triple is a candidate for `X → Z ← Y`, subject to orientation conflicts and any supplied background knowledge. In the three-node collider, the empty set separates `X` and `Y`, and conditioning on `Z` opens the path between them.
3. **Propagate orientations.** Apply Meek rules to orient more edges while preserving the graph's constraints. For example, if `A → B — C` and `A` and `C` are nonadjacent, orienting `B → C` avoids introducing a new unshielded collider at `B`.

[PC implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/pc.ts)

## Runnable example

The sample uses a fixed seed and generates `Z` as a function of two independent Gaussian causes `X` and `Y`, plus independent noise.

Save the example as `pc-example.mjs` in `packages/causal`, then run `node pc-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, FisherZTest, pc } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const rows = Array.from({ length: 1000 }, () => {
  const x = normal();
  const y = normal();
  const z = 0.9 * x + 0.8 * y + 0.5 * normal();
  return [x, y, z];
});

const data = new DenseMatrix(rows);
const result = pc({
  data,
  ciTest: new FisherZTest(data),
  nodeLabels: ["X", "Y", "Z"],
});

console.log(result.graph.kind); // cpdag
console.log(result.graph.edges); // X → Z and Y → Z
```

## Reading the result

- **`graph`** stores edges by endpoint. `tail` at `node1` and `arrow` at `node2` means `node1 → node2`. In a CPDAG, two `tail` endpoints indicate an adjacency whose orientation varies across the represented DAGs. If the implementation cannot classify the output as a CPDAG, `kind` is `generic` and `graph.metadata.graphKindFallbackReason` describes the reason. [Graph IR format](https://github.com/Kanaries/causal-js/blob/main/docs/graph-ir-format.md)
- **`sepsets`** contains zero-based column indices. In the example, the entry for `x: 0` and `y: 1` includes `conditioningSets: [[]]`, meaning the empty set separated `X` and `Y` at the test threshold. [PC result type](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
- **`maxDepth`** is the last conditioning-set size reached in skeleton search. **`testsRun`** counts the tests during that search. Dense neighborhoods make the number of candidate conditioning sets grow quickly, and errors in the tests can carry through from the skeleton to the orientations. [PC implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/pc.ts)

`alpha` defaults to `0.05` and must lie strictly between `0` and `1`. `stable` defaults to `true` and applies to the skeleton search. The default collider policy is `ucRule: 0` (separating sets) with `ucPriority: 2` (favor existing orientations when a new collider would conflict). `ucRule: 1` uses max-p, and `ucRule: 2` uses definite-max-p. Inspect `describeAlgorithm("pc")` for the option schema. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts)

If the next task requires a DAG, `resolveDagForTasks(graph, { onUndirected: "extend" })` can select a consistent extension of a supported graph. Conclusions downstream then depend on that selected DAG. [From discovery to causal tasks](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/discovery-to-tasks.md)
