# DAG effect identification

`identifyEffect()` combines graphical identification rules behind one API. The default DAG backend asks whether it can express the intervention distribution `P(Y | do(X))` entirely through observed probabilities. Its result is a symbolic estimand that can guide a later estimation step. [Pearl, 1995](https://doi.org/10.1093/biomet/82.4.669)

## How the witness rules work

- **Zero effect.** If the DAG has no directed path from treatment to outcome, the outcome distribution is invariant to the intervention under the graph.
- **Backdoor.** The backend looks for a valid measured adjustment set and builds a formula that averages the conditional outcome distribution over that set's marginal distribution.
- **Frontdoor.** The backend takes the measured children of treatment that are ancestors of outcome and checks whether they collectively intercept every directed path from treatment to outcome. For each mediator, it checks that treatment-to-mediator has no open backdoor path and that conditioning on treatment blocks mediator-to-outcome backdoor paths. The formula combines how treatment shifts the mediator with the mediator's adjusted effect on the outcome.

The DAG witness backends take one measured treatment and one measured outcome. A DAG can include latent nodes, and the witness must use measured variables. Translating a formula into a numerical estimate also requires that the conditionals in the formula be estimable for the relevant support. [Identification backends](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/backend-selection.md)

## Runnable example

`U` is an unobserved common cause of `X` and `Y`. The effect of `X` on `Y` travels through the measured mediator `M`.

Save the example as `frontdoor.mjs` in `packages/causal`, then run `node frontdoor.mjs`. [Example setup](https://github.com/Kanaries/causal-js/wiki#run-the-examples)

```js
import { CausalGraph, identifyEffect } from "@kanaries/causal";

const graph = new CausalGraph(
  [{ id: "X" }, { id: "M" }, { id: "Y" }, { id: "U", nodeType: "latent" }],
  { kind: "dag" },
);
graph.addDirectedEdge("U", "X");
graph.addDirectedEdge("U", "Y");
graph.addDirectedEdge("X", "M");
graph.addDirectedEdge("M", "Y");

const result = identifyEffect({ graph: graph.toShape(), treatment: "X", outcome: "Y" });
console.log(result.identifiable, result.method); // true frontdoor
console.log(result.estimand);
```

## Reading the result

`method` names the successful rule. On success, `estimand` is a display string and `estimandSpec.expressionTree` holds the structured formula. The display string describes the invariant outcome in the zero-effect case. If the query remains unidentified, `estimand` and `estimandSpec` are `null`. `witness` and `diagnostics` explain which rule and graph assumptions support the result.

Use `backend: "dag-backdoor-only"` to restrict the DAG search to zero-effect and adjustment witnesses. When the DAG witness rules find no estimand, `identifiable: false` applies to that search. Complete ID is available on observed DAGs and ADMGs and is selected automatically for an ADMG. [Complete ID](https://github.com/Kanaries/causal-js/wiki/ID-Algorithm)
