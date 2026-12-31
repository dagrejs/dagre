import type {Graph} from '../types';

/*
 * A function that takes a layering (an array of layers, each with an array of
 * ordererd nodes) and a graph and returns a weighted crossing count.
 *
 * Pre-conditions:
 *
 *    1. Input graph must be simple (not a multigraph), directed, and include
 *       only simple edges.
 *    2. Edges in the input graph must have assigned weights.
 *
 * Post-conditions:
 *
 *    1. The graph and layering matrix are left unchanged.
 *
 * This algorithm is derived from Barth, et al., "Bilayer Cross Counting."
 */
export default function crossCount(graph: Graph, layering: string[][]): number {
    let cc = 0;
    for (let i = 1; i < layering.length; ++i) {
        cc += twoLayerCrossCount(graph, layering[i - 1]!, layering[i]!);
    }
    return cc;
}

interface SouthEntry {
    pos: number;
    weight: number;
}

function twoLayerCrossCount(graph: Graph, northLayer: string[], southLayer: string[]): number {
    const southPos = new Map<string, number>();
    southLayer.forEach((v, i) => southPos.set(v, i));

    // Build the accumulator tree
    let firstIndex = 1;
    while (firstIndex < southLayer.length) firstIndex <<= 1;
    const treeSize = 2 * firstIndex - 1;
    firstIndex -= 1;
    const tree = new Array(treeSize).fill(0);

    // Process one source at a time. Sorting its targets keeps edges with a
    // shared source from counting as crossings without retaining the whole layer.
    let cc = 0;
    for (const v of northLayer) {
        const edges = graph.outEdges(v);
        if (!edges) continue;
        const entries: SouthEntry[] = edges.map(e => ({
            pos: southPos.get(e.w)!,
            weight: graph.edge(e).weight
        }));
        entries.sort((a, b) => a.pos - b.pos);

        for (const entry of entries) {
            let index = entry.pos + firstIndex;
            tree[index] += entry.weight;
            let weightSum = 0;
            while (index > 0) {
                if (index % 2) {
                    weightSum += tree[index + 1];
                }
                index = (index - 1) >> 1;
                tree[index] += entry.weight;
            }
            cc += entry.weight * weightSum;
        }
    }

    return cc;
}
