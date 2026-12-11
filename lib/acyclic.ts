import {Graph} from "./graph-lib";
import greedyFAS from "./greedy-fas";
import {uniqueId} from "./util";
import type {Edge, EdgeLabel, GraphLabel, NodeLabel, WeightFunction} from "./types";

export {run, undo};

function run(graph: Graph<GraphLabel, NodeLabel, EdgeLabel>, oldGraph?: Graph | null): void {
    const fas = (graph.graph().acyclicer === "greedy"
        ? greedyFAS(graph, weightFn(graph))
        : dfsFAS(graph, oldGraph ?? null));
    fas.forEach(e => {
        const label = graph.edge(e)!;
        graph.removeEdge(e);
        label.forwardName = e.name;
        label.reversed = true;
        graph.setEdge(e.w, e.v, label, uniqueId("rev"));
    });

    function weightFn(g: Graph<GraphLabel, NodeLabel, EdgeLabel>): WeightFunction {
        return (e: Edge) => {
            return g.edge(e)!.weight!;
        };
    }
}

function dfsFAS(graph: Graph<GraphLabel, NodeLabel, EdgeLabel>, oldGraph: Graph|null): Edge[] {
    const fas: Edge[] = [];
    const stack = new Set<string>();
    const visited = new Set<string>();

    let isBackEdge = (e: Edge): boolean => stack.has(e.w);
    if (oldGraph && typeof oldGraph.node === 'function') {
        isBackEdge = e => stack.has(e.w) ||
            (oldGraph.node(e.v)?.rank > oldGraph.node(e.w)?.rank) && isReachedFromStartWithoutEdge(graph, e.w, e);
    }

    // Uses explicit frames because recursion overflows the call stack on a deep graph.
    function dfs(root: string): void {
        if (visited.has(root)) {
            return;
        }

        const frames: {v: string; outEdges: Edge[]; next: number}[] = [];
        const enter = (v: string): void => {
            visited.add(v);
            stack.add(v);
            frames.push({v, outEdges: graph.outEdges(v)!, next: 0});
        };

        enter(root);
        while (frames.length > 0) {
            const frame = frames[frames.length - 1]!;
            if (frame.next < frame.outEdges.length) {
                const e = frame.outEdges[frame.next++]!;
                if (isBackEdge(e)) {
                    fas.push(e);
                } else if (!visited.has(e.w)) {
                    enter(e.w);
                }
            } else {
                frames.pop();
                stack.delete(frame.v);
            }
        }
    }

    graph.sources().forEach(dfs);
    graph.nodes().forEach(dfs);

    return fas;
}

function undo(graph: Graph<GraphLabel, NodeLabel, EdgeLabel>): void {
    graph.edges().forEach(e => {
        const label = graph.edge(e)!;
        if (label.reversed) {
            graph.removeEdge(e);

            const forwardName = label.forwardName;
            delete label.reversed;
            delete label.forwardName;
            graph.setEdge(e.w, e.v, label, forwardName);
        }
    });
}

function isReachedFromStartWithoutEdge(graph: Graph, node: string, ignoreEdge: Edge) {
    // reverse dfs from the given node to 'Start' without using edge e
    const sources = new Set(graph.sources());
    const localVisited = new Set<string>([node]);
    const stack = [node];

    while (stack.length > 0) {
        const v = stack.pop()!;
        if (sources.has(v)) {
            return true;
        }
        for (const e of graph.inEdges(v) ?? []) {
            // do not use ignored edge
            // do not visit the same node twice
            if (!(e.v === ignoreEdge.v && e.w === ignoreEdge.w)
                && !localVisited.has(e.v)) {
                localVisited.add(e.v);
                stack.push(e.v);
            }
        }
    }
    return false;
}
