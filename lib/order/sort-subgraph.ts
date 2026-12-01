import barycenter from "./barycenter";
import resolveConflicts, {ResolvedEntry} from "./resolve-conflicts";
import sort from "./sort";
import {alg} from "../graph-lib";
import type {Graph, NodeCollection} from '../types';

const {preorder} = alg;

interface SubgraphResult {
    vs: string[];
    barycenter?: number;
    weight?: number;
}

interface BarycenterEntry {
    v: string;
    barycenter?: number;
    weight?: number;
}

export default function sortSubgraph(
    graph: Graph,
    v: string,
    constraintGraph: Graph,
    oldNodes?: NodeCollection | boolean,
    biasRight?: boolean
): SubgraphResult & { result: SubgraphResult, usedBias: boolean } {
    let resolvedOldNodes: NodeCollection = null;
    let resolvedBiasRight: boolean | undefined = biasRight;

    if (typeof oldNodes === "boolean") {
        resolvedBiasRight = oldNodes;
        resolvedOldNodes = null;
    } else if (oldNodes !== undefined) {
        resolvedOldNodes = oldNodes;
    }

    let movable = graph.children(v);
    const node = graph.node(v);
    const bl: string | undefined = node ? (node.borderLeft) : undefined;
    const br: string | undefined = node ? (node.borderRight) : undefined;
    const subgraphs: { [key: string]: SubgraphResult } = {};

    if (bl) {
        movable = movable.filter(w => w !== bl && w !== br);
    }

    const barycenters = barycenter(graph, movable);
    barycenters.forEach(entry => {
        if (graph.children(entry.v).length) {
            const {result: subgraphResult} = sortSubgraph(graph, entry.v, constraintGraph, resolvedOldNodes, resolvedBiasRight);
            subgraphs[entry.v] = subgraphResult;
            if (Object.hasOwn(subgraphResult, "barycenter")) {
                mergeBarycenters(entry, subgraphResult);
            }
        }
    });

    const entries = resolveConflicts(barycenters, constraintGraph);
    expandSubgraphs(entries, subgraphs);

    const reversedPairs: Record<string, ResolvedEntry> = {};
    let usedBias = false;
    for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
            if (!entries[i] || !entries[j] || !entries[i]?.barycenter || !entries[j]?.barycenter) {
                continue;
            }
            if (entries[i]?.barycenter === entries[j]!.barycenter) {
                const nameI = entries[i]?.vs[0] ?? "";
                const nameJ = entries[j]?.vs[0] ?? "";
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

                } else {
                    usedBias = true;
                }
            }
        }
    }

    const result = sort(entries, reversedPairs, resolvedOldNodes, graph, resolvedBiasRight);
    result.vs = followConstraints(graph, v, constraintGraph, result.vs);

    if (bl && br) {
        result.vs = [bl, result.vs, br].flat(1) as string[];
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

    Object.defineProperty(result, "result", { value: result, enumerable: false, configurable: true, writable: true });
    Object.defineProperty(result, "usedBias", { value: usedBias, enumerable: false, configurable: true, writable: true });
    return result as SubgraphResult & { result: SubgraphResult, usedBias: boolean };
}

interface Run {
    child: string;
    vs: string[];
    i: number;
    preds: number;
    succs: Run[];
    deferred?: boolean;
    placed?: boolean;
}

/**
 * Reorders vs, the sorted nodes under v, so that every child subgraph of v comes after the
 * children that must precede it in constraintGraph, also via subgraphs without nodes in this
 * layer. Otherwise a merge in resolveConflicts can put a subgraph before one it must follow,
 * which closes a cycle in constraintGraph and drops the subgraphs on it from later layers.
 * Keeps the order of vs where the constraints allow.
 */
function followConstraints(graph: Graph, v: string, constraintGraph: Graph, vs: string[]): string[] {
    // Runs of consecutive nodes under the same child of v.
    const runs: Run[] = [];
    const index = new Map<string, number>();
    vs.forEach(w => {
        let child = w;
        while (graph.parent(child) !== v) {
            child = graph.parent(child) as string;
        }
        const last = runs[runs.length - 1];
        if (last && last.child === child) {
            last.vs.push(w);
        } else {
            index.set(child, runs.length);
            runs.push({child, vs: [w], i: runs.length, preds: 0, succs: []});
        }
    });

    let constrained = false;
    runs.forEach(run => {
        if (!constraintGraph.hasNode(run.child)) {
            return;
        }
        preorder(constraintGraph, [run.child]).forEach(w => {
            const succ = index.get(w);
            if (w !== run.child && succ !== undefined) {
                runs[succ]!.preds++;
                run.succs.push(runs[succ]!);
                constrained = true;
            }
        });
    });
    if (!constrained) {
        return vs;
    }

    // Topological sort that always takes the earliest available run in the sorted order.
    const result: string[] = [];
    const ready: Run[] = [];
    let next = 0;
    const place = (run: Run) => {
        run.placed = true;
        result.push(...run.vs);
        run.succs.forEach(succ => {
            if (--succ.preds === 0 && succ.deferred) {
                ready.push(succ);
                ready.sort((a, b) => a.i - b.i);
            }
        });
    };
    while (next < runs.length || ready.length) {
        if (ready.length && (next >= runs.length || ready[0]!.i < next)) {
            place(ready.shift()!);
        } else if (runs[next]!.preds === 0) {
            place(runs[next++]!);
        } else {
            runs[next++]!.deferred = true;
        }
    }
    runs.forEach(run => {
        if (!run.placed) {
            result.push(...run.vs);
        }
    });
    return result;
}

function expandSubgraphs(entries: { vs: string[] }[], subgraphs: { [key: string]: SubgraphResult }): void {
    entries.forEach(entry => {
        entry.vs = entry.vs.flatMap(v => {
            if (subgraphs[v]) {
                return subgraphs[v].vs;
            }
            return v;
        });
    });
}

function mergeBarycenters(target: BarycenterEntry, other: SubgraphResult): void {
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
