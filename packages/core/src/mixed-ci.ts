import { chiSquareSurvival } from "./chi-square-tail";
import { DenseMatrix, type ConditionalIndependenceTest, type NumericMatrix } from "./stats";

export type MixedColumnType = "continuous" | "categorical";
type TableValue = number | string | boolean;

export interface DegenerateGaussianLrtOptions {
  readonly columnTypes: readonly MixedColumnType[];
  /** Minimum observations in every observed level for the asymptotic test. Default 5. */
  readonly minCategoryCount?: number;
}

function checkTypes(types: readonly MixedColumnType[], columns: number): void {
  if (!Array.isArray(types) || types.length !== columns || columns === 0 ||
      Array.from(types).some(type => type !== "categorical" && type !== "continuous")) {
    throw new Error("Specify one continuous or categorical column type for each column.");
  }
}

/** Encode nominal values in encounter order. Continuous measurements must already be numbers. */
export function encodeMixedData(rows: readonly (readonly TableValue[])[], columnTypes: readonly MixedColumnType[]): DenseMatrix {
  checkTypes(columnTypes, rows[0]?.length ?? 0);
  const levels = columnTypes.map(() => new Map<TableValue, number>());
  return new DenseMatrix(rows.map((row, i) => {
    if (row.length !== columnTypes.length) throw new Error(`Mixed table row ${i} has the wrong width.`);
    return Array.from(row, (value, j) => {
      if (typeof value === "number" ? !Number.isFinite(value) : typeof value !== "string" && typeof value !== "boolean") {
        throw new Error(`Invalid mixed table value at row ${i}, column ${j}.`);
      }
      if (columnTypes[j] === "continuous") {
        if (typeof value !== "number") throw new Error(`Expected a continuous number at row ${i}, column ${j}.`);
        return value;
      }
      const codes = levels[j]!;
      if (!codes.has(value)) codes.set(value, codes.size);
      return codes.get(value)!;
    });
  }));
}

type Block =
  | { kind: "continuous"; width: 1; values: number[] }
  | { kind: "categorical"; width: number; values: number[]; counts: number[] };

function prepareColumn(values: readonly number[], type: MixedColumnType, column: number, minCount: number): Block {
  if (values.some(value => !Number.isFinite(value))) throw new Error(`DG-LRT requires finite data in column ${column}.`);
  if (type === "categorical") {
    const codes = new Map<number, number>();
    const counts: number[] = [];
    const encoded = values.map(value => {
      if (!codes.has(value)) {
        codes.set(value, codes.size);
        counts.push(0);
      }
      const code = codes.get(value)!;
      counts[code]!++;
      return code;
    });
    if (counts.length < 2) throw new Error(`Constant categorical column ${column}.`);
    if (counts.some(count => count < minCount)) {
      throw new Error(`DG-LRT column ${column} has a rare category with fewer than ${minCount} observations.`);
    }
    // Omit the last indicator: all K indicators and an intercept are linearly dependent.
    return { kind: "categorical", width: counts.length - 1, values: encoded, counts };
  }
  // Scale before centering so that both very large and very small units are usable.
  const magnitude = values.reduce((max, x) => Math.max(max, Math.abs(x)), 0) || 1;
  const origin = values[0]! / magnitude;
  const centered = values.map(x => x / magnitude - origin);
  const mean = centered.reduce((sum, x) => sum + x, 0) / values.length;
  for (let i = 0; i < centered.length; i++) centered[i]! -= mean;
  const length = Math.sqrt(centered.reduce((sum, x) => sum + x * x, 0));
  if (!length) throw new Error(`Constant continuous column ${column}.`);
  return { kind: "continuous", width: 1, values: centered.map(x => x / length) };
}

/** Correlations of two indicator/continuous blocks, without constructing an n × levels array. */
function correlations(left: Block, right: Block): number[][] {
  const n = left.values.length;
  const matrix = Array.from({ length: left.width }, () => Array<number>(right.width).fill(0));
  for (let row = 0; row < n; row++) {
    const a = left.values[row]!, b = right.values[row]!;
    const i = left.kind === "categorical" ? a : 0;
    const j = right.kind === "categorical" ? b : 0;
    if (i < left.width && j < right.width) {
      matrix[i]![j]! += (left.kind === "categorical" ? 1 : a) * (right.kind === "categorical" ? 1 : b);
    }
  }
  for (let i = 0; i < left.width; i++) {
    for (let j = 0; j < right.width; j++) {
      let cross = matrix[i]![j]!;
      if (left.kind === "categorical" && right.kind === "categorical") cross -= left.counts[i]! * right.counts[j]! / n;
      if (left.kind === "categorical") cross /= Math.sqrt(left.counts[i]! * (1 - left.counts[i]! / n));
      if (right.kind === "categorical") cross /= Math.sqrt(right.counts[j]! * (1 - right.counts[j]! / n));
      matrix[i]![j] = cross;
    }
  }
  return matrix;
}

