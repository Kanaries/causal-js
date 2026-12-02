# Mixed continuous and categorical tables

Use `DegenerateGaussianLrt` with PC or FCI when independent observations include both nominal and continuous variables. Declare each column's measurement type. `encodeMixedData` accepts strings, booleans and finite numeric category labels. It preserves each category's identity, including the distinction between the number 1 and the string "1". A numeric matrix with existing category codes can be used directly.

```ts
import { DegenerateGaussianLrt, encodeMixedData, fci, pc } from "@kanaries/causal";

const columnTypes = ["continuous", "categorical", "categorical"] as const;
const data = encodeMixedData(orderRows, columnTypes); // amount, channel, renewed
const ciTest = new DegenerateGaussianLrt(data, { columnTypes });
const options = { data, ciTest, nodeLabels: ["Amount", "Channel", "Renewed"] };
const observed = pc(options);
const latentAllowed = fci(options);
```

The test represents a nominal variable with K observed levels by K−1 indicator columns, and fits an embedded Gaussian likelihood. For X and Y conditional on Z, the statistic is the sample size times the log ratio of residual covariance determinants for Y given Z and Y given (Z,X). The asymptotic chi-square degrees of freedom are the product of the two target block widths. Renaming categories or selecting a different reference level preserves the statistic up to floating point precision. Power depends on the adequacy of the Gaussian approximation and the sample size. [Andrews, Ramsey and Cooper (2019)](https://proceedings.mlr.press/v104/andrews19a.html)

Use complete data with variation in every column. The implementation rejects nonfinite data, singular tested covariance blocks, and tests whose expanded dimension is at least the sample size. The configurable `minCategoryCount` defaults to 5 observed rows per level. Passing this check alone does not establish good asymptotic calibration. High-cardinality categorical variables increase the dimension and memory needed for each factorization. Bootstrap resampling rebuilds the test with the original settings on the sampled rows. Rare or constant categories in a resample may make a run fail. The PC worker accepts `ciTest: { kind: "dg-lrt", options: { columnTypes } }` alongside numeric rows.
