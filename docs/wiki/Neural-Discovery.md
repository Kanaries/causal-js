# Neural causal discovery in Node.js

`discoverNeuralGraph()` trains a nonlinear structure-learning model in a local Python subprocess and returns a causal graph in the same format as the portable algorithms. Use the Node entry point when you have continuous observations and want to compare a neural model with a simpler baseline. CGNN also needs an undirected skeleton. Interpret directions under the assumptions of the selected model, including the absence of unmeasured common causes.

## Install and run

Install `@kanaries/causal` and create a CPython 3.11 environment. The package includes the Python requirements. On Linux with a CPU, install the CPU wheel first. On macOS, pip installs the platform wheel directly. For CUDA, install the PyTorch 2.5.1 wheel that matches your driver, then install the remaining requirements. [PyTorch installation matrix](https://pytorch.org/get-started/previous-versions/)

```sh
python3.11 -m venv .venv
# Linux CPU
.venv/bin/python -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
.venv/bin/python -m pip install -r node_modules/@kanaries/causal/python/neural-requirements.txt
```

```js
import { discoverNeuralGraph } from "@kanaries/causal/node";

const rows = Array.from({ length: 192 }, (_, i) => {
  const x = Math.sin(i * 0.37);
  return [x, x * x + 0.2 * Math.cos(i * 1.13)];
});
const fit = await discoverNeuralGraph({
  algorithm: "notears-mlp",
  data: rows,
  nodeLabels: ["x", "y"],
  pythonExecutable: ".venv/bin/python",
  device: "cpu",
  iterations: 20,
  seed: 42
});
console.log(fit.graph.edges, fit.backendVersion);
```

`data` accepts a finite numeric row matrix or a `NumericMatrix`. Keep data on the Node host running the interpreter. Select `device: "cuda"` for NVIDIA GPU training with any of the five methods. For CGNN or SAM on Apple silicon, select `device: "mps"` with an MPS-enabled PyTorch installation. The API reports `neural_mps_unavailable` or `neural_cuda_unavailable` if the selected accelerator is unavailable. gCastle 1.0.4 implements its GPU path with CUDA, so its three methods report `neural_device_unsupported` for MPS. The default device is CPU and the default seed is zero. Pass an `AbortSignal` in `signal` to cancel training, or set `timeoutMs` to change the one-hour timeout. A fresh Python process imports just the selected backend on each call. The root and web entry points retain their portable algorithms.

## Training settings

| Algorithm | Inputs and budget | Returned edge scores |
| --- | --- | --- |
| `notears-mlp` | gCastle nonlinear NOTEARS with an MLP. `iterations` limits outer iterations. Keep strengths strictly above `threshold` (default 0.3). | First-layer connection norms |
| `gran-dag` | gCastle GraN-DAG. `iterations` sets the training iterations. The upstream Jacobian-based procedure prunes to a DAG. | Binary adjacency only |
| `dag-gnn` | gCastle DAG-GNN. `iterations` sets epochs per inner fit and `outerIterations` caps outer rounds. Nonzero magnitudes at or above `threshold` (default 0.3) are retained. | Binary adjacency only |
| `cgnn` | CDT CGNN orients an undirected skeleton supplied as a symmetric binary matrix with zero diagonal. `runs` controls repetitions and `iterations` sets epochs separately for both training and evaluation. | Orientation scores for selected edges |
| `sam` | CDT SAM learns from the table. `runs` controls repetitions and `iterations` sets epochs separately for both training and evaluation. Keep scores strictly above `threshold` (default 0.5). | Averaged edge scores before thresholding |

Omitting a training budget uses the backend defaults. Short runs are suitable for exercising the API, and can produce empty graphs or unstable orientations. For CGNN, results depend on the supplied skeleton. CDT can remove a skeleton edge when breaking a cycle in its initial orientation. In production, compare multiple seeds and budgets and check the assumptions against your data. [gCastle algorithm documentation](https://gcastle.readthedocs.io/en/latest/) · [CDT graph discovery documentation](https://fentechsolutions.github.io/CausalDiscoveryToolbox/html/causality.html)

## Results and errors

`adjacencyMatrix[source][target]` is one for a retained arrow. `edgeScores`, when available, uses the same indexing. These method-specific numbers do not estimate a causal effect. The result identifies the backend, its installed version, device and seed. A directed cycle raises `neural_cyclic_result`; callers can review the training budget or a supported threshold. Dependency, device, training, timeout and cancellation failures have distinct error codes.

To repeat the comparison on the repository's seeded nonlinear example after building the package, run `node examples/benchmark-neural-discovery.mjs .venv/bin/python`. The example reports timing and graph recovery for each method on the same rows.

### One CPU comparison

On a seeded 192-row, four-variable nonlinear model with three true arrows, the following single CPU runs used the budgets in the benchmark script. CGNN received the true undirected skeleton. Each reversed or unresolved edge costs one edit in the structural Hamming distance, as does each missing or extra edge. Elapsed time on an Apple M4 includes a fresh interpreter and model fit for each neural method, after the host had loaded the native libraries once. The JavaScript baselines run in-process.

| Method | Correctly oriented (of 3) | Structural Hamming distance | Elapsed |
| --- | ---: | ---: | ---: |
| cam-uv | 3 | 0 | 464 ms |
| linear-notears | 0 | 4 | 7 ms |
| notears-mlp | 0 | 4 | 2339 ms |
| gran-dag | 0 | 4 | 1890 ms |
| dag-gnn | 0 | 4 | 1904 ms |
| cgnn | 2 | 1 | 6125 ms |
| sam | 1 | 2 | 4553 ms |

CAM-UV recovered all three directions on this dataset. Users can repeat the example with representative data, seeds and budgets before taking on the cost of neural training.

To exercise the built Node entry on an Apple GPU, set `CAUSAL_JS_MPS_PYTHON` to the absolute path of the prepared Python interpreter and run `PYTORCH_ENABLE_MPS_FALLBACK=0 pnpm test:integration` from the repository. The hardware test trains both CGNN and SAM.