/** Cholesky of a correlation matrix. Trailing pivots factor the residual covariance of the response. */
function logResidualDeterminant(matrix: number[][], responseWidth: number): number {
  let logDet = 0;
  for (let i = 0; i < matrix.length; i++) {
    for (let j = 0; j <= i; j++) {
      let pivot = matrix[i]![j]!;
      for (let k = 0; k < j; k++) pivot -= matrix[i]![k]! * matrix[j]![k]!;
      if (i === j) {
        if (!(pivot > 32 * Number.EPSILON * matrix.length)) {
          throw new Error("DG-LRT encountered a singular or ill-conditioned design.");
        }
        if (i >= matrix.length - responseWidth) logDet += Math.log(pivot);
        matrix[i]![j] = Math.sqrt(pivot);
      } else {
        matrix[i]![j] = pivot / matrix[j]![j]!;
      }
    }
  }
  return logDet;
}

export class DegenerateGaussianLrt implements ConditionalIndependenceTest {
  readonly name = "dg-lrt";
  readonly options: Readonly<Required<DegenerateGaussianLrtOptions>>;
  private readonly blocks: Block[];
  private readonly sampleSize: number;
  private readonly blockCache = new Map<string, number[][]>();

  constructor(data: NumericMatrix, options: DegenerateGaussianLrtOptions) {
    checkTypes(options?.columnTypes, data.columns);
    const minCategoryCount = options.minCategoryCount ?? 5;
    if (!Number.isSafeInteger(minCategoryCount) || minCategoryCount < 1) throw new Error("minCategoryCount must be a positive integer.");
    this.options = Object.freeze({ columnTypes: Object.freeze([...options.columnTypes]), minCategoryCount });
    this.sampleSize = data.rows;
    this.blocks = this.options.columnTypes.map((type, i) => prepareColumn(data.column(i), type, i, minCategoryCount));
  }

  private matrix(columns: number[]): number[][] {
    const features = columns.flatMap(column =>
      Array.from({ length: this.blocks[column]!.width }, (_, index) => ({ column, index })));
    return features.map(a => features.map(b => {
      const [left, right] = a.column <= b.column ? [a, b] : [b, a];
      const key = `${left.column},${right.column}`;
      let block = this.blockCache.get(key);
      if (!block) {
        block = correlations(this.blocks[left.column]!, this.blocks[right.column]!);
        this.blockCache.set(key, block);
      }
      return block[left.index]![right.index]!;
    }));
  }

  test(x: number, y: number, conditioningSet: readonly number[] = []): number {
    const z = Array.from(new Set(conditioningSet)).sort((a, b) => a - b);
    if ([x, y, ...z].some(i => !Number.isSafeInteger(i) || i < 0 || i >= this.blocks.length) ||
        x === y || z.includes(x) || z.includes(y)) {
      throw new Error("DG-LRT requires distinct targets and valid conditioning column indices excluding both targets.");
    }
    if (y < x) [x, y] = [y, x];
    const all = [...z, x, y];
    const dimension = all.reduce((sum, i) => sum + this.blocks[i]!.width, 0);
    if (this.sampleSize <= dimension) throw new Error("DG-LRT has insufficient samples for the expanded model dimension.");
    const responseWidth = this.blocks[y]!.width;
    const reduced = logResidualDeterminant(this.matrix([...z, y]), responseWidth);
    const full = logResidualDeterminant(this.matrix(all), responseWidth);
    const statistic = this.sampleSize * Math.max(0, reduced - full);
    const pValue = chiSquareSurvival(statistic, this.blocks[x]!.width * responseWidth);
    if (!Number.isFinite(pValue) || pValue < 0 || pValue > 1) throw new Error("DG-LRT computed an invalid likelihood-ratio p-value.");
    return pValue;
  }
}
