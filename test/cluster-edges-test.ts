import {Graph} from "../lib/graph-lib";
import {layout} from "../lib/layout";
import type {EdgeLabel, GraphLabel, NodeLabel, Point} from "../lib/types";

function expectOnBorder(p: Point, node: NodeLabel) {
    const dx = Math.abs(p.x - node.x!) - node.width / 2;
    const dy = Math.abs(p.y - node.y!) - node.height / 2;
    expect(Math.max(dx, dy)).toBeCloseTo(0);
}

describe("edges incident to compound nodes", () => {
    let g: Graph<GraphLabel, NodeLabel, EdgeLabel>;

    beforeEach(() => {
        g = new Graph<GraphLabel, NodeLabel, EdgeLabel>({compound: true, multigraph: true})
            .setGraph({})
            .setDefaultNodeLabel(() => ({width: 40, height: 20}))
            .setDefaultEdgeLabel(() => ({}));
    });

    it.each(["TB", "BT", "LR", "RL"] as const)("connects a child to its parent in %s", rankdir => {
        g.graph().rankdir = rankdir;
        g.setParent("child", "parent");
        g.setEdge("child", "parent");

        layout(g);

        const points = g.edge("child", "parent").points!;
        expectOnBorder(points[0]!, g.node("child"));
        expectOnBorder(points[points.length - 1]!, g.node("parent"));
        expect(g.parent("child")).toBe("parent");
        expect(g.nodeCount()).toBe(2);
    });

    it("routes edges to another cluster alongside edges to its children", () => {
        g.setParent("a", "top");
        for (const id of ["b", "c", "d"]) g.setParent(id, "bottom");
        g.setEdge("a", "b").setEdge("b", "c").setEdge("b", "d");
        g.setEdge("a", "bottom");

        layout(g);

        const cluster = g.node("bottom");
        const points = g.edge("a", "bottom").points!;
        expectOnBorder(points[0]!, g.node("a"));
        expectOnBorder(points[points.length - 1]!, cluster);
        expectOnBorder(g.edge("a", "b").points!.at(-1)!, g.node("b"));
        expect(g.edgeCount()).toBe(4);
    });

    it("keeps both ends and the names of parallel edges between clusters", () => {
        g.setParent("a", "left").setParent("b", "right");
        g.setNode("_endpointleft", {width: 30, height: 20});
        g.setEdge("left", "right", {}, "one");
        g.setEdge("left", "right", {}, "two");
        for (let i = 0; i < 2; i++) {
            layout(g);
            expect(g.node("_endpointleft").x).toBeDefined();
            expect(g.nodeCount()).toBe(5);
            for (const name of ["one", "two"]) {
                const points = g.edge("left", "right", name).points!;
                expectOnBorder(points[0]!, g.node("left"));
                expectOnBorder(points[points.length - 1]!, g.node("right"));
            }
        }
    });

    it("keeps centered labels on the visible route after clipping either end", () => {
        g.graph().ranker = "longest-path";
        g.setParent("a", "p").setParent("b", "q");
        g.setEdge("p", "q", {width: 24, height: 14, labelpos: "c"});
        g.setEdge("p", "y", {width: 24, height: 14, labelpos: "c"});

        layout(g);

        for (const e of g.edges()) {
            const {points, x, y} = g.edge(e);
            expect(points).toHaveLength(2);
            expect(x).toBeCloseTo((points![0]!.x + points![1]!.x) / 2);
            expect(y).toBeCloseTo((points![0]!.y + points![1]!.y) / 2);
        }
    });

    it("includes a moved label in the bounds when a cluster connects to its parent", () => {
        g.graph().rankdir = "LR";
        g.graph().ranker = "longest-path";
        g.setParent("a", "p").setParent("b", "q");
        g.setParent("p", "outer").setParent("q", "outer");
        g.setEdge("p", "outer", {width: 120, height: 20, labelpos: "c"});

        layout(g);

        const edge = g.edge("p", "outer");
        expectOnBorder(edge.points![0]!, g.node("p"));
        expectOnBorder(edge.points!.at(-1)!, g.node("outer"));
        expect(edge.x! + edge.width! / 2).toBeLessThanOrEqual(g.graph().width!);
    });

    it("routes through the parent border when adjacent ranks touch", () => {
        g.graph().ranksep = 0;
        g.setParent("a", "outer").setParent("b", "outer");
        g.setEdge("a", "outer").setEdge("outer", "b");

        layout(g);

        for (const e of g.edges()) {
            const points = g.edge(e).points!;
            expectOnBorder(points[0]!, g.node(e.v));
            expectOnBorder(points.at(-1)!, g.node(e.w));
            expect(points[0]).not.toEqual(points.at(-1));
        }
    });

    it("keeps a direction at both ends when several bends coincide", () => {
        g.graph().ranksep = 0;
        g.graph().ranker = "longest-path";
        g.setParent("a", "p").setParent("b", "q");
        g.setEdge("a", "p");

        layout(g);

        const points = g.edge("a", "p").points!;
        expect(points[0]).not.toEqual(points[1]);
        expect(points.at(-1)).not.toEqual(points.at(-2));
    });

    it("keeps opposite edges separate when undoing a cycle", () => {
        g.graph().rankdir = "RL";
        g.setParent("a", "p");
        g.setEdge("a", "p").setEdge("p", "a");

        layout(g);

        const incoming = g.edge("a", "p").points!;
        const outgoing = g.edge("p", "a").points!;
        expectOnBorder(incoming.at(-1)!, g.node("p"));
        expectOnBorder(outgoing[0]!, g.node("p"));
        expect(incoming.at(-1)!.y).not.toBeCloseTo(outgoing[0]!.y);
        expect(incoming.at(-1)!.y).toBeCloseTo(incoming.at(-2)!.y);
        expect(outgoing[0]!.y).toBeCloseTo(outgoing[1]!.y);
    });
});
