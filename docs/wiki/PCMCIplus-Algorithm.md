# PCMCI+ for time series

`pcmciPlus` discovers lagged and contemporaneous links in one complete, equally spaced, stationary multivariate time series. Each row is one observation, in chronological order. A lag counts sampling intervals. A lag of two at a daily cadence means two days.

```ts
import { DenseMatrix, pcmciPlus } from "@kanaries/causal";

function discoverDailyLinks(dailyRows: number[][]) {
  return pcmciPlus({
    data: new DenseMatrix(dailyRows),
    nodeLabels: ["Temperature", "Power"],
    maxLag: 2,
    alpha: 0.01
  }).edges;
}
```

Each edge contains zero-based `source` and `target` column indices. For instance, an edge with `source: 0, target: 1, lag: 2` runs from temperature two days earlier to power today. At lag zero, a tail and an arrow identify the direction. Two circles leave the direction open. Two conflict markers mean orientation rules proposed opposite directions. For an undirected or conflicting edge the smaller column index is listed first. A variable may have multiple links to another variable at different lags, including links to its own past.

## Statistical model

This implementation uses the analytic Student-t test of partial correlation (ParCorr), with linear conditional relationships, independent Gaussian innovations, and a nondegenerate covariance model. For a causal interpretation, assume causal sufficiency, Markov and faithfulness conditions, acyclicity within a time point, and a lag window that includes the relevant direct causes. Choose `maxLag` using the sampling interval and plausible delays. The caller supplies one ordered series with valid equal spacing. Irregular timestamps, missing observations, separate recording segments and hidden common causes require a different data treatment or method.

1. PC1 screens lagged parent candidates, ranking survivors by their minimum absolute partial correlation. At each depth it tests one strongest conditioning subset per candidate.
2. The stable skeleton search tests contemporaneous neighborhoods plus the PC1 parents of each endpoint. The source's parents are shifted to source time. Trimming the first `2 * maxLag` observations gives every CI test the same reference rows.
3. A majority vote over separating contemporaneous neighbor subsets identifies colliders. A tie or lack of separating subsets leaves a triple ambiguous. The R1–R3 rules then propagate orientations, including information from arrows out of the past.

The configuration corresponds to Tigramite's `run_pcmciplus` with fixed scalar `pc_alpha` (default here 0.01), `tau_min=0`, `max_combinations=1` in PC1, `reset_lagged_links=False`, the majority rule, conflict resolution and analytic ParCorr. MCI and majority voting enumerate subsets of contemporary neighbors and can become expensive in dense graphs. Rank-deficient regressions and insufficient degrees of freedom raise an error.

## Reading the result

`laggedParents[target]` holds the stage-one candidates. `edges` holds the links surviving all stages. Each edge includes the maximum MCI skeleton p-value over its tested conditioning sets, plus the signed partial correlation from that test. `alpha` applies to each individual test. The magnitude of a partial correlation measures conditional association, and the p-value has no multiple-testing adjustment. `ambiguousTriples` records triples left unresolved by the majority rule, with the lag of the left endpoint relative to the two current-time variables.

Use the direct export in the root, Node or Web entry point. Graph-based adjustment and the independent-row bootstrap in the static workflow assume a different graph or sampling model.

The regression fixture runs the same seeded five-variable process through Tigramite 5.2.10.1. It checks PC1 parents, endpoint marks, and MCI statistics on the same aligned sample. The reference runner is in `tests/python/fixtures/pcmci_reference.py`.

[Runge, UAI 2020](https://proceedings.mlr.press/v124/runge20a.html) · [Tigramite PCMCI+ documentation](https://jakobrunge.github.io/tigramite/#tigramite.pcmci.PCMCI.run_pcmciplus)
