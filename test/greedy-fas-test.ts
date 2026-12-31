import {alg, Graph} from "../lib/graph-lib";
import greedyFAS from "../lib/greedy-fas";
import {layout} from "../lib/layout";
import type {Edge} from "../lib/types";
import findCycles = alg.findCycles;

describe("greedyFAS", () => {
    let g: Graph;

    beforeEach(() => g = new Graph());

    it("returns the empty set for empty graphs", () => {
        expect(greedyFAS(g)).toEqual([]);
    });

    it("returns the empty set for single-node graphs", () => {
        g.setNode("a");
        expect(greedyFAS(g)).toEqual([]);
    });

    it("returns an empty set if the input graph is acyclic", () => {
        const g = new Graph();
        g.setEdge("a", "b");
        g.setEdge("b", "c");
        g.setEdge("b", "d");
        g.setEdge("a", "e");
        expect(greedyFAS(g)).toEqual([]);
    });

    it("returns a single edge with a simple cycle", () => {
        const g = new Graph();
        g.setEdge("a", "b");
        g.setEdge("b", "a");
        checkFAS(g, greedyFAS(g));
    });

    it("returns a single edge in a 4-node cycle", () => {
        const g = new Graph();
        g.setEdge("n1", "n2");
        g.setPath(["n2", "n3", "n4", "n5", "n2"]);
        g.setEdge("n3", "n5");
        g.setEdge("n4", "n2");
        g.setEdge("n4", "n6");
        checkFAS(g, greedyFAS(g));
    });

    it("returns two edges for two 4-node cycles", () => {
        const g = new Graph();
        g.setEdge("n1", "n2");
        g.setPath(["n2", "n3", "n4", "n5", "n2"]);
        g.setEdge("n3", "n5");
        g.setEdge("n4", "n2");
        g.setEdge("n4", "n6");
        g.setPath(["n6", "n7", "n8", "n9", "n6"]);
        g.setEdge("n7", "n9");
        g.setEdge("n8", "n6");
        g.setEdge("n8", "n10");
        checkFAS(g, greedyFAS(g));
    });

    it("works with arbitrarily weighted edges", () => {
        // Our algorithm should also work for graphs with multi-edges, a graph
        // where more than one edge can be pointing in the same direction between
        // the same pair of incident nodes. We try this by assigning weights to
        // our edges representing the number of edges from one node to the other.

        const g1 = new Graph();
        g1.setEdge("n1", "n2", 2);
        g1.setEdge("n2", "n1", 1);
        expect(greedyFAS(g1, weightFn(g1))).toEqual([{v: "n2", w: "n1"}]);

        const g2 = new Graph();
        g2.setEdge("n1", "n2", 1);
        g2.setEdge("n2", "n1", 2);
        expect(greedyFAS(g2, weightFn(g2))).toEqual([{v: "n1", w: "n2"}]);
    });

    it("works for multigraphs", () => {
        const g = new Graph({multigraph: true});
        g.setEdge("a", "b", 5, "foo");
        g.setEdge("b", "a", 2, "bar");
        g.setEdge("b", "a", 2, "baz");
        expect(greedyFAS(g, weightFn(g)).sort((a, b) => a.name!.localeCompare(b.name!))).toEqual([
            {v: "b", w: "a", name: "bar"},
            {v: "b", w: "a", name: "baz"}
        ]);
    });

    it("terminates and breaks cycles with fractional edge weights", () => {
        // Equal fractional weights previously landed in buckets[1.5] (undefined) and hung forever.
        const equalCycle = new Graph();
        equalCycle.setEdge("a", "b", 0.5);
        equalCycle.setEdge("b", "a", 0.5);
        checkFAS(equalCycle, greedyFAS(equalCycle, weightFn(equalCycle)));

        // Unequal fractional weights should still reverse the lighter edge regardless of insertion order.
        const unequalCycle = new Graph();
        unequalCycle.setEdge("n2", "n1", 0.1);
        unequalCycle.setEdge("n1", "n2", 0.4);
        expect(greedyFAS(unequalCycle, weightFn(unequalCycle))).toEqual([{v: "n2", w: "n1"}]);

        // IEEE-754 decimal sums (0.1 + 0.2 !== 0.3) should terminate cleanly and break all cycles.
        const ieeeCycle = new Graph();
        ieeeCycle.setEdge("a", "b", 0.1);
        ieeeCycle.setEdge("a", "c", 0.2);
        ieeeCycle.setEdge("b", "c", 0.1);
        ieeeCycle.setEdge("c", "a", 0.3);
        checkFAS(ieeeCycle, greedyFAS(ieeeCycle, weightFn(ieeeCycle)));

        // End-to-end layout with acyclicer: "greedy" and fractional weights must terminate.
        const layoutGraph = new Graph().setGraph({acyclicer: "greedy"}).setDefaultEdgeLabel(() => ({}));
        layoutGraph.setNode("a", {width: 50, height: 50});
        layoutGraph.setNode("b", {width: 50, height: 50});
        layoutGraph.setEdge("a", "b", {weight: 1.5});
        layoutGraph.setEdge("b", "a", {weight: 1.5});
        layout(layoutGraph);
        expect(Number.isFinite(layoutGraph.node("a").y)).toBe(true);
        expect(Number.isFinite(layoutGraph.node("b").y)).toBe(true);
    });
});

function checkFAS(g: Graph, fas: Edge[]) {
    const n = g.nodeCount();
    const m = g.edgeCount();
    fas.forEach(edge => g.removeEdge(edge.v, edge.w));
    expect(findCycles(g)).toEqual([]);
    // The more direct m/2 - n/6 fails for the simple cycle A <-> B, where one
    // edge must be reversed, but the performance bound implies that only 2/3rds
    // of an edge can be reversed. I'm using floors to acount for this.
    expect(fas.length).toBeLessThanOrEqual(Math.floor(m / 2) - Math.floor(n / 6));
}

function weightFn(g: Graph) {
    return (e: Edge) => g.edge(e);
}
