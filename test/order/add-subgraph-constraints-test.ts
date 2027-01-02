import {Graph} from "../../lib/graph-lib";
import addSubgraphConstraints from "../../lib/order/add-subgraph-constraints";

describe("order/addSubgraphConstraints", () => {
    let graph: Graph;
    let constraintGraph: Graph;

    beforeEach(() => {
        graph = new Graph({compound: true});
        constraintGraph = new Graph();
    });

    it("does not change CG for a flat set of nodes", () => {
        const vs = ["a", "b", "c", "d"];
        vs.forEach(v => graph.setNode(v));
        addSubgraphConstraints(graph, constraintGraph, vs);
        expect(constraintGraph.nodeCount()).toBe(0);
        expect(constraintGraph.edgeCount()).toBe(0);
    });

    it("doesn't create a constraint for contiguous subgraph nodes", () => {
        const vs = ["a", "b", "c"];
        vs.forEach(v => graph.setParent(v, "sg"));
        addSubgraphConstraints(graph, constraintGraph, vs);
        expect(constraintGraph.nodeCount()).toBe(0);
        expect(constraintGraph.edgeCount()).toBe(0);
    });

    it("adds a constraint when the parents for adjacent nodes are different", () => {
        const vs = ["a", "b"];
        graph.setParent("a", "sg1");
        graph.setParent("b", "sg2");
        addSubgraphConstraints(graph, constraintGraph, vs);
        expect(constraintGraph.edges()).toEqual([{v: "sg1", w: "sg2"}]);
    });

    it("works for multiple levels", () => {
        const vs = ["a", "b", "c", "d", "e", "f", "g", "h"];
        vs.forEach(v => graph.setNode(v));
        graph.setParent("b", "sg2");
        graph.setParent("sg2", "sg1");
        graph.setParent("c", "sg1");
        graph.setParent("d", "sg3");
        graph.setParent("sg3", "sg1");
        graph.setParent("f", "sg4");
        graph.setParent("g", "sg5");
        graph.setParent("sg5", "sg4");
        addSubgraphConstraints(graph, constraintGraph, vs);
        expect(constraintGraph.edges().sort((a, b) => a.v.localeCompare(b.v))).toEqual([
            {v: "sg1", w: "sg4"},
            {v: "sg2", w: "sg3"}
        ]);
    });

    it("handles prototype property subgraph ids", () => {
        const vs = ["a", "b", "c", "d", "e"];
        vs.forEach(v => graph.setNode(v));
        graph.setParent("a", "constructor");
        graph.setParent("constructor", "toString");
        graph.setParent("b", "hasOwnProperty");
        graph.setParent("hasOwnProperty", "toString");
        graph.setParent("c", "valueOf");
        graph.setParent("valueOf", "__proto__");
        graph.setParent("d", "isPrototypeOf");
        graph.setParent("isPrototypeOf", "__proto__");
        addSubgraphConstraints(graph, constraintGraph, vs);
        expect(constraintGraph.edges().sort((a, b) => a.v.localeCompare(b.v))).toEqual([
            {v: "constructor", w: "hasOwnProperty"},
            {v: "toString", w: "__proto__"},
            {v: "valueOf", w: "isPrototypeOf"}
        ]);
    });

    it("preserves exact constraints for non-contiguous interleaved multi-level subgraphs", () => {
        // Tree: r1 -> m1 -> l1 (a), r1 -> m2 -> l2 (c, e), r2 -> m3 -> l3 (b, d)
        const vs = ["a", "b", "c", "d", "e"];
        vs.forEach(v => graph.setNode(v));
        graph.setParent("m1", "r1");
        graph.setParent("l1", "m1");
        graph.setParent("a", "l1");
        graph.setParent("m2", "r1");
        graph.setParent("l2", "m2");
        graph.setParent("c", "l2");
        graph.setParent("e", "l2");
        graph.setParent("m3", "r2");
        graph.setParent("l3", "m3");
        graph.setParent("b", "l3");
        graph.setParent("d", "l3");

        addSubgraphConstraints(graph, constraintGraph, vs);
        const edges = constraintGraph
            .edges()
            .sort((a, b) => a.v.localeCompare(b.v) || a.w.localeCompare(b.w));
        expect(edges).toEqual([
            {v: "m1", w: "m2"},
            {v: "r1", w: "r2"},
            {v: "r2", w: "r1"}
        ]);
    });
});
