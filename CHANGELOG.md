# Changelog

## 0.4.1

- Added Apple GPU training with `device: "mps"` for CGNN and SAM in the Node API. All five neural estimators accept `device: "cuda"`. CPU remains the default.

## 0.4.0

- Added DG-LRT for mixed tables, DirectLiNGAM, PCMCI+, and the incremental FGES engine.
- Added GIES for known perfect interventions and linear NOTEARS on CPU in Node and browsers.
- Added optional local PyTorch discovery through the Node entry point for NOTEARS-MLP, GraN-DAG, DAG-GNN, CGNN, and SAM. CGNN accepts a supplied undirected skeleton.

## 0.3.0

### Added

- Experimental Node-only StatsPAI 1.39.5 Python adapter for curated linear
  DML-PLR, balanced-panel CS-DiD, HC1 2SLS and fixed-bandwidth sharp RD.
  Includes versioned JSON transport, cancellation and process limits, explicit
  estimands, method metadata, design/data provenance and configuration evidence.
- Independent NumPy/SciPy point-estimate and inference acceptance for the four
  estimation paths, with a separate pinned Python CI job. Portable imports and
  ordinary JavaScript tests do not require Python.
- Agent method metadata, shared task diagnostics, effective configuration
  provenance, and output-specific validation evidence.
- ADMG bows with separate directed/bidirected queries, removal, metadata,
  district queries, and lossless GraphShape serialization.
- Complete `id` identification backend, plus `identifyById` for disjoint
  treatment/outcome sets, recursive traces and ID failure subproblems.
- Quotient expression AST nodes and scope-aware expression helpers.
- Independent SCM population validation and exhaustive small-graph hedge checks.

### Changed

- `identifyEffect` selects `id` for ADMGs under `auto`; DAG defaults remain
  `dag-first-mvp`. Backend descriptors now expose `defaultForGraphKinds`.
- Single-edge queries on bows require an edge type. Duplicate serialized pairs
  are rejected except an ADMG's directed-plus-bidirected pair; legacy exports
  reject bows. ADMG directed-cycle insertions roll back instead of remaining in
  the graph until validation.
- Identification requires explicit resolution of CPDAG/PAG inputs.
- Task results and algorithm/backend descriptors include required Agent fields;
  typed mocks and exhaustive switches over backends/methods/AST nodes need updating.
- Falsification with no conclusive CI tests returns `null`; invalid p-values
  remain inconclusive. Invalid search limits are rejected; positive infinity
  retains its unbounded semantics. CALM is reported unavailable.

### Upgrading from 0.2.1

- Update typed task-result fixtures to include the method's `agent` metadata.
  Handle the `id` backend and quotient nodes in exhaustive expression visitors.
- Select defaults by graph kind with `defaultForGraphKinds`. For an ADMG bow,
  specify the edge type and use GraphShape serialization to retain both edges.
- Handle an inconclusive falsification verdict explicitly before branching on
  the boolean. Review diagnostics for invalid conditional-independence results.
- Gaussian BIC now respects changes of measurement units, and BDeu priors
  support small graphs. Recompute stored discovery outputs that relied on
  previous scores.
- Existing JavaScript workflows can upgrade independently of Python. For
  numerical estimation, follow the [StatsPAI setup](docs/tasks/python-estimation.md).

## 0.2.1

### Added

- **Pairwise ANM scoring** (`anm`) in the portable discovery package and public
  facade. It reports forward/backward KCI evidence and fit diagnostics, uses an
  injectable regression contract, and defaults to deterministic browser-safe
  RBF kernel regression. The default is explicitly an approximation of
  causal-learn's sklearn Gaussian-process fit, not exact GP parity.

## 0.2.0

### Fixed

- **Adjustment-set validity was unsound** for colliders that are descendants
  of the treatment (e.g. `X→Y, X→W, U→W, U→Y` judged `{W}` valid). Validity
  now uses the constructive backdoor criterion (proper backdoor graph +
  generalized forbidden set).
- **KCI unconditional test** used the conditional test's empirical bandwidth
  rule and estimated median widths from z-scored instead of raw data; both now
  match causal-learn's `KCI_UInd` bit-for-bit (affects GIN's default path).
- **KCI spectral null** (`approx: false`) was unusable: the Jacobi
  eigenvalue routine capped single rotations instead of sweeps.
- **RCD with `mlhsicr: true`** could return coefficients worse than the OLS
  baseline (shared improvement flag in the coordinate search skipped
  restores); scott/silverman bandwidths now follow the statsmodels formulas.
- **CAM-UV** bandwidths: median-distance width now uses the full sample
  (matching `CAMUV.get_width`); scott/silverman are computed per column.
- **FCI possible-d-sep stage** now enumerates conditioning sets
  smallest-first (recording minimal sepsets, matching causal-learn) and no
  longer leaks `maxPathLength` into the pds computation.
- **`identifyEffect`** accepts `kind: "generic"` graphs that are structurally
  DAGs; the zero-effect estimand now reads `P(Y | do(X)) = P(Y)` instead of
  the incorrect constant `0`.
- Gaussian BIC no longer throws on collinear/constant columns (variance is
  clamped), `GraphIR.removeNode` no longer cross-deletes edge metadata for
  node ids with overlapping names, and `Math.max(...spread)` stack-overflow
  hazards were removed from PC and the kernel layer.

### Added

- **`mvpc`**: missing-value PC with test-wise-deletion skeleton search,
  missingness-parent detection, and the permutation-based MC-Fisher-Z
  correction (`MvFisherZTest` is exported from core).
- **Conditional KCI** (`KciConditionalTest`) and the `KciTest` CI-test
  wrapper usable with `pc`, `cdnod`, workers, and `stabilityAnalysis`.
- **Exact search rewrite**: Silander-Myllymaki dynamic programming and a real
  A* (path extension + k-cycle conflict heuristic); `searchMethod: "astar"`
  previously did nothing. Per-method node-count guards and an acyclicity
  check for `includeGraph`.
- `falsifyGraph` supports `multipleTestingCorrection: "benjamini-hochberg"`.
- `resolveDagForTasks()` bridges CPDAG discovery outputs into the DAG-only
  task layer with explicit caveats.
- FCI annotates directed PAG edges with visibility metadata
  (`pathType: "dd" | "pd"`, `visibility: "nl" | "pl"`).
- CAM-UV gains an opt-in `smoother: "pspline"` (B-spline basis with a
  second-order difference penalty, pygam-approximating).
- `symmetricEigen` (cyclic Jacobi with eigenvectors) in core.

### Changed (breaking)

- Removed unintended exports: `@kanaries/causal` no longer re-exports the
  task layer's internal plumbing (`powerset`, `edgeKey`, `cloneMatrixRows`,
  `rebuildDiscoveryOptions`, `sampleRowIndices`, and similar helpers from
  `common.ts`). The supported helpers remain: `asCausalGraph`,
  `assertDagLike`, `dSeparates`, `getMeasuredNodeIds`, `summarizeGraph`.
- `cdnod` now rejects observed node labels that collide with the context
  label instead of failing with a cryptic duplicate-node error.
- `TestedImplication` gained an `adjustedPValue` field (null unless BH
  correction is enabled).
