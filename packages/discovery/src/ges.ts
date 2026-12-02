import { CausalGraph, GRAPH_KIND, dagToCpdag, pdagToDag } from "@causal-js/core";

import type { GesOptions, GesResult } from "./contracts";
import { finalizeGraphShape } from "./graph-result";

function createNodeLabels(variableCount: number, nodeLabels?: readonly string[]): string[] {
  if (!nodeLabels) {
    return Array.from({ length: variableCount }, (_, index) => `X${index + 1}`);
  }

  if (nodeLabels.length !== variableCount) {
    throw new Error(`Expected ${variableCount} node labels, got ${nodeLabels.length}.`);
  }

  return [...nodeLabels];
}

function getParentIndices(graph: CausalGraph, nodeIndex: number): number[] {
  return graph
    .getParentIds(graph.getNodeIdAt(nodeIndex))
    .map((nodeId) => graph.getNodeIndex(nodeId))
    .sort((left, right) => left - right);
}

function totalScore(graph: CausalGraph, variableCount: number, score: GesOptions["score"]): number {
  let total = 0;
  for (let nodeIndex = 0; nodeIndex < variableCount; nodeIndex += 1) {
    total += score.score(nodeIndex, getParentIndices(graph, nodeIndex));
  }
  return total;
}

function getUndirectedNeighborIndices(graph: CausalGraph, nodeIndex: number): number[] {
  const nodeId = graph.getNodeIdAt(nodeIndex);
  return graph
    .neighbors(nodeIndex)
    .filter((candidateIndex) => graph.isUndirectedFromTo(nodeId, graph.getNodeIdAt(candidateIndex)));
}

// Emit subsets in the reference binary order, with the highest included index
// increasing. The parent cap can skip entire branches on high-degree targets.
function* enumerateSubsets(
  values: readonly number[],
  maxSize: number,
  end = values.length
): Generator<number[]> {
  yield [];
  if (maxSize === 0) return;
  for (let last = 0; last < end; last += 1) {
    for (const prefix of enumerateSubsets(values, maxSize - 1, last)) {
      yield [...prefix, values[last]!];
    }
  }
}

function unionSorted(...collections: ReadonlyArray<readonly number[]>): number[] {
  return [...new Set(collections.flatMap((collection) => collection))].sort((left, right) => left - right);
}

function formsClique(graph: CausalGraph, nodeIndices: readonly number[]): boolean {
  for (let left = 0; left < nodeIndices.length; left += 1) {
    for (let right = left + 1; right < nodeIndices.length; right += 1) {
      const leftId = graph.getNodeIdAt(nodeIndices[left]!);
      const rightId = graph.getNodeIdAt(nodeIndices[right]!);
      if (!graph.isAdjacentTo(leftId, rightId)) {
        return false;
      }
    }
  }

  return true;
}

function canTraverseSemiDirected(graph: CausalGraph, fromIndex: number, toIndex: number): boolean {
  const fromId = graph.getNodeIdAt(fromIndex);
  const toId = graph.getNodeIdAt(toIndex);
  return graph.isAdjacentTo(fromId, toId) && graph.getEndpoint(fromId, toId) !== "arrow";
}

function hasSemiDirectedPathAvoiding(
  graph: CausalGraph,
  fromIndex: number,
  toIndex: number,
  blockedNodes: ReadonlySet<number>
): boolean {
  const visited = new Set<number>([fromIndex]);
  const queue = [fromIndex];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]!;

    for (const next of graph.neighbors(current)) {
      if (blockedNodes.has(next) || !canTraverseSemiDirected(graph, current, next)) {
        continue;
      }

      if (next === toIndex) {
        return true;
      }

      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  return false;
}

type Phase = "forward" | "backward";

interface Move {
  from: number;
  to: number;
  subset: number[];
  /** A legal insertion blocks all semi-directed paths from the target back to the source. */
  pathBlockers: number[];
  delta: number;
}

function hasBlockingPath(cpdag: CausalGraph, move: Pick<Move, "from" | "to" | "pathBlockers">): boolean {
  return hasSemiDirectedPathAvoiding(cpdag, move.to, move.from, new Set(move.pathBlockers));
}

