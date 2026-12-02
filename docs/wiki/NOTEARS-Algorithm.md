# Linear NOTEARS

`notears()` fits a sparse weighted DAG from a table of continuous observations using linear least squares. A positive entry `weightedAdjacencyMatrix[i][j]` means that a one-unit increase in column `i` raises the fitted value of column `j` by that amount, holding its other parents fixed. A negative entry represents a decrease. The same signed coefficient appears in the edge's `metadata.weight`. [Zheng et al., NeurIPS 2018](https://proceedings.neurips.cc/paper/2018/hash/e347c51419ffb23ca3fd5050202f9c3d-Abstract.html)

## Example

The shuffled columns are a response, two upstream variables and a mediator. This seeded example also supplies the inputs for the reference comparison below.

```js
import { DenseMatrix, notears } from "@kanaries/causal";

let state = 41729;
function noise() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return ((state + 0.5) / 2 ** 32 - 0.5) * Math.sqrt(12);
}
const rows = Array.from({ length: 800 }, () => {
  const driver = noise();
  const other = noise();
  const mid = 1.2 * driver - 0.9 * other + noise();
  const leaf = 0.9 * mid + noise();
  return [leaf, other, driver, mid];
});
const data = new DenseMatrix(rows);
const result = notears({ data, nodeLabels: ["leaf", "other", "driver", "mid"] });
console.log(result.graph.edges, result.weightedAdjacencyMatrix);
console.log(result.diagnostics.acyclicity);
```

## Objective and settings

For column-centered data $X$ with $n$ rows, the objective is $\|X-XW\|_F^2/(2n)+\lambda_1\|W\|_1$. The diagonal of $W$ is fixed at zero. The equality constraint $h(W)=\mathrm{tr}(\exp(W\circ W))-d=0$ characterizes acyclicity for $d$ variables. Here $\circ$ denotes elementwise multiplication and $\exp$ is a matrix exponential. The search uses an augmented Lagrangian with the analytic constraint gradient $2W\circ\exp(W\circ W)^\top$. A limited-memory quasi-Newton optimizer handles positive, negative and zero coefficients using L1 subgradients, orthant projection and backtracking.

The implementation evaluates the matrix exponential by scaling and squaring. Accumulating $\exp(W\circ W)-I$ preserves small positive cycle contributions. A common scalar normalization of both the squared loss and L1 penalty improves conditioning. The line search measures changes relative to the empty graph, so a large constant response variance does not mask a smaller improvement. Each coefficient uses a source-variance preconditioner and a locally scaled gradient check. Each coefficient retains its original units. Rescaling individual columns can change the fitted structure and the effect of the regularization.

| Option | Default | Meaning |
| --- | ---: | --- |
| `lambda1` | 0.1 | Nonnegative coefficient penalty. A larger value favors fewer or smaller weights. |
| `weightThreshold` | 0.3 | Remove weights with absolute value strictly below this cutoff. |
| `maxIterations` | 100 | Maximum number of outer optimization iterations. |
| `hTolerance` | 1e-8 | Positive tolerance for the continuous acyclicity residual. |
| `nodeLabels` | X1, X2, … | Distinct nonempty names in column order. |

The numerical fit requires at least two complete finite rows and one column. Interpreting a fitted graph causally requires an appropriate acyclic linear structural model and assumptions about unobserved common causes and noise. In observational data, several directions may explain the associations. The nonconvex optimization can settle at a local solution. Dense matrix storage costs grow quadratically in the number of columns, with repeated dense matrix multiplications inside each line search.

## Convergence and graph validation

The result reports the pre-threshold squared loss (including the $1/(2n)$ factor), `l1Penalty`, `acyclicity`, the number of outer `iterations`, and total `innerIterations` including penalty retries. A small positive `acyclicity` can permit a residual cycle formed by very small weights. After applying `weightThreshold`, a topological sort validates every nonzero coefficient, including both directions of any proposed two-cycle. Successful results contain the thresholded matrix and the corresponding validated DAG. If a cycle survives, raise the cutoff or tighten the tolerance. An exhausted optimization or a nonrepresentable covariance raises a descriptive error. Extreme differences in measurement units can also exhaust the numerical line search.

## Reference comparison

On the example above, the author's SciPy implementation and the TypeScript implementation both selected three directed edges. Each fit used centered least squares, `lambda1=0.1`, `hTolerance=1e-8`, and a cutoff of 0.3. [Original reference code](https://github.com/xunzheng/notears/blob/4a9ab19fe502e392503da331773c5223d82d3666/notears/linear.py) · [Reproducible test fixture](../../packages/discovery/src/notears.test.ts)

| Edge | TypeScript | Author's Python |
| --- | ---: | ---: |
| other → mid | −0.7653 | −0.7628 |
| driver → mid | 1.0590 | 1.0569 |
| mid → leaf | 0.8442 | 0.8440 |

On an Apple M4, median elapsed fit time was 5.6 ms in Node v24.14.0 and 25.6 ms in Python 3.14.3 with NumPy 2.5.5 and SciPy 1.18.1. Each timing used the preconstructed 800 × 4 table, one warm-up and seven measured runs in one process, with `OPENBLAS_NUM_THREADS=1` for Python. To reproduce the numerical comparison, pass the example's `rows` to `notears_linear(np.asarray(rows), 0.1, "l2")` in the linked reference.

An independent comparison with the author's SciPy solver on 23 synthetic tables (2–14 variables) found identical edges and directions in 22 cases. Among those 22 fits, the largest absolute coefficient difference was 0.00883. On the 14-variable table the solvers reached different DAGs. The squared loss plus L1 penalty, evaluated after thresholding on the same rows, was 11.793 in TypeScript and 13.919 in Python. Both optimizers can reach different local solutions.
