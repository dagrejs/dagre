import barycenter from "./barycenter";
import resolveConflicts, {ResolvedEntry} from "./resolve-conflicts";
import sort from "./sort";
import type {Graph, NodeCollection} from '../types';

interface SubgraphResult {
    vs: string[];
    barycenter?: number;
    weight?: number;
}

type NodeTree = string | NodeTree[];

interface SubgraphTreeResult {
    tree: NodeTree[];
    leafCount: number;
    firstLeaf?: string;
    barycenter?: number;
    weight?: number;
}

interface BarycenterEntry {
    v: string;
    barycenter?: number;
    weight?: number;
}

interface AnnotatedResolvedEntry extends ResolvedEntry {
    leafCount?: number;
    firstLeaf?: string;
}

export default function sortSubgraph(
    graph: Graph,
    v: string,
    constraintGraph: Graph,
    oldNodes?: NodeCollection | boolean,
    biasRight?: boolean
): SubgraphResult {
    let resolvedOldNodes: NodeCollection = null;
    let resolvedBiasRight: boolean | undefined = biasRight;

    if (typeof oldNodes === "boolean") {
        resolvedBiasRight = oldNodes;
        resolvedOldNodes = null;
    } else if (oldNodes !== undefined) {
        resolvedOldNodes = oldNodes;
    }

    const treeResult = sortSubgraphTree(graph, v, constraintGraph, resolvedOldNodes, resolvedBiasRight);
    const vs: string[] = [];
    collectLeaves(treeResult.tree, vs);
    const result: SubgraphResult = {vs};
    if (Object.hasOwn(treeResult, "barycenter")) {
        result.barycenter = treeResult.barycenter;
        result.weight = treeResult.weight;
    }
    return result;
}

function collectLeaves(tree: NodeTree[], out: string[]): void {
    for (let i = 0; i < tree.length; ++i) {
        const item = tree[i]!;
        if (typeof item === "string") {
            out.push(item);
        } else {
            collectLeaves(item, out);
        }
    }
}

function sortSubgraphTree(
    graph: Graph,
    v: string,
    constraintGraph: Graph,
    resolvedOldNodes: NodeCollection,
    resolvedBiasRight: boolean | undefined
): SubgraphTreeResult {
    let movable = graph.children(v);
    const node = graph.node(v);
    const bl: string | undefined = node ? (node.borderLeft) : undefined;
    const br: string | undefined = node ? (node.borderRight) : undefined;
    const subgraphs = new Map<string, SubgraphTreeResult>();

    if (bl) {
        movable = movable.filter(w => w !== bl && w !== br);
    }

    const barycenters = barycenter(graph, movable);
    barycenters.forEach(entry => {
        if (graph.children(entry.v).length) {
            const subgraphResult = sortSubgraphTree(graph, entry.v, constraintGraph, resolvedOldNodes, resolvedBiasRight);
            subgraphs.set(entry.v, subgraphResult);
            if (Object.hasOwn(subgraphResult, "barycenter")) {
                mergeBarycenters(entry, subgraphResult);
            }
        }
    });

    const entries: AnnotatedResolvedEntry[] = resolveConflicts(barycenters, constraintGraph);
    if (subgraphs.size > 0) {
        for (let i = 0; i < entries.length; ++i) {
            const entry = entries[i]!;
            let count = 0;
            let firstLeaf: string | undefined;
            for (let j = 0; j < entry.vs.length; ++j) {
                const u = entry.vs[j]!;
                const sg = subgraphs.get(u);
                if (sg) {
                    if (firstLeaf === undefined && sg.firstLeaf !== undefined) {
                        firstLeaf = sg.firstLeaf;
                    }
                    count += sg.leafCount;
                } else {
                    if (firstLeaf === undefined) {
                        firstLeaf = u;
                    }
                    count += 1;
                }
            }
            entry.leafCount = count;
            entry.firstLeaf = firstLeaf;
        }
    }

    const reversedPairs: Record<string, AnnotatedResolvedEntry> = Object.create(null);
    for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
            if (!entries[i] || !entries[j] || !entries[i]?.barycenter || !entries[j]?.barycenter) {
                continue;
            }
            if (entries[i]?.barycenter === entries[j]!.barycenter) {
                const nameI = entries[i]?.firstLeaf ?? entries[i]?.vs[0] ?? "";
                const nameJ = entries[j]?.firstLeaf ?? entries[j]?.vs[0] ?? "";
                const nodeI = graph.node(nameI);
                const nodeJ = graph.node(nameJ);

                if (nodeI.dummy === "edge" && nodeJ.dummy === "edge" &&
                    nodeI.edgeObj?.v === nodeJ.edgeObj?.v &&
                    nodeI.edgeObj?.w === nodeJ.edgeObj?.w) {
                    if (nodeI.edgeLabel.reversed) {
                        reversedPairs[nameJ] = entries[i]!;
                        entries.splice(i, 1);
                        i--;
                        break;
                    } else if (!reversedPairs[nameI]) {
                        reversedPairs[nameI] = entries[j]!;
                        entries.splice(j, 1);
                        j--;
                    }
                }
            }
        }
    }

    const sorted = sort(entries, reversedPairs, resolvedOldNodes, graph, resolvedBiasRight);

    let tree: NodeTree[];
    let leafCount = 0;
    let firstLeaf: string | undefined;

    if (subgraphs.size > 0) {
        tree = new Array<NodeTree>(sorted.vs.length);
        for (let i = 0; i < sorted.vs.length; ++i) {
            const u = sorted.vs[i]!;
            const sg = subgraphs.get(u);
            if (sg) {
                tree[i] = sg.tree;
                leafCount += sg.leafCount;
                if (firstLeaf === undefined && sg.firstLeaf !== undefined) {
                    firstLeaf = sg.firstLeaf;
                }
            } else {
                tree[i] = u;
                leafCount += 1;
                if (firstLeaf === undefined) {
                    firstLeaf = u;
                }
            }
        }
    } else {
        tree = sorted.vs;
        leafCount = sorted.vs.length;
        firstLeaf = sorted.vs[0];
    }

    const result: SubgraphTreeResult = {tree, leafCount, firstLeaf};
    if (Object.hasOwn(sorted, "barycenter")) {
        result.barycenter = sorted.barycenter;
        result.weight = sorted.weight;
    }

    if (bl && br) {
        result.tree = [bl, result.tree, br];
        result.leafCount += 2;
        result.firstLeaf = bl;
        const blPredecessors = graph.predecessors(bl);
        if (blPredecessors && blPredecessors.length) {
            const blPred = graph.node(blPredecessors[0]!);
            const brPredecessors = graph.predecessors(br);
            const brPred = graph.node(brPredecessors![0]!);
            if (!Object.hasOwn(result, "barycenter")) {
                result.barycenter = 0;
                result.weight = 0;
            }
            result.barycenter = (result.barycenter! * result.weight! +
                blPred.order! + brPred.order!) / (result.weight! + 2);
            result.weight! += 2;
        }
    }

    return result;
}

function mergeBarycenters(target: BarycenterEntry, other: SubgraphTreeResult): void {
    if (target.barycenter !== undefined) {
        target.barycenter = (target.barycenter * target.weight! +
                other.barycenter! * other.weight!) /
            (target.weight! + other.weight!);
        target.weight! += other.weight!;
    } else {
        target.barycenter = other.barycenter;
        target.weight = other.weight;
    }
}
