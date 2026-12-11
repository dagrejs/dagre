import {alg, Edge, Graph} from "../lib/graph-lib";
import * as acyclic from "../lib/acyclic";
import findCycles = alg.findCycles;

describe("acyclic", () => {
    const ACYCLICERS = [
        "greedy",
        "dfs",
        "unknown-should-still-work"
    ];
    let g: Graph;

    beforeEach(() => {
        g = new Graph({multigraph: true})
            .setDefaultEdgeLabel(() => ({minlen: 1, weight: 1}));
    });

    ACYCLICERS.forEach(acyclicer => {
        describe(acyclicer, () => {
            beforeEach(() => {
                g.setGraph({acyclicer: acyclicer});
            });

            describe("run", () => {
                it("does not change an already acyclic graph", () => {
                    g.setPath(["a", "b", "d"]);
                    g.setPath(["a", "c", "d"]);
                    acyclic.run(g);
                    const results = g.edges().map(stripLabel);
                    expect(results.sort(sortEdges)).toEqual([
                        {v: "a", w: "b"},
                        {v: "a", w: "c"},
                        {v: "b", w: "d"},
                        {v: "c", w: "d"}
                    ]);
                });

                it("breaks cycles in the input graph", () => {
                    g.setPath(["a", "b", "c", "d", "a"]);
                    acyclic.run(g);
                    expect(findCycles(g)).toEqual([]);
                });

                it("breaks cycles with prototype property node ids", () => {
                    g.setPath(["__proto__", "toString", "constructor", "__proto__"]);
                    acyclic.run(g);
                    expect(findCycles(g)).toEqual([]);
                });

                it("does not stack overflow on a self-loop on __proto__", () => {
                    g.setEdge("__proto__", "__proto__");
                    expect(() => acyclic.run(g)).not.toThrow();
                });

                it("creates a multi-edge where necessary", () => {
                    g.setPath(["a", "b", "a"]);
                    acyclic.run(g);
                    expect(findCycles(g)).toEqual([]);
                    if (g.hasEdge("a", "b")) {
                        expect(g.outEdges("a", "b")).toHaveLength(2);
                    } else {
                        expect(g.outEdges("b", "a")).toHaveLength(2);
                    }
                    expect(g.edgeCount()).toBe(2);
                });
            });

            describe("undo", () => {
                it("does not change edges where the original graph was acyclic", () => {
                    g.setEdge("a", "b", {minlen: 2, weight: 3});
                    acyclic.run(g);
                    acyclic.undo(g);
                    expect(g.edge("a", "b")).toEqual({minlen: 2, weight: 3});
                    expect(g.edges()).toHaveLength(1);
                });

                it("can restore previosuly reversed edges", () => {
                    g.setEdge("a", "b", {minlen: 2, weight: 3});
                    g.setEdge("b", "a", {minlen: 3, weight: 4});
                    acyclic.run(g);
                    acyclic.undo(g);
                    expect(g.edge("a", "b")).toEqual({minlen: 2, weight: 3});
                    expect(g.edge("b", "a")).toEqual({minlen: 3, weight: 4});
                    expect(g.edges()).toHaveLength(2);
                });
            });
        });
    });

    describe("greedy-specific functionality", () => {
        it("prefers to break cycles at low-weight edges", () => {
            g.setGraph({acyclicer: "greedy"});
            g.setDefaultEdgeLabel(() => ({minlen: 1, weight: 2}));
            g.setPath(["a", "b", "c", "d", "a"]);
            g.setEdge("c", "d", {weight: 1});
            acyclic.run(g);
            expect(findCycles(g)).toEqual([]);
            expect(g.hasEdge("c", "d")).toBe(false);
        });
    });

    describe("dfs-specific functionality", () => {
        const nodes = Array.from({length: 20000}, (_, i) => `n${i}`);

        beforeEach(() => {
            g.setGraph({});
        });

        it("walks out-edges depth first, in order", () => {
            g.setPath(["a", "b", "c", "b"]);
            g.setEdge("a", "c");
            acyclic.run(g);
            // "c" is reached through "b" first, so "c" -> "b" is the edge that goes back.
            expect(g.hasEdge("c", "b")).toBe(false);
            expect(g.outEdges("b", "c")).toHaveLength(2);
        });

        it("does not overflow the call stack on a long cycle", () => {
            g.setPath([...nodes, "n0"]);
            acyclic.run(g);
            expect(g.hasEdge("n19999", "n0")).toBe(false);
            expect(g.outEdges("n0", "n19999")).toHaveLength(1);
        });

        it("does not overflow the call stack on a long chain with an old graph", () => {
            const oldGraph = new Graph();
            nodes.forEach((v, rank) => oldGraph.setNode(v, {rank}));
            // "start" leads to the end of the chain, so "n19999" -> "n19998" is
            // checked by walking the whole chain back to "n0".
            g.setEdge("start", "n19999");
            g.setPath(nodes);
            g.setEdge("n19999", "n19998");
            acyclic.run(g, oldGraph);
            expect(g.hasEdge("n19999", "n19998")).toBe(false);
            expect(g.outEdges("n19998", "n19999")).toHaveLength(2);
        });
    });
});

function stripLabel(edge: Edge & { label?: string }) {
    const c = Object.assign({}, edge);
    delete c.label;
    return c;
}

function sortEdges(a: Edge, b: Edge) {
    if (a.name && b.name) {
        return a.name.localeCompare(b.name);
    }

    const order = a.v.localeCompare(b.v);
    if (order != 0) {
        return order;
    }

    return a.w.localeCompare(b.w);
}
