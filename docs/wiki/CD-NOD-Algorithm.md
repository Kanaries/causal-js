# CD-NOD

CD-NOD uses changes across domains or over time to learn about causal structure. The context variable captures the setting in which an observation was collected. Its adjacencies can flag variables whose generating mechanisms vary with that setting under the model assumptions. [Huang et al., Causal Discovery from Heterogeneous/Nonstationary Data, JMLR 2020](https://jmlr.org/papers/v21/19-232.html)

## Assumptions and implementation

Supply a context that captures meaningful distribution shifts and a conditional independence test that is appropriate for the augmented data. Interpret the procedure under the causal Markov and faithfulness assumptions for an acyclic system. Adding a time index to autocorrelated samples leaves the test's sampling assumptions to be checked separately. [Algorithm metadata](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/agent-metadata.ts)

The causal.js implementation appends the context as an extra column, learns a PC skeleton, orients the surviving context adjacencies outward from the context, and runs PC collider and propagation rules on the augmented graph. This covers context augmentation and context-edge orientation. The paper also develops independent-change orientation and driving-force estimation, which are outside the shipped implementation. [CD-NOD implementation](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/cdnod.ts) · [PC algorithm](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm)

## Runnable example

The domain shifts the mean of `X`, and `Y` responds to `X`. This example supplies Fisher-Z for a linear shift with independent Gaussian noise.

Save the example as `cdnod-example.mjs` in `packages/causal`, then run `node cdnod-example.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { DenseMatrix, FisherZTest, cdnod } from "@kanaries/causal";

let seed = 42;
function uniform() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return (seed + 0.5) / 2 ** 32;
}

function normal() {
  return Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

const context = Array.from({ length: 1200 }, (_, index) => index % 3);
const data = new DenseMatrix(context.map((domain) => {
  const x = 1.8 * domain + normal();
  return [x, 0.8 * x + normal()];
}));

const result = cdnod({
  data,
  context,
  nodeLabels: ["X", "Y"],
  contextLabel: "Domain",
  createCiTest: (augmented) => new FisherZTest(augmented),
});

console.log(result.contextNodeIndex, result.observedNodeCount); // 2 2
console.log(result.graph.edges.map(({ node1, endpoint1, endpoint2, node2 }) =>
  [node1, endpoint1, endpoint2, node2].join(" ")
));
// X tail arrow Y, X arrow tail Domain
```

## Options and output

- `context` accepts one numeric value per row as an array or a one-column matrix. `contextLabel` defaults to `"C"` and must differ from every observed label.
- `createCiTest` receives the augmented matrix and must bind the test to it. A linear Fisher-Z test can miss nonlinear shifts. When appropriate for the data, use `createCiTest: (augmented) => new KciTest(augmented)`.
- `graph` includes the context node and normally has kind `cpdag`. `contextNodeIndex` is the appended column's zero-based index, while `observedNodeCount` counts the original columns. A context edge describes how the fitted graph relates to the supplied context. Estimating an intervention effect requires a separate analysis.

[CD-NOD options and result types](https://github.com/Kanaries/causal-js/blob/main/packages/discovery/src/contracts.ts)
