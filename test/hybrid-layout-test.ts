import {Graph} from "../lib/graph-lib";
import {layout} from "../lib/layout";
import type {EdgeLabel, GraphLabel, NodeLabel} from "../lib/types";

describe("hybrid layout", () => {
    it("forces vertical and horizontal directions and returns orthogonal routes", () => {
        const graph = createGraph();
        graph.setNode("top", {width: 40, height: 30});
        graph.setNode("bottom", {width: 40, height: 30});
        graph.setNode("left", {width: 40, height: 30});
        graph.setNode("right", {width: 40, height: 30});
        graph.setEdge("top", "bottom", {direction: "vertical"});
        graph.setEdge("left", "right", {direction: "horizontal"});

        layout(graph, {algorithm: "hybrid"});

        expect(graph.node("top").x).toBe(graph.node("bottom").x);
        expect(graph.node("bottom").y!).toBeGreaterThan(graph.node("top").y!);
        expect(graph.node("left").y).toBe(graph.node("right").y);
        expect(graph.node("right").x!).toBeGreaterThan(graph.node("left").x!);
        graph.edges().forEach(edge => {
            const points = graph.edge(edge).points!;
            expect(points.length).toBeGreaterThanOrEqual(2);
            for (let i = 1; i < points.length; i++) {
                expect(points[i]!.x === points[i - 1]!.x || points[i]!.y === points[i - 1]!.y).toBe(true);
            }
        });
        assertNoNodeOverlaps(graph);
    });

    it("combines auto hierarchical ranks with forced directions", () => {
        const graph = createGraph();
        graph.setNode("parent", {width: 40, height: 30});
        graph.setNode("child", {width: 40, height: 30});
        graph.setNode("peer", {width: 40, height: 30});
        graph.setEdge("parent", "child");
        graph.setEdge("parent", "peer");
        graph.setEdge("child", "peer", {direction: "horizontal"});

        layout(graph, {algorithm: "hybrid"});

        expect(graph.node("child").y!).toBeGreaterThan(graph.node("parent").y!);
        expect(graph.node("peer").x!).toBeGreaterThan(graph.node("child").x!);
        expect(graph.graph().width).toBeGreaterThan(0);
        expect(graph.graph().height).toBeGreaterThan(0);
        assertNoNodeOverlaps(graph);
    });

    it("rejects contradictory forced directions", () => {
        const graph = createGraph();
        graph.setNode("a", {width: 40, height: 30});
        graph.setNode("b", {width: 40, height: 30});
        graph.setEdge("a", "b", {direction: "vertical"});
        graph.setEdge("b", "a", {direction: "vertical"});

        expect(() => layout(graph, {algorithm: "hybrid"})).toThrow(/directed cycle/);
    });

    it("rejects forced direction that conflicts with hierarchical ranks", () => {
        const graph = createGraph();
        graph.setNode("parent", {width: 40, height: 30});
        graph.setNode("child", {width: 40, height: 30});
        graph.setEdge("parent", "child");
        graph.setEdge("child", "parent", {direction: "vertical"});

        expect(() => layout(graph, {algorithm: "hybrid"})).toThrow(/directed cycle/);
    });

    it.each(["TB", "BT", "LR", "RL"] as const)("respects hierarchical rank direction %s", rankdir => {
        const graph = createGraph().setGraph({rankdir});
        graph.setNode("parent", {width: 40, height: 30});
        graph.setNode("child", {width: 40, height: 30});
        graph.setEdge("parent", "child", {direction: "auto"});

        layout(graph, {algorithm: "hybrid"});

        const parent = graph.node("parent");
        const child = graph.node("child");
        if (rankdir === "TB") expect(child.y!).toBeGreaterThan(parent.y!);
        if (rankdir === "BT") expect(child.y!).toBeLessThan(parent.y!);
        if (rankdir === "LR") expect(child.x!).toBeGreaterThan(parent.x!);
        if (rankdir === "RL") expect(child.x!).toBeLessThan(parent.x!);
    });

    it("keeps the existing layered algorithm as the default", () => {
        const graph = createGraph();
        graph.setNode("a", {width: 40, height: 30});
        graph.setNode("b", {width: 40, height: 30});
        graph.setEdge("a", "b", {direction: "horizontal"});

        layout(graph);

        expect(graph.node("b").y!).toBeGreaterThan(graph.node("a").y!);
    });

    it("reports unsupported compound graphs instead of returning a partial layout", () => {
        const graph = new Graph<GraphLabel, NodeLabel, EdgeLabel>({compound: true})
            .setGraph({})
            .setDefaultEdgeLabel(() => ({}));
        graph.setNode("cluster", {width: 0, height: 0});
        graph.setNode("child", {width: 40, height: 30});
        graph.setParent("child", "cluster");

        expect(() => layout(graph, {algorithm: "hybrid"})).toThrow(/flat graphs only/);
    });

    it("handles forced edges from ranked nodes to nodes without auto edges", () => {
        const graph = createGraph().setGraph({rankdir: "LR"});
        graph.setNode("systemA", {width: 40, height: 30});
        graph.setNode("systemB", {width: 40, height: 30});
        graph.setNode("componentC", {width: 40, height: 30});
        graph.setEdge("systemA", "systemB", {direction: "auto"});
        graph.setEdge("systemB", "componentC", {direction: "vertical"});

        layout(graph, {algorithm: "hybrid"});

        expect(graph.node("systemB").x!).toBeGreaterThan(graph.node("systemA").x!);
        expect(graph.node("componentC").x).toBe(graph.node("systemB").x);
        expect(graph.node("componentC").y!).toBeGreaterThan(graph.node("systemB").y!);
        assertNoNodeOverlaps(graph);
    });

    it("routes offset auto edges perpendicularly out of node ports", () => {
        const graph = createGraph().setGraph({rankdir: "LR"});
        graph.setNode("a", {width: 40, height: 30});
        graph.setNode("b", {width: 40, height: 30});
        graph.setNode("c", {width: 40, height: 30});
        graph.setEdge("a", "b");
        graph.setEdge("a", "c");

        layout(graph, {algorithm: "hybrid"});

        const edge = graph.edges().find(e => graph.node(e.v).y !== graph.node(e.w).y)!;
        const points = graph.edge(edge).points!;
        expect(points.length).toBe(4);
        // First and last segments exit/enter horizontally rather than scraping along node borders.
        expect(points[0]!.y).toBe(points[1]!.y);
        expect(points[1]!.x).toBe(points[2]!.x);
        expect(points[2]!.y).toBe(points[3]!.y);
    });

    it("includes self-loop points inside graph bounds", () => {
        const graph = createGraph();
        graph.setNode("a", {width: 40, height: 30});
        graph.setEdge("a", "a");

        layout(graph, {algorithm: "hybrid"});

        const {width, height} = graph.graph();
        graph.edge("a", "a").points!.forEach(point => {
            expect(point.x).toBeGreaterThanOrEqual(0);
            expect(point.y).toBeGreaterThanOrEqual(0);
            expect(point.x).toBeLessThanOrEqual(width!);
            expect(point.y).toBeLessThanOrEqual(height!);
        });
    });

    it("rejects forced directions that align two nodes on both axes", () => {
        const graph = createGraph();
        graph.setNode("a", {width: 40, height: 30});
        graph.setNode("b", {width: 40, height: 30});
        graph.setEdge("a", "b", {direction: "vertical"}, "v");
        graph.setEdge("a", "b", {direction: "horizontal"}, "h");

        expect(() => layout(graph, {algorithm: "hybrid"})).toThrow(/align both axes/);
    });

    it("keeps forced horizontal pairs contiguous without interleaving other nodes", () => {
        const graph = createGraph().setGraph({rankdir: "TB"});
        graph.setNode("mgt", {width: 100, height: 60});
        graph.setNode("nic", {width: 100, height: 60});
        graph.setNode("clu", {width: 100, height: 60});
        graph.setNode("port", {width: 100, height: 60});
        graph.setNode("child", {width: 100, height: 60});

        graph.setEdge("mgt", "clu", {direction: "horizontal"});
        graph.setEdge("nic", "port", {direction: "horizontal"});
        graph.setEdge("nic", "child");
        graph.setEdge("clu", "child");

        layout(graph, {algorithm: "hybrid"});

        const assertClearHorizontalCorridor = (fromId: string, toId: string) => {
            const from = graph.node(fromId);
            const to = graph.node(toId);
            expect(from.y).toBe(to.y);
            expect(to.x!).toBeGreaterThan(from.x!);
            graph.nodes().forEach(id => {
                if (id === fromId || id === toId) return;
                const other = graph.node(id);
                const betweenX = other.x! > from.x! && other.x! < to.x!;
                const overlapsY = Math.abs(other.y! - from.y!) < other.height / 2;
                expect(betweenX && overlapsY).toBe(false);
            });
        };

        assertClearHorizontalCorridor("mgt", "clu");
        assertClearHorizontalCorridor("nic", "port");
        assertNoNodeOverlaps(graph);
    });
});

function createGraph(): Graph<GraphLabel, NodeLabel, EdgeLabel> {
    return new Graph<GraphLabel, NodeLabel, EdgeLabel>({multigraph: true})
        .setGraph({})
        .setDefaultEdgeLabel(() => ({}));
}

function assertNoNodeOverlaps(graph: Graph<GraphLabel, NodeLabel, EdgeLabel>): void {
    const nodes = graph.nodes();
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            const first = graph.node(nodes[i]!);
            const second = graph.node(nodes[j]!);
            const separatedX = Math.abs(first.x! - second.x!) >= (first.width + second.width) / 2;
            const separatedY = Math.abs(first.y! - second.y!) >= (first.height + second.height) / 2;
            expect(separatedX || separatedY).toBe(true);
        }
    }
}
