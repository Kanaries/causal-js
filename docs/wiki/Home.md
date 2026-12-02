# causal.js Wiki

causal.js is a JavaScript and TypeScript toolkit for learning causal graphs from data and reasoning about intervention effects. The core library runs in Node.js and browsers. Each method guide includes its assumptions, the outputs returned by causal.js, a runnable example, and references. [Installation and quick start](https://github.com/Kanaries/causal-js#quick-start)

## Run the examples

The examples target the code on the repository's main branch. Build the package from the repository root using Node.js 20 or newer and the pnpm version specified in `package.json`.

```bash
git clone https://github.com/Kanaries/causal-js.git
cd causal-js
pnpm install --frozen-lockfile
pnpm build
cd packages/causal
```

Save the JavaScript block from any method page as an `.mjs` file in that directory, then run it with `node`. The package name in the example resolves to the build you just made. If your application already uses a release containing the documented APIs, you can run the same example there.

## Causal discovery

| Guide | API | Use |
| --- | --- | --- |
| [PC](https://github.com/Kanaries/causal-js/wiki/PC-Algorithm) | `pc()` | Learn a CPDAG from conditional independence under causal sufficiency. |
| [MVPC](https://github.com/Kanaries/causal-js/wiki/MVPC-Algorithm) | `mvpc()` | Discover a graph with missing numeric values and an optional missingness correction. |
| [FCI](https://github.com/Kanaries/causal-js/wiki/FCI-Algorithm) | `fci()` | Learn a PAG when latent confounding or selection bias is plausible. |
| [CD-NOD](https://github.com/Kanaries/causal-js/wiki/CD-NOD-Algorithm) | `cdnod()` | Use context variables in a constraint-based search across environments. |
| [PCMCI+](https://github.com/Kanaries/causal-js/wiki/PCMCIplus-Algorithm) | `pcmciPlus()` | Discover lagged and contemporaneous links in a regularly sampled time series. |
| [GES](https://github.com/Kanaries/causal-js/wiki/GES-Algorithm) | `ges()` | Greedily improve a decomposable score over Markov equivalence classes. |
| [FGES engine](https://github.com/Kanaries/causal-js/wiki/FGES-Algorithm) | `ges({ ..., engine: "fges" })` | Reuse GES candidates during sparse graph search. |
| [ExactSearch](https://github.com/Kanaries/causal-js/wiki/ExactSearch-Algorithm) | `exactSearch()` | Find a score-optimal DAG with dynamic programming or A*. |
| [GRaSP](https://github.com/Kanaries/causal-js/wiki/GRaSP-Algorithm) | `grasp()` | Search variable orders for a sparse independence map. |
| [GIN](https://github.com/Kanaries/causal-js/wiki/GIN-Algorithm) | `gin()` | Recover measurement clusters and latent structure in a linear non-Gaussian model. |
| [CAM-UV](https://github.com/Kanaries/causal-js/wiki/CAM-UV-Algorithm) | `camuv()` | Learn directed structure and unresolved pairs in a nonlinear additive model with unobserved variables. |
| [GIES](https://github.com/Kanaries/causal-js/wiki/GIES-Algorithm) | `gies()` | Interventional essential graph for known perfect intervention targets. |
| [Neural discovery in Node.js](https://github.com/Kanaries/causal-js/wiki/Neural-Discovery) | `discoverNeuralGraph()` | Fit nonlinear graphs using the optional local PyTorch backend. |
| [Linear NOTEARS](https://github.com/Kanaries/causal-js/wiki/NOTEARS-Algorithm) | `notears()` | Sparse weighted DAG for continuous linear data. |
| [DirectLiNGAM](https://github.com/Kanaries/causal-js/wiki/DirectLiNGAM-Algorithm) | `directLingam()` | Estimate an ordered, sparse weighted DAG for a linear non-Gaussian model. |
| [RCD](https://github.com/Kanaries/causal-js/wiki/RCD-Algorithm) | `rcd()` | Find linear non-Gaussian causal structure and flag possible latent confounding. |
| [Pairwise ANM](https://github.com/Kanaries/causal-js/wiki/ANM-Algorithm) | `anm()` | Compare the two possible directions using additive-noise regressions. |

## Graph algorithms and causal inference

| Guide | API | Use |
| --- | --- | --- |
| [DAG to CPDAG](https://github.com/Kanaries/causal-js/wiki/DAG-to-CPDAG) | `dagToCpdag()` | Represent a DAG's Markov equivalence class. |
| [Consistent DAG extension](https://github.com/Kanaries/causal-js/wiki/DAG-Extension) | `resolveDagForTasks()` | Choose one consistent DAG for downstream analysis. |
| [Adjustment sets](https://github.com/Kanaries/causal-js/wiki/Adjustment-Sets) | `findAdjustmentSets()`, `isAdjustmentSet()` | Find or check measured covariates for a total effect in a DAG. |
| [DAG effect identification](https://github.com/Kanaries/causal-js/wiki/Identify-Effect) | `identifyEffect()` | Derive a symbolic effect using zero-effect, backdoor, or frontdoor witnesses. |
| [Complete ID](https://github.com/Kanaries/causal-js/wiki/ID-Algorithm) | `identifyById()` | Identify joint intervention distributions on observed DAGs and ADMGs. |
| [DAG falsification](https://github.com/Kanaries/causal-js/wiki/Graph-Falsification) | `falsifyGraph()` | Test local conditional independences implied by a proposed DAG. |
| [Bootstrap stability](https://github.com/Kanaries/causal-js/wiki/Bootstrap-Stability) | `stabilityAnalysis()` | Summarize how discovery edges and endpoints recur across row resamples. |

## Independence tests and scores

| Guide | API | Use |
| --- | --- | --- |
| [Fisher-Z test](https://github.com/Kanaries/causal-js/wiki/Fisher-Z-Test) | `FisherZTest` | Test Gaussian conditional independence using partial correlation. |
| [Missing-value Fisher-Z](https://github.com/Kanaries/causal-js/wiki/Missing-Value-Fisher-Z-Test) | `MvFisherZTest` | Apply Fisher-Z after test-wise deletion of missing rows. |
| [Pearson chi-square test](https://github.com/Kanaries/causal-js/wiki/Pearson-Chi-Square-Test) | `ChiSquareTest` | Compare observed and expected categorical counts within strata. |
| [G-square test](https://github.com/Kanaries/causal-js/wiki/G-Square-Test) | `GSquareTest` | Test categorical independence using a likelihood ratio. |
| [Mixed data test](https://github.com/Kanaries/causal-js/wiki/Mixed-Data-Test) | `DegenerateGaussianLrt` | Test mixed nominal and continuous measurements using an explicit column schema. |
| [Kernel conditional independence](https://github.com/Kanaries/causal-js/wiki/Kernel-Conditional-Independence-Test) | `KciTest` | Test for nonlinear independence with a kernel method. |
| [HSIC independence test](https://github.com/Kanaries/causal-js/wiki/HSIC-Test) | `hsicGammaPValue()` | Test unconditional dependence between paired samples with Gaussian kernels. |
| [D-separation](https://github.com/Kanaries/causal-js/wiki/D-Separation) | `DSeparationTest` | Query the independence implied by a known DAG. |
| [Gaussian BIC](https://github.com/Kanaries/causal-js/wiki/Gaussian-BIC-Score) | `GaussianBicScore` | Score continuous parent sets via Gaussian fit and a complexity penalty. |
| [BDeu](https://github.com/Kanaries/causal-js/wiki/BDeu-Score) | `BDeuScore` | Score discrete parent sets using a uniform Dirichlet prior. |

## Workflow and reference

- Run discovery, graph resolution, identification, and validation together. [End-to-end workflow](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/end-to-end-workflow.md)
- Use the optional Node.js adapter when you have an explicit estimation design and need numerical estimates from the external StatsPAI backend. [Python estimation](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/python-estimation.md)
- Inspect graph serialization and task fields. [Graph IR format](https://github.com/Kanaries/causal-js/blob/main/docs/graph-ir-format.md) · [Task result contract](https://github.com/Kanaries/causal-js/blob/main/docs/tasks/result-contract.md)
- See how discovery behavior is checked against reference implementations. [External regression and parity testing](https://github.com/Kanaries/causal-js/blob/main/docs/testing/external-regression.md)
- The Markdown for this Wiki is maintained with the project source. [Wiki Markdown](https://github.com/Kanaries/causal-js/tree/main/docs/wiki)
