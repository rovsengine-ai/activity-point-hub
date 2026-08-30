/**
 * Min-cost max-flow, successive shortest paths with SPFA.
 *
 * Instances here are tens of nodes, not thousands. This is deliberately the simple,
 * readable implementation — it is meant to be explained out loud, not benchmarked.
 * Do not optimise it.
 *
 * Costs exist only to make the optimum CANONICAL. Max-flow alone leaves ties, and a tie
 * broken differently between two runs would mean the same claims scoring the same total
 * but attributing it to different claims. Min-cost picks one deterministically.
 */

const INF = Number.POSITIVE_INFINITY;

export interface McmfResult {
  readonly flow: number;
  readonly cost: number;
}

export class MinCostMaxFlow {
  private readonly n: number;
  private readonly graph: number[][];
  private readonly to: number[] = [];
  private readonly cap: number[] = [];
  private readonly cost: number[] = [];
  private readonly initialCap: number[] = [];

  constructor(n: number) {
    this.n = n;
    this.graph = Array.from({ length: n }, () => [] as number[]);
  }

  /** Returns the index of the forward edge, for later flow read-back. */
  addEdge(from: number, to: number, capacity: number, cost: number): number {
    if (!Number.isInteger(capacity) || capacity < 0) {
      throw new Error(`Edge capacity must be a non-negative integer, got ${capacity}`);
    }
    const forward = this.to.length;
    this.to.push(to);
    this.cap.push(capacity);
    this.cost.push(cost);
    this.initialCap.push(capacity);
    this.graph[from]!.push(forward);

    this.to.push(from);
    this.cap.push(0);
    this.cost.push(-cost);
    this.initialCap.push(0);
    this.graph[to]!.push(forward + 1);

    return forward;
  }

  flowOn(edgeIndex: number): number {
    return this.initialCap[edgeIndex]! - this.cap[edgeIndex]!;
  }

  residualOn(edgeIndex: number): number {
    return this.cap[edgeIndex]!;
  }

  solve(source: number, sink: number): McmfResult {
    let totalFlow = 0;
    let totalCost = 0;
    // Each augmentation saturates at least one edge; the bound is a loud tripwire, not a limit.
    const maxIterations = this.to.length * this.n + 16;

    for (let iteration = 0; ; iteration += 1) {
      if (iteration > maxIterations) {
        throw new Error('Min-cost max-flow failed to terminate — the network is malformed');
      }
      const dist = new Array<number>(this.n).fill(INF);
      const prevEdge = new Array<number>(this.n).fill(-1);
      const inQueue = new Array<boolean>(this.n).fill(false);
      dist[source] = 0;
      const queue: number[] = [source];
      inQueue[source] = true;

      while (queue.length > 0) {
        const v = queue.shift()!;
        inQueue[v] = false;
        for (const e of this.graph[v]!) {
          if (this.cap[e]! <= 0) continue;
          const u = this.to[e]!;
          const candidate = dist[v]! + this.cost[e]!;
          if (candidate < dist[u]! - 1e-9) {
            dist[u] = candidate;
            prevEdge[u] = e;
            if (!inQueue[u]) {
              inQueue[u] = true;
              queue.push(u);
            }
          }
        }
      }

      if (dist[sink] === INF) break;

      let bottleneck = INF;
      for (let v = sink; v !== source; ) {
        const e = prevEdge[v]!;
        bottleneck = Math.min(bottleneck, this.cap[e]!);
        v = this.to[e ^ 1]!;
      }
      for (let v = sink; v !== source; ) {
        const e = prevEdge[v]!;
        this.cap[e]! -= bottleneck;
        this.cap[e ^ 1]! += bottleneck;
        v = this.to[e ^ 1]!;
      }
      totalFlow += bottleneck;
      totalCost += bottleneck * dist[sink]!;
    }

    return { flow: totalFlow, cost: totalCost };
  }

  /** Nodes reachable from `start` in the residual graph — the min-cut side, for attribution. */
  residualReachable(start: number): boolean[] {
    const seen = new Array<boolean>(this.n).fill(false);
    const stack = [start];
    seen[start] = true;
    while (stack.length > 0) {
      const v = stack.pop()!;
      for (const e of this.graph[v]!) {
        if (this.cap[e]! <= 0) continue;
        const u = this.to[e]!;
        if (!seen[u]) {
          seen[u] = true;
          stack.push(u);
        }
      }
    }
    return seen;
  }
}