function* improvingMoves(
  cpdag: CausalGraph,
  phase: Phase,
  from: number,
  to: number,
  options: GesOptions,
  deferPathCheck: boolean
): Generator<Move> {
  if (from === to) return;
  const fromId = cpdag.getNodeIdAt(from);
  const toId = cpdag.getNodeIdAt(to);
  if (phase === "forward" ? cpdag.isAdjacentTo(fromId, toId)
    : !(cpdag.isUndirectedFromTo(fromId, toId) || cpdag.isParentOf(fromId, toId))) return;

  const parents = getParentIndices(cpdag, to);
  if (phase === "forward" && options.maxParents === undefined && parents.length > cpdag.size / 2) return;
  const neighbors = getUndirectedNeighborIndices(cpdag, to);
  const adjacentToSource = (index: number) => cpdag.isAdjacentTo(fromId, cpdag.getNodeIdAt(index));
  const na = neighbors.filter(adjacentToSource);
  const choices = phase === "forward" ? neighbors.filter(index => !adjacentToSource(index)) : na;

  const maxSubsetSize = phase === "forward" && options.maxParents !== undefined
    ? options.maxParents - unionSorted(parents, na).length - 1
    : Infinity;
  if (maxSubsetSize < 0) return;

  for (const subset of enumerateSubsets(choices, maxSubsetSize)) {
    const condition = phase === "forward" ? unionSorted(na, subset) : na.filter(index => !subset.includes(index));
    if (!formsClique(cpdag, condition)) continue;
    const baseParents = unionSorted(parents, condition).filter(index => index !== from);
    const withSource = unionSorted(baseParents, [from]);
    const pathBlockers = phase === "forward" ? condition : [];
    if (phase === "forward" && !deferPathCheck && hasBlockingPath(cpdag, { from, to, pathBlockers })) continue;
    const delta = phase === "forward"
      ? options.score.score(to, withSource) - options.score.score(to, baseParents)
      : options.score.score(to, baseParents) - options.score.score(to, withSource);
    if (delta < 0) yield { from, to, subset, pathBlockers, delta };
  }
}

// Within one pair, stable sorting preserves the subset enumeration order used by GES.
function compareMoves(a: Move, b: Move): number {
  if (a.delta !== b.delta) return a.delta < b.delta ? -1 : 1;
  return a.from - b.from || a.to - b.to;
}

function bestExhaustiveMove(cpdag: CausalGraph, phase: Phase, options: GesOptions): Move | undefined {
  let best: Move | undefined;
  for (let from = 0; from < cpdag.size; from += 1) {
    for (let to = 0; to < cpdag.size; to += 1) {
      for (const move of improvingMoves(cpdag, phase, from, to, options, false)) {
        if (!best || move.delta < best.delta) best = move;
      }
    }
  }
  return best;
}

class IncrementalCandidates {
  private readonly byTarget = new Map<number, Move[]>();

  best(cpdag: CausalGraph, phase: Phase, options: GesOptions): Move | undefined {
    let best: Move | undefined;
    for (let to = 0; to < cpdag.size; to += 1) {
      let moves = this.byTarget.get(to);
      if (!moves) {
        moves = [];
        for (let from = 0; from < cpdag.size; from += 1) {
          for (const move of improvingMoves(cpdag, phase, from, to, options, true)) moves.push(move);
        }
        moves.sort(compareMoves);
        this.byTarget.set(to, moves);
      }
      for (const move of moves) {
        if (best && compareMoves(move, best) >= 0) break;
        // A remote edge can open or close a semi-directed path. Check against the
        // current graph, retaining blocked moves for reconsideration at the next step.
        if (phase === "forward" && hasBlockingPath(cpdag, move)) continue;
        best = move;
        break;
      }
    }
    return best;
  }

  invalidate(before: CausalGraph, after: CausalGraph): void {
    const changed = new Set<number>();
    // Completion can reorient edges far from the move itself. Compare actual CPDAG
    // endpoints, including all adjacencies that disappeared or appeared.
    for (let i = 0; i < after.size; i += 1) {
      const left = after.getNodeIdAt(i);
      for (let j = i + 1; j < after.size; j += 1) {
        const right = after.getNodeIdAt(j);
        if (before.getEndpoint(left, right) !== after.getEndpoint(left, right)
          || before.getEndpoint(right, left) !== after.getEndpoint(right, left)) {
          changed.add(i);
          changed.add(j);
        }
      }
    }
    for (const endpoint of changed) {
      this.byTarget.delete(endpoint);
      // A changed adjacency can alter source-neighbor membership or a clique
      // even when no edge incident to the target changed.
      for (const neighbor of before.neighbors(endpoint)) this.byTarget.delete(neighbor);
      for (const neighbor of after.neighbors(endpoint)) this.byTarget.delete(neighbor);
    }
  }
}

