import {Graph} from "../../lib/graph-lib";
import {longestPath} from "../../lib/rank/util";
import {normalizeRanks} from "../../lib/util";

describe("rank/util", () => {
    describe("longestPath", () => {
        let g: Graph;

        beforeEach(() => {
            g = new Graph()
                .setDefaultNodeLabel(() => ({}))
                .setDefaultEdgeLabel(() => ({minlen: 1}));
        });

        it("can assign a rank to a single node graph", () => {
            g.setNode("a");
            longestPath(g);
            normalizeRanks(g);
            expect(g.node("a").rank).toBe(0);
        });

        it("can assign ranks to unconnected nodes", () => {
            g.setNode("a");
            g.setNode("b");
            longestPath(g);
            normalizeRanks(g);
            expect(g.node("a").rank).toBe(0);
            expect(g.node("b").rank).toBe(0);
        });

        it("can assign ranks to connected nodes", () => {
            g.setEdge("a", "b");
            longestPath(g);
            normalizeRanks(g);
            expect(g.node("a").rank).toBe(0);
            expect(g.node("b").rank).toBe(1);
        });

        it("can assign ranks for a diamond", () => {
            g.setPath(["a", "b", "d"]);
            g.setPath(["a", "c", "d"]);
            longestPath(g);
            normalizeRanks(g);
            expect(g.node("a").rank).toBe(0);
            expect(g.node("b").rank).toBe(1);
            expect(g.node("c").rank).toBe(1);
            expect(g.node("d").rank).toBe(2);
        });

        it("uses the minlen attribute on the edge", () => {
            g.setPath(["a", "b", "d"]);
            g.setEdge("a", "c");
            g.setEdge("c", "d", {minlen: 2});
            longestPath(g);
            normalizeRanks(g);
            expect(g.node("a").rank).toBe(0);
            // longest path biases towards the lowest rank it can assign
            expect(g.node("b").rank).toBe(2);
            expect(g.node("c").rank).toBe(1);
            expect(g.node("d").rank).toBe(3);
        });

        it("handles prototype property node ids without revisiting __proto__", () => {
            g.setPath(["toString", "constructor", "__proto__", "valueOf"]);
            g.setPath(["toString", "hasOwnProperty", "__proto__", "valueOf"]);

            const outEdgesSpy = jest.spyOn(g, "outEdges");
            longestPath(g);
            normalizeRanks(g);

            expect(g.node("toString").rank).toBe(0);
            expect(g.node("constructor").rank).toBe(1);
            expect(g.node("hasOwnProperty").rank).toBe(1);
            expect(g.node("__proto__").rank).toBe(2);
            expect(g.node("valueOf").rank).toBe(3);
            expect(outEdgesSpy.mock.calls.filter(([v]) => v === "__proto__")).toHaveLength(1);
        });

        it("does not overflow the call stack on a long chain", () => {
            const nodes = Array.from({length: 20000}, (_, i) => `n${i}`);
            g.setPath(nodes);
            longestPath(g);
            normalizeRanks(g);
            expect(nodes.map(v => g.node(v).rank)).toEqual(nodes.map((_, i) => i));
        });
    });
});
