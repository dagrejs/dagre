import {Graph} from "../lib/graph-lib";
import {layout} from "../lib/layout";
import {longestPath} from "../lib/rank/util";

describe("layout", () => {
    let g: Graph;

    beforeEach(() => {
        g = new Graph({multigraph: true, compound: true})
            .setGraph({})
            .setDefaultEdgeLabel(() => ({}));
    });

    it("preserves outgoing edge order after reinserting an edge in a dynamic layout", () => {
        for (const v of ["a", "b", "c"]) {
            g.setNode(v, {width: 30, height: 30});
        }
        g.setEdge("a", "b").setEdge("a", "c");
        layout(g, {disableOptimalOrderHeuristic: true});
        const before = extractCoordinates(g);

        g.removeEdge("a", "b");
        g.setEdge("a", "b");
        layout(g, {disableOptimalOrderHeuristic: true});
        expect(extractCoordinates(g)).toEqual(before);

        layout(g, {disableOptimalOrderHeuristic: true, useDynamic: false});
        expect(g.node("b").x).toBe(before.c!.x);
        expect(g.node("c").x).toBe(before.b!.x);
    });

    it("can layout a single node", () => {
        g.setNode("a", {width: 50, height: 100});
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 50 / 2, y: 100 / 2}
        });
        expect(g.node("a").x).toBe(50 / 2);
        expect(g.node("a").y).toBe(100 / 2);
    });

    it("can layout two nodes on the same rank", () => {
        g.graph().nodesep = 200;
        g.setNode("a", {width: 50, height: 100});
        g.setNode("b", {width: 75, height: 200});
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 50 / 2, y: 200 / 2},
            b: {x: 50 + 200 + 75 / 2, y: 200 / 2}
        });
    });

    it("can layout two nodes connected by an edge", () => {
        g.graph().ranksep = 300;
        g.setNode("a", {width: 50, height: 100});
        g.setNode("b", {width: 75, height: 200});
        g.setEdge("a", "b");
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 75 / 2, y: 100 / 2},
            b: {x: 75 / 2, y: 100 + 300 + 200 / 2}
        });

        // We should not get x, y coordinates if the edge has no label
        expect(g.edge("a", "b")).not.toHaveProperty("x");
        expect(g.edge("a", "b")).not.toHaveProperty("y");
    });

    it("can layout an edge with a label", () => {
        g.graph().ranksep = 300;
        g.setNode("a", {width: 50, height: 100});
        g.setNode("b", {width: 75, height: 200});
        g.setEdge("a", "b", {width: 60, height: 70, labelpos: "c"});
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 75 / 2, y: 100 / 2},
            b: {x: 75 / 2, y: 100 + 150 + 70 + 150 + 200 / 2}
        });
        expect(g.edge("a", "b").x).toEqual(75 / 2);
        expect(g.edge("a", "b").y).toEqual(100 + 150 + 70 / 2);
    });

    describe("can layout an edge with a long label, with rankdir =", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            it(rankdir, () => {
                g.graph().nodesep = g.graph().edgesep = 10;
                g.graph().rankdir = rankdir;
                ["a", "b", "c", "d"].forEach(v => {
                    g.setNode(v, {width: 10, height: 10});
                });
                g.setEdge("a", "c", {width: 2000, height: 10, labelpos: "c"});
                g.setEdge("b", "d", {width: 1, height: 1});
                layout(g);

                let p1, p2;
                if (rankdir === "TB" || rankdir === "BT") {
                    p1 = g.edge("a", "c");
                    p2 = g.edge("b", "d");
                } else {
                    p1 = g.node("a");
                    p2 = g.node("c");
                }

                expect(Math.abs(p1.x - p2.x)).toBeGreaterThan(1000);
            });
        });
    });

    describe("can apply an offset, with rankdir =", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            it(rankdir, () => {
                g.graph().nodesep = g.graph().edgesep = 10;
                g.graph().rankdir = rankdir;
                ["a", "b", "c", "d"].forEach(v => {
                    g.setNode(v, {width: 10, height: 10});
                });
                g.setEdge("a", "b", {width: 10, height: 10, labelpos: "l", labeloffset: 1000});
                g.setEdge("c", "d", {width: 10, height: 10, labelpos: "r", labeloffset: 1000});
                layout(g);

                if (rankdir === "TB" || rankdir === "BT") {
                    expect(g.edge("a", "b").x - g.edge("a", "b").points[0].x).toBe(-1000 - 10 / 2);
                    expect(g.edge("c", "d").x - g.edge("c", "d").points[0].x).toBe(1000 + 10 / 2);
                } else {
                    expect(g.edge("a", "b").y - g.edge("a", "b").points[0].y).toBe(-1000 - 10 / 2);
                    expect(g.edge("c", "d").y - g.edge("c", "d").points[0].y).toBe(1000 + 10 / 2);
                }
            });
        });
    });

    it("can layout a long edge with a label", () => {
        g.graph().ranksep = 300;
        g.setNode("a", {width: 50, height: 100});
        g.setNode("b", {width: 75, height: 200});
        g.setEdge("a", "b", {width: 60, height: 70, minlen: 2, labelpos: "c"});
        layout(g);
        expect(g.edge("a", "b").x).toBe(75 / 2);
        expect(g.edge("a", "b").y).toBeGreaterThan(g.node("a").y);
        expect(g.edge("a", "b").y).toBeLessThan(g.node("b").y);
    });

    it("can layout out a short cycle", () => {
        g.graph().ranksep = 200;
        g.setNode("a", {width: 100, height: 100});
        g.setNode("b", {width: 100, height: 100});
        g.setEdge("a", "b", {weight: 2});
        g.setEdge("b", "a");
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 100 / 2, y: 100 / 2},
            b: {x: 100 / 2, y: 100 + 200 + 100 / 2}
        });
        // One arrow should point down, one up
        expect(g.edge("a", "b").points[1].y).toBeGreaterThan(g.edge("a", "b").points[0].y);
        expect(g.edge("b", "a").points[0].y).toBeGreaterThan(g.edge("b", "a").points[1].y);
    });

    it("adds rectangle intersects for edges", () => {
        g.graph().ranksep = 200;
        g.setNode("a", {width: 100, height: 100});
        g.setNode("b", {width: 100, height: 100});
        g.setEdge("a", "b");
        layout(g);
        const points = g.edge("a", "b").points;
        expect(points).toHaveLength(3);
        expect(points).toEqual([
            {x: 100 / 2, y: 100},           // intersect with bottom of a
            {x: 100 / 2, y: 100 + 200 / 2}, // point for edge label
            {x: 100 / 2, y: 100 + 200}      // intersect with top of b
        ]);
    });

    it("adds rectangle intersects for edges spanning multiple ranks", () => {
        g.graph().ranksep = 200;
        g.setNode("a", {width: 100, height: 100});
        g.setNode("b", {width: 100, height: 100});
        g.setEdge("a", "b", {minlen: 2});
        layout(g);
        const points = g.edge("a", "b").points;
        expect(points).toHaveLength(5);
        expect(points).toEqual([
            {x: 100 / 2, y: 100},           // intersect with bottom of a
            {x: 100 / 2, y: 100 + 200 / 2}, // bend #1
            {x: 100 / 2, y: 100 + 400 / 2}, // point for edge label
            {x: 100 / 2, y: 100 + 600 / 2}, // bend #2
            {x: 100 / 2, y: 100 + 800 / 2}  // intersect with top of b
        ]);
    });

    describe("adds rectangle intersects for zero-sized nodes", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            const sizes: [number, number][] = [[0, 40], [100, 0], [0, 0]];
            sizes.forEach(([width, height]) => {
                it(rankdir + " " + width + "x" + height, () => {
                    g.graph().rankdir = rankdir;
                    g.setNode("a", {width, height});
                    g.setNode("b", {width, height});
                    g.setEdge("a", "b");
                    layout(g);

                    const a = g.node("a");
                    const b = g.node("b");
                    const points = g.edge("a", "b").points;
                    const first = points[0];
                    const last = points[points.length - 1];
                    if (rankdir === "TB" || rankdir === "BT") {
                        const sign = rankdir === "TB" ? 1 : -1;
                        expect(first).toEqual({x: a.x, y: a.y + sign * height / 2});
                        expect(last).toEqual({x: b.x, y: b.y - sign * height / 2});
                    } else {
                        const sign = rankdir === "LR" ? 1 : -1;
                        expect(first).toEqual({x: a.x + sign * width / 2, y: a.y});
                        expect(last).toEqual({x: b.x - sign * width / 2, y: b.y});
                    }
                });
            });
        });
    });

    describe("can layout three parallel edges between two nodes", () => {
        ["TB", "LR"].forEach(rankdir => {
            it("in rankdir = " + rankdir, () => {
                g.graph().rankdir = rankdir;
                ["a", "b", "c", "d"].forEach(v => g.setNode(v, {width: 100, height: 40}));
                g.setEdge("a", "b", {}, "ab0");
                g.setEdge("a", "b", {}, "ab1");
                g.setEdge("a", "b", {}, "ab2");
                g.setEdge("a", "c");
                g.setEdge("b", "d");
                g.setEdge("c", "d");

                layout(g);

                g.nodes().forEach(v => {
                    expect(Number.isFinite(g.node(v).x)).toBe(true);
                    expect(Number.isFinite(g.node(v).y)).toBe(true);
                });
                g.edges().forEach(e => {
                    g.edge(e).points.forEach((point: { x: number, y: number }) => {
                        expect(Number.isFinite(point.x)).toBe(true);
                        expect(Number.isFinite(point.y)).toBe(true);
                    });
                });
            });
        });
    });

    describe("can layout a self loop", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            it("in rankdir = " + rankdir, () => {
                g.graph().edgesep = 75;
                g.graph().rankdir = rankdir;
                g.setNode("a", {width: 100, height: 100});
                g.setEdge("a", "a", {width: 50, height: 50});
                layout(g);
                const nodeA = g.node("a");
                const points = g.edge("a", "a").points as { x: number, y: number }[];
                expect(points).toHaveLength(7);
                points.forEach(point => {
                    if (rankdir !== "LR" && rankdir !== "RL") {
                        expect(point.x).toBeGreaterThan(nodeA.x);
                        expect(Math.abs(point.y - nodeA.y)).toBeLessThanOrEqual(nodeA.height / 2);
                    } else {
                        expect(point.y).toBeGreaterThan(nodeA.y);
                        expect(Math.abs(point.x - nodeA.x)).toBeLessThanOrEqual(nodeA.width / 2);
                    }
                });
            });
        });
    });

    it("can layout a graph with subgraphs", () => {
        // To be expanded, this primarily ensures nothing blows up for the moment.
        g.setNode("a", {width: 50, height: 50});
        g.setParent("a", "sg1");
        layout(g);
    });

    it("minimizes the height of subgraphs", () => {
        ["a", "b", "c", "d", "x", "y"].forEach(v => {
            g.setNode(v, {width: 50, height: 50});
        });
        g.setPath(["a", "b", "c", "d"]);
        g.setEdge("a", "x", {weight: 100});
        g.setEdge("y", "d", {weight: 100});
        g.setParent("x", "sg");
        g.setParent("y", "sg");

        // We did not set up an edge (x, y), and we set up high-weight edges from
        // outside of the subgraph to nodes in the subgraph. This is to try to
        // force nodes x and y to be on different ranks, which we want our ranker
        // to avoid.
        layout(g);
        expect(g.node("x").y).toBe(g.node("y").y);
    });

    it("minimizes separation between nodes not adjacent to subgraphs", () => {
        ["a", "b", "c"].forEach(v => {
            g.setNode(v, {width: 50, height: 50});
        });
        g.setPath(["a", "b", "c"]);
        g.setNode("sg", {});
        g.setParent("c", "sg");
        layout(g);
        expect(g.node("b").y - g.node("a").y).toBe(100);
    });

    it("can layout subgraphs with different rankdirs", () => {
        g.setNode("a", {width: 50, height: 50});
        g.setNode("sg", {});
        g.setParent("a", "sg");

        function check() {
            expect(g.node("sg").width).toBeGreaterThan(50);
            expect(g.node("sg").height).toBeGreaterThan(50);
            expect(g.node("sg").x).toBeGreaterThan(50 / 2);
            expect(g.node("sg").y).toBeGreaterThan(50 / 2);
        }

        ["tb", "bt", "lr", "rl"].forEach(rankdir => {
            g.graph().rankdir = rankdir;
            layout(g);
            check();
        });
    });

    describe("edge routes inside a cluster with its own direction", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            it.each([undefined, "internal"])(rankdir + " with edge name %s", name => {
                g.setNode("sg", {rankdir});
                g.setNode("a", {width: 100, height: 40});
                g.setNode("b", {width: 100, height: 40});
                g.setParent("a", "sg");
                g.setParent("b", "sg");
                g.setEdge("a", "b", {width: 30, height: 10, labelpos: "c"}, name);
                g.setNode("outside", {width: 200, height: 80});
                layout(g);

                const edge = g.edge("a", "b", name);
                expect(edge.points).toHaveLength(3);
                for (const point of edge.points) {
                    expect(Number.isFinite(point.x)).toBe(true);
                    expect(Number.isFinite(point.y)).toBe(true);
                }
                const first = edge.points[0];
                const last = edge.points[edge.points.length - 1];
                const a = g.node("a");
                const b = g.node("b");
                if (rankdir === "LR" || rankdir === "RL") {
                    const sign = rankdir === "LR" ? 1 : -1;
                    expect(first).toEqual({x: a.x + sign * a.width / 2, y: a.y});
                    expect(last).toEqual({x: b.x - sign * b.width / 2, y: b.y});
                } else {
                    const sign = rankdir === "TB" ? 1 : -1;
                    expect(first).toEqual({x: a.x, y: a.y + sign * a.height / 2});
                    expect(last).toEqual({x: b.x, y: b.y - sign * b.height / 2});
                }
                expect(edge.x).toBe((a.x + b.x) / 2);
                expect(edge.y).toBe((a.y + b.y) / 2);
            });
        });
    });

    it.each(["incoming", "outgoing"])("preserves an existing %s edge beside a cluster's proxy", direction => {
        g.setNode("sg", {rankdir: "LR"});
        g.setNode("child", {width: 50, height: 50});
        g.setNode("outside", {width: 50, height: 50});
        g.setParent("child", "sg");
        const directLabel = {width: 30, height: 20, label: "direct"};
        const direct = direction === "outgoing" ? {v: "sg", w: "outside"} : {v: "outside", w: "sg"};
        const child = direction === "outgoing" ? {v: "child", w: "outside"} : {v: "outside", w: "child"};
        g.setEdge(direct, directLabel);
        g.setEdge(child, {label: "child"});

        layout(g);

        expect(g.edgeCount()).toBe(2);
        expect(g.edge(direct)).toBe(directLabel);
        expect(g.edge(direct).points.length).toBeGreaterThanOrEqual(2);
        expect(g.edge(child).label).toBe("child");
    });

    it("preserves parallel and self-loop routes in a directed cluster", () => {
        g.setNode("sg", {rankdir: "LR"});
        for (const v of ["a", "b"]) {
            g.setNode(v, {width: 100, height: 40});
            g.setParent(v, "sg");
        }
        g.setEdge("a", "b", {}, "first");
        g.setEdge("a", "b", {}, "second");
        g.setEdge("a", "a", {}, "loop");
        layout(g);

        expect(g.edgeCount()).toBe(3);
        for (const e of g.edges()) {
            const points = g.edge(e).points;
            expect(points.length).toBeGreaterThanOrEqual(3);
            for (const point of points) {
                expect(Number.isFinite(point.x)).toBe(true);
                expect(Number.isFinite(point.y)).toBe(true);
            }
        }
        expect(g.edge("a", "b", "first").points).not.toEqual(g.edge("a", "b", "second").points);
    });

    it("adds dimensions to the graph", () => {
        g.setNode("a", {width: 100, height: 50});
        layout(g);
        expect(g.graph().width).toBe(100);
        expect(g.graph().height).toBe(50);
    });

    describe("ensures all coordinates are in the bounding box for the graph", () => {
        ["TB", "BT", "LR", "RL"].forEach(rankdir => {
            describe(rankdir, () => {
                beforeEach(() => {
                    g.graph().rankdir = rankdir;
                });

                it("node", () => {
                    g.setNode("a", {width: 100, height: 200});
                    layout(g);
                    expect(g.node("a").x).toBe(100 / 2);
                    expect(g.node("a").y).toBe(200 / 2);
                });

                it("edge, labelpos = l", () => {
                    g.setNode("a", {width: 100, height: 100});
                    g.setNode("b", {width: 100, height: 100});
                    g.setEdge("a", "b", {
                        width: 1000, height: 2000, labelpos: "l", labeloffset: 0
                    });
                    layout(g);
                    if (rankdir === "TB" || rankdir === "BT") {
                        expect(g.edge("a", "b").x).toBe(1000 / 2);
                    } else {
                        expect(g.edge("a", "b").y).toBe(2000 / 2);
                    }
                });
            });
        });
    });

    it("treats attributes with case-insensitivity", () => {
        g.graph().nodeSep = 200; // note the capital S
        g.setNode("a", {width: 50, height: 100});
        g.setNode("b", {width: 75, height: 200});
        layout(g);
        expect(extractCoordinates(g)).toEqual({
            a: {x: 50 / 2, y: 200 / 2},
            b: {x: 50 + 200 + 75 / 2, y: 200 / 2}
        });
    });

    describe("dynamic layout state", () => {
        const graphPairs: Array<[[string, string][], [string, string][]]> = [
            [
                [["b", "a"]],
                [["a", "c"], ["a", "b"], ["c", "b"]]
            ],
            [
                [["a", "c"], ["a", "b"], ["c", "b"]],
                [["b", "a"]]
            ]
        ];

        it.each(graphPairs)("does not share state between unrelated graphs", (firstEdges, secondEdges) => {
            layout(createGraph(firstEdges));
            expect(() => layout(createGraph(secondEdges))).not.toThrow();
        });

        it("produces stable positions when laying out the same graph repeatedly", () => {
            const graph = createGraph([["a", "c"], ["a", "b"], ["c", "b"]]);

            layout(graph);
            const firstCoordinates = extractCoordinates(graph);
            layout(graph);
            expect(extractCoordinates(graph)).toEqual(firstCoordinates);
            layout(graph);
            expect(extractCoordinates(graph)).toEqual(firstCoordinates);
        });

        it("keeps state isolated when graph layouts are interleaved", () => {
            const first = createGraph([["b", "a"]]);
            const second = createGraph([["a", "c"], ["a", "b"], ["c", "b"]]);

            layout(first);
            layout(second);
            expect(() => layout(first)).not.toThrow();
            expect(() => layout(second)).not.toThrow();
        });

        it("can disable dynamic layout", () => {
            const graph = createGraph([["a", "c"], ["a", "b"], ["c", "b"]]);

            expect(() => layout(graph, {useDynamic: false})).not.toThrow();
        });
    });

    describe("prototype property node ids", () => {
        const protoIds = ["toString", "constructor", "hasOwnProperty", "__proto__"];

        it("lays out graphs with prototype property node ids and cycles", () => {
            const cg = new Graph({compound: true, multigraph: true})
                .setGraph({})
                .setDefaultEdgeLabel(() => ({}));
            for (const id of protoIds) {
                cg.setNode(id, {width: 50, height: 50});
            }
            cg.setEdge("toString", "constructor");
            cg.setEdge("constructor", "__proto__");
            cg.setEdge("__proto__", "hasOwnProperty");
            cg.setEdge("hasOwnProperty", "toString");

            layout(cg);
            layout(cg);

            for (const id of protoIds) {
                const node = cg.node(id);
                expect(Number.isFinite(node.x)).toBe(true);
                expect(Number.isFinite(node.y)).toBe(true);
            }
        });

        it("lays out compound graphs with prototype property subgraph ids", () => {
            const cg = new Graph({compound: true, multigraph: true})
                .setGraph({})
                .setDefaultEdgeLabel(() => ({}));
            cg.setNode("toString", {});
            cg.setNode("__proto__", {});
            cg.setNode("constructor", {width: 50, height: 50});
            cg.setNode("hasOwnProperty", {width: 50, height: 50});
            cg.setNode("valueOf", {width: 50, height: 50});
            cg.setParent("constructor", "toString");
            cg.setParent("hasOwnProperty", "__proto__");
            cg.setEdge("constructor", "hasOwnProperty", {minlen: 2});
            cg.setEdge("hasOwnProperty", "valueOf");

            layout(cg);

            for (const id of ["toString", "__proto__", "constructor", "hasOwnProperty", "valueOf"]) {
                const node = cg.node(id);
                expect(Number.isFinite(node.x)).toBe(true);
                expect(Number.isFinite(node.y)).toBe(true);
            }
        });

        it("ignores __PROTO__ attribute keys when canonicalizing labels", () => {
            const gWithProtoAttr = new Graph()
                .setGraph({})
                .setDefaultEdgeLabel(() => ({}));
            gWithProtoAttr.setNode("a", {__PROTO__: {width: 999, height: 999}});

            layout(gWithProtoAttr);

            expect(gWithProtoAttr.node("a").x).toBe(0);
            expect(gWithProtoAttr.node("a").y).toBe(0);
        });
    });

    describe.each(["TB", "BT", "LR", "RL"])("tree sibling ordering (%s)", rankdir => {
        it.each(["a", "b"])("keeps the same tie direction below %s", parent => {
            const tree = new Graph().setGraph({rankdir}).setDefaultEdgeLabel(() => ({}));
            const edges = [
                ["root", "b"], ["root", "a"],
                [parent, "b2"], [parent, "b1"],
                ["b1", "x2"], ["b1", "x1"]
            ];
            edges.forEach(([v, w]) => tree.setEdge(v!, w!));
            tree.nodes().forEach(v => tree.setNode(v, {width: 50, height: 50}));

            layout(tree);

            const axis = rankdir === "TB" || rankdir === "BT" ? "x" : "y";
            for (const siblings of [["a", "b"], ["b1", "b2"], ["x1", "x2"]]) {
                const ordered = [...siblings].sort((v, w) => tree.node(v)[axis] - tree.node(w)[axis]);
                expect(ordered).toEqual(siblings);
            }
        });
    });

    describe("deeply nested compound clusters", () => {
        function buildNestedChain(depth: number, prefix = "c", graphAttrs: Record<string, unknown> = {}): Graph {
            const cg = new Graph({compound: true, multigraph: true})
                .setGraph(graphAttrs)
                .setDefaultEdgeLabel(() => ({}));
            for (let i = 0; i < depth; i++) {
                const id = `${prefix}${i}`;
                cg.setNode(id, {width: 10, height: 10});
                if (i > 0) {
                    cg.setParent(id, `${prefix}${i - 1}`);
                }
            }
            return cg;
        }

        it("lays out 160 nested clusters without cubic blowup and preserves exact bounds", () => {
            const depth = 160;
            const cg = buildNestedChain(depth);
            const t0 = performance.now();
            layout(cg);
            const elapsed = performance.now() - t0;

            expect(elapsed).toBeLessThan(1000);
            expect(cg.graph().width).toBe(6400);
            expect(cg.graph().height).toBe(7960);

            for (let i = 0; i < depth; i++) {
                const n = cg.node(`c${i}`);
                expect(Number.isFinite(n.x)).toBe(true);
                expect(Number.isFinite(n.y)).toBe(true);
                if (i > 0) {
                    const parent = cg.node(`c${i - 1}`);
                    expect(parent.width).toBeGreaterThan(n.width);
                    expect(parent.height).toBeGreaterThan(n.height);
                    expect(parent.x - parent.width / 2).toBeLessThanOrEqual(n.x - n.width / 2);
                    expect(parent.x + parent.width / 2).toBeGreaterThanOrEqual(n.x + n.width / 2);
                    expect(parent.y - parent.height / 2).toBeLessThanOrEqual(n.y - n.height / 2);
                    expect(parent.y + parent.height / 2).toBeGreaterThanOrEqual(n.y + n.height / 2);
                }
            }
        });

        it("scales linearly for 500 nested clusters", () => {
            const depth = 500;
            const cg = buildNestedChain(depth);
            const t0 = performance.now();
            layout(cg);
            const elapsed = performance.now() - t0;

            expect(elapsed).toBeLessThan(1000);
            expect(cg.graph().width).toBe(20000);
            expect(cg.graph().height).toBe(24960);
            expect(cg.node("c0").width).toBeGreaterThan(cg.node("c499").width);
            expect(cg.node("c0").height).toBeGreaterThan(cg.node("c499").height);
        });

        describe.each(["TB", "BT", "LR", "RL"])("preserves wrapper spacing for rankdir = %s", rankdir => {
            it("matches exact edgesep and ranksep increments with margins", () => {
                const edgesep = 12;
                const ranksep = 36;
                const marginx = 7;
                const marginy = 11;
                const cg = buildNestedChain(6, "c", {rankdir, edgesep, ranksep, marginx, marginy});
                cg.setNode("leaf", {width: 40, height: 24});
                cg.setParent("leaf", "c5");
                layout(cg);

                const isHorizontal = rankdir === "LR" || rankdir === "RL";
                const dw = isHorizontal ? ranksep : 2 * edgesep;
                const dh = isHorizontal ? 2 * edgesep : ranksep;

                for (let i = 0; i < 5; i++) {
                    const outer = cg.node(`c${i}`);
                    const inner = cg.node(`c${i + 1}`);
                    expect(outer.width - inner.width).toBe(dw);
                    expect(outer.height - inner.height).toBe(dh);
                    expect(outer.x).toBe(inner.x);
                    expect(outer.y).toBe(inner.y);
                }
                const root = cg.node("c0");
                expect(cg.graph().width).toBe(root.width + 2 * marginx);
                expect(cg.graph().height).toBe(root.height + 2 * marginy);
            });
        });

        it("preserves inner edges, labels, cycles, self-edges, and dynamic re-layout inside deep wrappers", () => {
            const cg = buildNestedChain(60);
            cg.setNode("a", {width: 40, height: 20});
            cg.setNode("b", {width: 50, height: 30});
            cg.setParent("a", "c59");
            cg.setParent("b", "c59");
            cg.setEdge("a", "b", {width: 30, height: 12, labelpos: "c"});
            cg.setEdge("b", "a");
            cg.setEdge("a", "a");

            layout(cg);
            const firstPass = extractCoordinates(cg);

            for (const e of cg.edges()) {
                const edge = cg.edge(e);
                expect(edge.points.length).toBeGreaterThan(0);
                for (const p of edge.points) {
                    expect(Number.isFinite(p.x)).toBe(true);
                    expect(Number.isFinite(p.y)).toBe(true);
                }
            }
            const ab = cg.edge("a", "b");
            expect(Number.isFinite(ab.x)).toBe(true);
            expect(Number.isFinite(ab.y)).toBe(true);

            // Second dynamic layout should remain stable
            layout(cg);
            expect(extractCoordinates(cg)).toEqual(firstPass);
        });

        it("lays out side-by-side deep wrapper chains quickly without overlap", () => {
            const cg = new Graph({compound: true, multigraph: true})
                .setGraph({})
                .setDefaultEdgeLabel(() => ({}));
            for (const prefix of ["a", "b"]) {
                for (let i = 0; i < 160; i++) {
                    const id = `${prefix}${i}`;
                    cg.setNode(id, {});
                    if (i > 0) cg.setParent(id, `${prefix}${i - 1}`);
                }
                cg.setNode(`${prefix}_n1`, {width: 40, height: 20});
                cg.setNode(`${prefix}_n2`, {width: 40, height: 20});
                cg.setParent(`${prefix}_n1`, `${prefix}159`);
                cg.setParent(`${prefix}_n2`, `${prefix}159`);
                cg.setEdge(`${prefix}_n1`, `${prefix}_n2`);
            }

            const t0 = performance.now();
            layout(cg);
            const elapsed = performance.now() - t0;

            expect(elapsed).toBeLessThan(1000);
            const a0 = cg.node("a0");
            const b0 = cg.node("b0");
            expect(a0.rank).toBeUndefined();
            expect(a0.order).toBeUndefined();
            expect(b0.rank).toBeUndefined();
            expect(b0.order).toBeUndefined();
            expect(a0.x + a0.width / 2).toBeLessThan(b0.x - b0.width / 2);

            for (const prefix of ["a", "b"]) {
                const outer = cg.node(`${prefix}0`);
                const leaf = cg.node(`${prefix}_n1`);
                expect(leaf.x - leaf.width / 2).toBeGreaterThanOrEqual(outer.x - outer.width / 2);
                expect(leaf.x + leaf.width / 2).toBeLessThanOrEqual(outer.x + outer.width / 2);
                expect(leaf.y - leaf.height / 2).toBeGreaterThanOrEqual(outer.y - outer.height / 2);
                expect(leaf.y + leaf.height / 2).toBeLessThanOrEqual(outer.y + outer.height / 2);
                const edge = cg.edge(`${prefix}_n1`, `${prefix}_n2`);
                expect(edge.points.length).toBeGreaterThan(0);
                for (const p of edge.points) {
                    expect(Number.isFinite(p.x)).toBe(true);
                    expect(Number.isFinite(p.y)).toBe(true);
                }
            }

            // Re-running layout dynamically on the same graph must stay fast and stable
            const firstCoords = extractCoordinates(cg);
            const firstWidth = cg.graph().width;
            const firstHeight = cg.graph().height;
            const t1 = performance.now();
            layout(cg);
            const elapsed2 = performance.now() - t1;
            expect(elapsed2).toBeLessThan(1000);
            expect(cg.graph().width).toBe(firstWidth);
            expect(cg.graph().height).toBe(firstHeight);
            expect(extractCoordinates(cg)).toEqual(firstCoords);
        });

        it("skips wrapper optimizations for custom ranker functions and preserves ranker 'none'", () => {
            let calledWithNodes = 0;
            const customRanker = (rankGraph: Graph) => {
                calledWithNodes = rankGraph.nodeCount();
                longestPath(rankGraph);
            };
            const cg = buildNestedChain(6, "c", {ranker: customRanker});
            cg.setNode("a", {width: 40, height: 20});
            cg.setNode("b", {width: 40, height: 20});
            cg.setParent("a", "c5");
            cg.setParent("b", "c5");
            cg.setEdge("a", "b");

            layout(cg);

            // All 6 clusters kept their border nodes (not collapsed), so > 12 nodes were passed to customRanker
            expect(calledWithNodes).toBeGreaterThan(12);
            expect(cg.node("a").y).toBeLessThan(cg.node("b").y);
            expect(Number.isFinite(cg.node("c0").x)).toBe(true);
            expect(Number.isFinite(cg.node("c0").y)).toBe(true);

            // Non-compound graph with ranker: "none" preserves manual ranks cleanly
            const flat = new Graph()
                .setGraph({ranker: "none"})
                .setDefaultEdgeLabel(() => ({}));
            flat.setNode("a", {width: 40, height: 20, rank: 0});
            flat.setNode("b", {width: 40, height: 20, rank: 2});
            flat.setEdge("a", "b");
            layout(flat);
            expect(flat.node("a").y).toBeLessThan(flat.node("b").y);
        });

        it("lays out deeply nested clusters with crossing edges quickly", () => {
            const cg = buildNestedChain(40);
            cg.setNode("inner", {width: 40, height: 20});
            cg.setParent("inner", "c39");
            cg.setNode("outside", {width: 40, height: 20});
            cg.setEdge("outside", "inner");

            const t0 = performance.now();
            layout(cg);
            const elapsed = performance.now() - t0;

            expect(elapsed).toBeLessThan(1000);
            const outer = cg.node("c0");
            const inner = cg.node("inner");
            expect(inner.x - inner.width / 2).toBeGreaterThanOrEqual(outer.x - outer.width / 2);
            expect(inner.x + inner.width / 2).toBeLessThanOrEqual(outer.x + outer.width / 2);
            expect(inner.y - inner.height / 2).toBeGreaterThanOrEqual(outer.y - outer.height / 2);
            expect(inner.y + inner.height / 2).toBeLessThanOrEqual(outer.y + outer.height / 2);
            const edge = cg.edge("outside", "inner");
            expect(edge.points.length).toBeGreaterThan(0);
            for (const p of edge.points) {
                expect(Number.isFinite(p.x)).toBe(true);
                expect(Number.isFinite(p.y)).toBe(true);
            }
        });
    });
});

function createGraph(edges: [string, string][]): Graph {
    const graph = new Graph()
        .setGraph({})
        .setDefaultEdgeLabel(() => ({}));
    edges.forEach(([v, w]) => {
        graph.setNode(v, {width: 100, height: 100});
        graph.setNode(w, {width: 100, height: 100});
        graph.setEdge(v, w);
    });
    return graph;
}

function extractCoordinates(g: Graph) {
    const nodes = g.nodes();
    return nodes.reduce((acc: { [key: string]: { x: number, y: number } }, v) => {
        const node = g.node(v);
        acc[v] = {x: node.x, y: node.y};
        return acc;
    }, {});
}