function applyInsert(
  cpdag: CausalGraph,
  fromIndex: number,
  toIndex: number,
  subset: readonly number[]
): CausalGraph {
  const candidate = cpdag.clone();
  const fromId = cpdag.getNodeIdAt(fromIndex);
  const toId = cpdag.getNodeIdAt(toIndex);
  candidate.addDirectedEdge(fromId, toId);

  for (const neighborIndex of subset) {
    const neighborId = cpdag.getNodeIdAt(neighborIndex);
    if (candidate.isAdjacentTo(neighborId, toId)) {
      candidate.removeEdge(neighborId, toId);
    }
    candidate.addDirectedEdge(neighborId, toId);
  }

  return candidate;
}

function applyDelete(
  cpdag: CausalGraph,
  fromIndex: number,
  toIndex: number,
  subset: readonly number[]
): CausalGraph {
  const candidate = cpdag.clone();
  const fromId = cpdag.getNodeIdAt(fromIndex);
  const toId = cpdag.getNodeIdAt(toIndex);
  candidate.removeEdge(fromId, toId);

  for (const neighborIndex of subset) {
    const neighborId = cpdag.getNodeIdAt(neighborIndex);
    if (candidate.isAdjacentTo(toId, neighborId)) {
      candidate.removeEdge(toId, neighborId);
    }
    if (candidate.isAdjacentTo(fromId, neighborId)) {
      candidate.removeEdge(fromId, neighborId);
    }
    candidate.addDirectedEdge(toId, neighborId);
    candidate.addDirectedEdge(fromId, neighborId);
  }

  return candidate;
}

export function ges(options: GesOptions): GesResult {
  const variableCount = options.data.columns;
  const nodeLabels = createNodeLabels(variableCount, options.nodeLabels);
  let cpdag = new CausalGraph(nodeLabels.map((id) => ({ id })));
  const maxParents = options.maxParents ?? Infinity;
  if (options.maxParents !== undefined && (!Number.isInteger(maxParents) || maxParents < 0)) {
    throw new Error("GES maxParents must be a nonnegative integer.");
  }

  if (options.engine !== undefined && options.engine !== "ges" && options.engine !== "fges") {
    throw new Error("Unknown GES engine. Choose ges or fges.");
  }

  let currentScore = totalScore(CausalGraph.fromShape(pdagToDag(cpdag).toShape()), variableCount, options.score);
  let forwardSteps = 0;
  let backwardSteps = 0;
  // GES has no turning phase (matching causal-learn); reverseSteps stays 0.
  const reverseSteps = 0;

  for (const phase of ["forward", "backward"] as const) {
    const candidates = options.engine === "fges" ? new IncrementalCandidates() : undefined;
    while (true) {
      const move = candidates ? candidates.best(cpdag, phase, options) : bestExhaustiveMove(cpdag, phase, options);
      if (!move) break;

      const apply = phase === "forward" ? applyInsert : applyDelete;
      const updated = CausalGraph.fromShape(dagToCpdag(pdagToDag(apply(cpdag, move.from, move.to, move.subset))).toShape());
      candidates?.invalidate(cpdag, updated);
      cpdag = updated;
      currentScore += move.delta;
      if (phase === "forward") forwardSteps += 1;
      else backwardSteps += 1;
    }
  }

  return {
    dag: finalizeGraphShape(CausalGraph.fromShape(pdagToDag(cpdag).toShape()), {
      algorithm: "ges",
      preferredKind: GRAPH_KIND.dag
    }),
    cpdag: finalizeGraphShape(cpdag, {
      algorithm: "ges",
      preferredKind: GRAPH_KIND.cpdag
    }),
    forwardSteps,
    backwardSteps,
    reverseSteps,
    score: currentScore
  };
}
