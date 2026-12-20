import {alg, Graph} from "../lib/graph-lib";
import greedyFAS from "../lib/greedy-fas";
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

    it("breaks cycles that contain zero-weight edges", () => {
        const g1 = new Graph();
        g1.setEdge("a", "b", 1);
        g1.setEdge("b", "a", 0);
        const fas1 = greedyFAS(g1, weightFn(g1));
        expect(fas1).toHaveLength(1);
        g1.removeEdge(fas1[0]!.v, fas1[0]!.w);
        expect(findCycles(g1)).toEqual([]);

        const g2 = new Graph();
        g2.setEdge("a", "b", 0);
        g2.setEdge("b", "a", 0);
        const fas2 = greedyFAS(g2, weightFn(g2));
        expect(fas2).toHaveLength(1);
        g2.removeEdge(fas2[0]!.v, fas2[0]!.w);
        expect(findCycles(g2)).toEqual([]);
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
