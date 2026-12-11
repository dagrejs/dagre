import * as util from "../util";
import type {Graph, NodeCollection} from '../types';

/*
 * Assigns an initial order value for each node by performing a DFS search
 * starting from nodes in the first rank. Nodes are assigned an order in their
 * rank as they are first visited.
 *
 * This approach comes from Gansner, et al., "A Technique for Drawing Directed
 * Graphs."
 *
 * Returns a layering matrix with an array per layer and each layer sorted by
 * the order of its nodes.
 */
export default function initOrder(graph: Graph, oldNodes: NodeCollection = null): string[][] {
    const visited = new Set<string>();
    const simpleNodes = graph.nodes().filter(v => !graph.children(v).length);
    const simpleNodesRanks = simpleNodes.map(v => graph.node(v).rank);
    const maxRank = util.applyWithChunking(Math.max, simpleNodesRanks);
    const layers: string[][] = util.range(maxRank + 1).map(() => []);

    // Uses an explicit stack because recursion overflows the call stack on a deep graph.
    function dfs(root: string): void {
        const stack = [root];
        while (stack.length > 0) {
            const v = stack.pop()!;
            if (visited.has(v)) continue;
            visited.add(v);
            const node = graph.node(v);
            layers[node.rank]!.push(v);
            const successors = graph.successors(v);
            if (successors) {
                const sortedSuccessors = [...successors].sort((a: string, b: string) => compareOldOrder(a, b));
                // Push in reverse, so that the first successor is visited first.
                sortedSuccessors.reverse().forEach(w => stack.push(w));
            }
        }
    }

    const orderedVs = simpleNodes.sort((a, b) => graph.node(a).rank - graph.node(b).rank);
    orderedVs.forEach(dfs);

    function compareOldOrder(a: string, b: string) {
        const nodeA = graph.node(a);
        const nodeB = graph.node(b);

        return util.compareByOldOrder(oldNodes, nodeA, nodeB);
    }

    return layers;
}
