/** A[i][j] = 1 for i -> j; both entries are 1 for an undirected edge. */
export type Adjacency = Uint8Array[];

export function emptyGraph(size: number): Adjacency {
  return Array.from({ length: size }, () => new Uint8Array(size));
}
export function copyGraph(graph: Adjacency): Adjacency {
  return graph.map((row) => row.slice());
}
function arrow(graph: Adjacency, from: number, to: number): boolean {
  return !!graph[from]![to] && !graph[to]![from];
}
function adjacent(graph: Adjacency, x: number, y: number): boolean {
  return !!(graph[x]![y] || graph[y]![x]);
}
function undirected(graph: Adjacency, x: number, y: number): boolean {
  return !!(graph[x]![y] && graph[y]![x]);
}

function stronglyProtected(g: Adjacency, x: number, y: number): boolean {
  const common: number[] = [];
  for (let k = 0; k < g.length; k++) {
    if (k === x || k === y) continue;
    if (arrow(g, k, x) && !adjacent(g, k, y)) return true;
    if (!arrow(g, k, y)) continue;
    if (!adjacent(g, k, x) || arrow(g, x, k)) return true;
    if (undirected(g, x, k)) {
      if (common.some((other) => !adjacent(g, k, other))) return true;
      common.push(k);
    }
  }
  return false;
}

/** Hauser & Bühlmann, Definition 14 and Algorithm 1, starting from a DAG. */
export function interventionalEssential(dag: Adjacency, separatedByDesign: Adjacency): Adjacency {
  const graph = copyGraph(dag);
  let changed: boolean;
  do {
    changed = false;
    for (let i = 0; i < graph.length; i++) {
      for (let j = 0; j < graph.length; j++) {
        if (arrow(graph, i, j) && !separatedByDesign[i]![j] && !stronglyProtected(graph, i, j)) {
          graph[j]![i] = 1;
          changed = true;
        }
      }
    }
  } while (changed);
  return graph;
}

/** Candidate parents at one endpoint. Its incoming undirected neighbors must form a clique. */
export function parentChoices(graph: Adjacency, target: number): number[][] {
  const required: number[] = [];
  const cliques: number[][] = [[]];
  for (let i = 0; i < graph.length; i++) {
    if (arrow(graph, i, target)) required.push(i);
    if (!undirected(graph, i, target)) continue;
    const available = cliques.length;
    for (let c = 0; c < available; c++) {
      const clique = cliques[c]!;
      if (clique.every((other) => adjacent(graph, i, other))) cliques.push([...clique, i]);
    }
  }
  return cliques.map((set) => [...required, ...set].sort((a, b) => a - b));
}

type ParentChoice = readonly [target: number, parents: readonly number[]];

function constrainParents(original: Adjacency, graph: Adjacency, [target, parents]: ParentChoice): boolean {
  const selected = new Set(parents);
  for (let i = 0; i < graph.length; i++) {
    if (!undirected(original, i, target)) continue;
    const from = selected.has(i) ? i : target;
    const to = selected.has(i) ? target : i;
    if (!graph[from]![to]) return false; // another endpoint imposed the opposite orientation
    graph[to]![from] = 0;
  }
  return true;
}

function addsCollider(original: Adjacency, graph: Adjacency): boolean {
  for (let target = 0; target < graph.length; target++) {
    const parents: number[] = [];
    for (let i = 0; i < graph.length; i++) {
      if (!arrow(graph, i, target)) continue;
      if (parents.some((j) => !adjacent(graph, i, j)
        && (!arrow(original, i, target) || !arrow(original, j, target)))) return true;
      parents.push(i);
    }
  }
  return false;
}

function isSink(graph: Adjacency, active: Set<number>, target: number): boolean {
  const neighbors: number[] = [];
  const incident: number[] = [];
  for (const i of active) {
    if (arrow(graph, target, i)) return false;
    if (graph[i]![target]) incident.push(i);
    if (undirected(graph, i, target)) neighbors.push(i);
  }
  return neighbors.every((i) => incident.every((j) => i === j || adjacent(graph, i, j)));
}

interface OrderConstraint {
  before: number;
  after: number;
  consecutive: boolean;
}

/**
 * Find a consistent extension with the specified endpoint parents and optional
 * topological precedence. Eliminating an eligible sink can only relax the
 * remaining clique constraints. For a reversal, the old arrow's endpoints
 * must admit consecutive positions in some topological order; equivalently
 * there is no second directed path between them in that representative.
 */
export function constrainedDag(original: Adjacency, choices: ParentChoice[], order?: OrderConstraint): Adjacency | undefined {
  const graph = copyGraph(original);
  for (const choice of choices) if (!constrainParents(original, graph, choice)) return undefined;
  if (addsCollider(original, graph)) return undefined;
  const active = new Set(graph.map((_, i) => i));
  function eliminate(target: number): void {
    for (const i of active) if (undirected(graph, i, target)) graph[target]![i] = 0;
    active.delete(target);
  }

  while (active.size) {
    let removed = false;
    for (const i of active) {
      if (order && active.has(order.after) && (i === order.before || (order.consecutive && i === order.after))) continue;
      if (isSink(graph, active, i)) {
        eliminate(i);
        removed = true;
        break;
      }
    }
    if (removed) continue;
    if (!order?.consecutive || !active.has(order.after) || !isSink(graph, active, order.after)) return undefined;
    eliminate(order.after);
    if (!isSink(graph, active, order.before)) return undefined;
    eliminate(order.before);
  }
  return graph;
}
