import { CausalGraph, type GraphShape, type NumericMatrix } from "@causal-js/core";

import { constrainedDag, emptyGraph, interventionalEssential, parentChoices, type Adjacency } from "./gies-graph";
import { makeGiesScore } from "./gies-score";

export interface GiesOptions {
  data: NumericMatrix;
  /** Target column indices for each environment. An empty target set denotes observation. */
  interventionTargets: readonly (readonly number[])[];
  /** One index into interventionTargets per row of data. */
  regimeIndex: readonly number[];
  nodeLabels?: readonly string[];
}

export type GiesPhase = "forward" | "backward" | "turning";

export interface GiesMove {
  phase: GiesPhase;
  /** Inserted/deleted direction, or the new direction for a reversal. */
  from: number;
  to: number;
  /** Improvement in the penalized log likelihood (larger is better). */
  delta: number;
}

export interface GiesEssentialGraph extends Omit<GraphShape, "kind"> {
  kind: "interventional-essential";
  interventionTargets: number[][];
}
export interface GiesResult {
  graph: GiesEssentialGraph;
  interventionalEssentialGraph: GiesEssentialGraph;
  dag: GraphShape;
  score: number;
  moves: GiesMove[];
  forwardSteps: number;
  backwardSteps: number;
  turningSteps: number;
}

function validate({ data, regimeIndex, interventionTargets, nodeLabels }: GiesOptions) {
  const d = data.columns;
  if (!Number.isSafeInteger(d) || d < 1 || !Number.isSafeInteger(data.rows) || data.rows < 2) {
    throw new Error("GIES requires at least two observations and one variable.");
  }
  if (!Array.isArray(interventionTargets) || !interventionTargets.length) throw new Error("Provide intervention targets for each regime.");
  const targets: number[][] = [];
  for (const target of interventionTargets) {
    if (!Array.isArray(target) || [...target].some((v) => !Number.isInteger(v) || v < 0 || v >= d)
      || new Set(target).size !== target.length) throw new Error("Each intervention target set must contain unique valid column indices.");
    targets.push([...target].sort((a, b) => a - b));
  }
  if (!Array.isArray(regimeIndex) || regimeIndex.length !== data.rows) throw new Error("Supply one regime index per observation.");
  const rowGroups: number[][] = targets.map(() => []);
  for (let row = 0; row < data.rows; row++) {
    const r = regimeIndex[row]!;
    if (!Number.isInteger(r) || r < 0 || r >= targets.length) throw new Error(`Invalid regime index at row ${row}.`);
    rowGroups[r]!.push(row);
    for (let col = 0; col < d; col++) if (!Number.isFinite(data.at(row, col))) throw new Error(`Nonfinite GIES data at row ${row}, column ${col}.`);
  }
  if (rowGroups.some((rows) => !rows.length)) throw new Error("Every declared intervention regime needs observed rows.");
  const columns = Array.from({ length: d }, (_, i) => i);
  if (columns.some((i) => targets.every((target) => target.includes(i)))) {
    throw new Error("GIES requires a conservative design: every variable must be untargeted in at least one observed regime.");
  }
  if (nodeLabels !== undefined && (!Array.isArray(nodeLabels) || nodeLabels.length !== d
    || columns.some((i) => typeof nodeLabels[i] !== "string" || !nodeLabels[i]!.trim()) || new Set(nodeLabels).size !== d)) {
    throw new Error("Expected a unique, nonempty string node label per variable.");
  }
  return { targets, rowGroups, labels: nodeLabels ? [...nodeLabels] : columns.map((i) => `X${i + 1}`) };
}

type Score = ReturnType<typeof makeGiesScore>;
interface Candidate {
  move: GiesMove;
  dag: Adjacency;
}

/**
 * A neighboring class contains a representative one legal insert, removal, or
 * reversal away from this class. Only endpoint parents affect its score delta.
 * For each such choice, seek one compatible representative; unrelated chain
 * components never need their alternative DAGs enumerated.
 */
