import {Graph} from "../../lib/graph-lib";
import feasibleTree from "../../lib/rank/feasible-tree";

describe("feasibleTree", () => {
    it("creates a tree for a trivial input graph", () => {
        const g = new Graph()
            .setNode("a", {rank: 0})
            .setNode("b", {rank: 1})
            .setEdge("a", "b", {minlen: 1});

        const tree = feasibleTree(g);
        expect(g.node("b").rank).toBe(g.node("a").rank + 1);
        expect(tree.neighbors("a")).toEqual(["b"]);
    });

    it("correctly shortens slack by pulling a node up", () => {
        const g = new Graph()
            .setNode("a", {rank: 0})
            .setNode("b", {rank: 1})
            .setNode("c", {rank: 2})
            .setNode("d", {rank: 2})
            .setPath(["a", "b", "c"], {minlen: 1})
            .setEdge("a", "d", {minlen: 1});

        const tree = feasibleTree(g);
        expect(g.node("b").rank).toEqual(g.node("a").rank + 1);
        expect(g.node("c").rank).toEqual(g.node("b").rank + 1);
        expect(g.node("d").rank).toEqual(g.node("a").rank + 1);
        expect(tree.neighbors("a")?.sort()).toEqual(["b", "d"]);
        expect(tree.neighbors("b")?.sort()).toEqual(["a", "c"]);
        expect(tree.neighbors("c")).toEqual(["b"]);
        expect(tree.neighbors("d")).toEqual(["a"]);
    });

    it("correctly shortens slack by pulling a node down", () => {
        const g = new Graph()
            .setNode("a", {rank: 2})
            .setNode("b", {rank: 0})
            .setNode("c", {rank: 2})
            .setEdge("b", "a", {minlen: 1})
            .setEdge("b", "c", {minlen: 1});

        const tree = feasibleTree(g);
        expect(g.node("a").rank).toEqual(g.node("b").rank + 1);
        expect(g.node("c").rank).toEqual(g.node("b").rank + 1);
        expect(tree.neighbors("a")?.sort()).toEqual(["b"]);
        expect(tree.neighbors("b")?.sort()).toEqual(["a", "c"]);
        expect(tree.neighbors("c")?.sort()).toEqual(["b"]);
    });

    it("adds tight edges depth first, in order", () => {
        const g = new Graph()
            .setNode("a", {rank: 0})
            .setNode("b", {rank: 1})
            .setNode("c", {rank: 1})
            .setNode("d", {rank: 2})
            .setPath(["a", "b", "d"], {minlen: 1})
            .setPath(["a", "c", "d"], {minlen: 1});

        const tree = feasibleTree(g);
        expect(tree.edges()).toEqual([{v: "a", w: "b"}, {v: "b", w: "d"}, {v: "c", w: "d"}]);
    });

    it("does not overflow the call stack on a long chain", () => {
        const nodes = Array.from({length: 20000}, (_, i) => `n${i}`);
        const g = new Graph();
        nodes.forEach((v, rank) => g.setNode(v, {rank}));
        g.setPath(nodes, {minlen: 1});

        const tree = feasibleTree(g);
        expect(tree.nodes()).toEqual(nodes);
        expect(tree.edgeCount()).toBe(nodes.length - 1);
    });
});
