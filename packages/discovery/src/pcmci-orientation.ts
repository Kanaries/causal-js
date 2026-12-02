export type TimeSeriesLinkMark = "" | "o-o" | "-->" | "<--" | "x-x";
export interface TimeSeriesTriple {
  left: number; // lag * width + variable
  middle: number;
  right: number;
}

/** Iterate without materializing the power set. */
export function* subsetsOfSize(items: readonly number[], size: number, start = 0, prefix: number[] = []): Generator<number[]> {
  if (prefix.length === size) {
    yield prefix.slice();
    return;
  }
  for (let i = start; i <= items.length - (size - prefix.length); i++) {
    prefix.push(items[i]!);
    yield* subsetsOfSize(items, size, i + 1, prefix);
    prefix.pop();
  }
}

type Arc = [from: number, to: number];

export function orientTimeSeriesGraph(
  skeleton: readonly ReadonlyMap<number, unknown>[],
  isSeparated: (left: number, right: number, neighbors: readonly number[]) => boolean
) {
  const width = skeleton.length;
  const nodes = Array.from({ length: width }, (_, index) => index);
  const marks: TimeSeriesLinkMark[][] = nodes.map((i) =>
    nodes.map((j) => skeleton[j]!.has(i) ? "o-o" : ""));
  function link(left: number, right: number): TimeSeriesLinkMark {
    if (left < width) return marks[left]![right]!;
    return skeleton[right]!.has(left) ? "-->" : "";
  }
  function tripleId({ left, middle, right }: TimeSeriesTriple): string {
    return [left, middle, right].join(",");
  }
  // Each orientation pass evaluates its patterns on a common graph. Opposite
  // proposals in that pass mark a conflict instead of depending on column order.
  function apply(proposals: Arc[]): boolean {
    const requests = new Set(proposals.map(([i, j]) => i * width + j));
    for (const [i, j] of proposals) {
      if (requests.has(j * width + i)) {
        marks[i]![j] = marks[j]![i] = "x-x";
      } else {
        marks[i]![j] = "-->";
        marks[j]![i] = "<--";
      }
    }
    return proposals.length > 0;
  }

  function* unshielded(): Generator<TimeSeriesTriple> {
    for (const right of nodes) {
      for (const middle of nodes) {
        if (link(middle, right) !== "o-o") continue;
        for (const left of skeleton[middle]!.keys()) {
          const incoming = link(left, middle);
          if (left !== right && !link(left, right) && (incoming === "-->" || incoming === "o-o")) {
            yield { left, middle, right };
          }
        }
      }
    }
  }

  const ambiguous = new Set<string>();
  const ambiguousTriples: TimeSeriesTriple[] = [];
  const colliders: Arc[] = [];
  for (const triple of unshielded()) {
    const { left, middle, right } = triple;
    // Majority rule retests all distinct same-time neighbor subsets of the
    // right endpoint, and also of the left endpoint for a same-time triple.
    const neighborhoods = [nodes.filter((i) => i !== left && link(i, right))];
    if (left < width) neighborhoods.push(nodes.filter((i) => i !== right && link(i, left)));
    const seen = new Set<string>();
    let separating = 0;
    let containingMiddle = 0;
    for (const neighbors of neighborhoods) {
      for (let depth = 0; depth <= neighbors.length; depth++) {
        for (const subset of subsetsOfSize(neighbors, depth)) {
          const key = subset.join(",");
          if (seen.has(key)) continue;
          seen.add(key);
          if (isSeparated(left, right, subset)) {
            separating++;
            if (subset.includes(middle)) containingMiddle++;
          }
        }
      }
    }
    if (containingMiddle * 2 === separating) {
      ambiguous.add(tripleId(triple));
      ambiguousTriples.push(triple);
    } else if (containingMiddle * 2 < separating) {
      colliders.push([right, middle]);
      if (left < width) colliders.push([left, middle]);
    }
  }
  apply(colliders);

  let changed: boolean;
  do {
    // R1 includes lagged parents; time order already orients their arrowheads.
    const rule1: Arc[] = [];
    for (const triple of unshielded()) {
      if (link(triple.left, triple.middle) === "-->" && !ambiguous.has(tripleId(triple))) {
        rule1.push([triple.middle, triple.right]);
      }
    }
    changed = apply(rule1);

    // R2 directs the chord of a directed length-two path.
    const rule2: Arc[] = [];
    for (const i of nodes) {
      for (const j of nodes) {
        if (link(i, j) !== "o-o") continue;
        if (nodes.some((k) => link(i, k) === "-->" && link(k, j) === "-->")) rule2.push([i, j]);
      }
    }
    if (apply(rule2)) changed = true;

    // R3 uses two nonadjacent parents of j that are both adjacent to i.
    const rule3: Arc[] = [];
    for (const i of nodes) {
      for (const j of nodes) {
        if (link(i, j) !== "o-o") continue;
        const parents = nodes.filter((k) => link(i, k) === "o-o" && link(k, j) === "-->");
        if (parents.some((k, index) => parents.slice(index + 1).some((l) => !link(k, l)))) {
          rule3.push([i, j]);
        }
      }
    }
    if (apply(rule3)) changed = true;
  } while (changed);
  return { marks, ambiguousTriples };
}