function bestNeighbor(graph: Adjacency, phase: GiesPhase, score: Score): Candidate | undefined {
  const choices = graph.map((_, k) => parentChoices(graph, k));
  let best: Candidate | undefined;
  const consider = (from: number, to: number, delta: number, witness: () => Adjacency | undefined) => {
    const threshold = best ? best.move.delta + 1e-10 : 0.001;
    if (delta <= threshold) return;
    const dag = witness();
    if (!dag) return;
    if (phase === "turning") dag[to]![from] = 0;
    dag[from]![to] = phase === "backward" ? 0 : 1;
    best = { dag, move: { phase, from, to, delta } };
  };
  for (let from = 0; from < graph.length; from++) {
    for (let to = 0; to < graph.length; to++) {
      if (from === to) continue;
      if (phase === "forward") {
        if (graph[from]![to] || graph[to]![from]) continue;
        for (const pa of choices[to]!) {
          const gain = score(to, [...pa, from]) - score(to, pa);
          consider(from, to, gain, () => constrainedDag(graph, [[to, pa]], { before: from, after: to, consecutive: false }));
        }
      } else if (phase === "backward") {
        if (!graph[from]![to]) continue;
        for (const pa of choices[to]!) {
          if (!pa.includes(from)) continue;
          const gain = score(to, pa.filter((i) => i !== from)) - score(to, pa);
          consider(from, to, gain, () => constrainedDag(graph, [[to, pa]]));
        }
      } else {
        // Reverse to -> from in a representative in which the endpoints can
        // occur consecutively. Both conditional distributions change.
        if (!graph[to]![from]) continue;
        for (const oldTo of choices[to]!) {
          if (oldTo.includes(from)) continue;
          for (const oldFrom of choices[from]!) {
            if (!oldFrom.includes(to)) continue;
            const gain = (score(to, [...oldTo, from]) - score(to, oldTo))
              + (score(from, oldFrom.filter((i) => i !== to)) - score(from, oldFrom));
            consider(from, to, gain, () => constrainedDag(graph, [[from, oldFrom], [to, oldTo]],
              { before: to, after: from, consecutive: true }));
          }
        }
      }
    }
  }
  return best;
}

function shape(adjacency: Adjacency, labels: string[], kind: "dag" | "interventional-essential", targets: number[][]) {
  const graph = new CausalGraph(labels.map((id) => ({ id })));
  for (let from = 0; from < labels.length; from++) {
    for (let to = 0; to < labels.length; to++) {
      if (!adjacency[from]![to]) continue;
      if (!adjacency[to]![from]) graph.addDirectedEdge(labels[from]!, labels[to]!);
      else if (from < to) graph.addUndirectedEdge(labels[from]!, labels[to]!);
    }
  }
  graph.setKind(kind);
  graph.setMetadata({ algorithm: "gies", interventionTargets: targets.map((set) => [...set]) });
  return graph.toShape();
}

/** Greedy interventional equivalence search with Gaussian BIC and known perfect intervention targets. */
export function gies(options: GiesOptions): GiesResult {
  const { data } = options;
  const { targets, rowGroups, labels } = validate(options);
  const score = makeGiesScore(data, rowGroups, targets);
  const separates = emptyGraph(data.columns);
  for (let i = 0; i < data.columns; i++) for (let j = i + 1; j < data.columns; j++) {
    if (targets.some((set) => set.includes(i) !== set.includes(j))) separates[i]![j] = separates[j]![i] = 1;
  }

  let dag = emptyGraph(data.columns);
  let essential = emptyGraph(data.columns);
  const moves: GiesMove[] = [];
  const phases: GiesPhase[] = ["forward", "backward", "turning"];
  let previous;
  do {
    previous = moves.length;
    for (const phase of phases) {
      for (;;) {
        const candidate = bestNeighbor(essential, phase, score);
        if (!candidate) break;
        moves.push(candidate.move);
        dag = candidate.dag;
        essential = interventionalEssential(dag, separates);
      }
    }
  } while (moves.length > previous);

  const absoluteScore = dag.reduce((total, _, target) => {
    const parents: number[] = [];
    for (let i = 0; i < dag.length; i++) if (dag[i]![target]) parents.push(i);
    return total + score(target, parents);
  }, 0);
  const graph: GiesEssentialGraph = { ...shape(essential, labels, "interventional-essential", targets),
    kind: "interventional-essential", interventionTargets: targets };
  return { graph, interventionalEssentialGraph: graph, dag: shape(dag, labels, "dag", targets),
    score: absoluteScore, moves, forwardSteps: moves.filter((m) => m.phase === "forward").length,
    backwardSteps: moves.filter((m) => m.phase === "backward").length, turningSteps: moves.filter((m) => m.phase === "turning").length };
}
