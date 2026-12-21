import {Graph} from "../../lib/graph-lib";
import order from "../../lib/order";
import crossCount from "../../lib/order/cross-count";
import {buildLayerMatrix} from "../../lib/util";

describe("order", () => {
    let g: Graph;

    beforeEach(() => {
        g = new Graph()
            .setDefaultEdgeLabel({weight: 1});
    });

    it("does not add crossings to a tree structure", () => {
        g.setNode("a", {rank: 1});
        ["b", "e"].forEach(v => g.setNode(v, {rank: 2}));
        ["c", "d", "f"].forEach(v => g.setNode(v, {rank: 3}));
        g.setPath(["a", "b", "c"]);
        g.setEdge("b", "d");
        g.setPath(["a", "e", "f"]);
        order(g);
        const layering = buildLayerMatrix(g);
        expect(crossCount(g, layering)).toBe(0);
    });

    it("scans the previous layout only once across initial ordering and sweeps", () => {
        const source = {width: 0, height: 0, rank: 0};
        const target = {width: 0, height: 0, rank: 2};
        const edge = {width: 0, height: 0, rank: 1, dummy: "edge" as const};
        const ab = {...edge, edgeObj: {v: "a", w: "b"}};
        const ac = {...edge, edgeObj: {v: "a", w: "c"}};
        g.setNode("a", source).setNode("b", target).setNode("c", target);
        g.setNode("ac", ac).setNode("ab", ab);
        g.setPath(["a", "ac", "c"]).setPath(["a", "ab", "b"]);

        const ownKeys = jest.fn(Reflect.ownKeys);
        const nodes = {
            a: source, b: target, c: target,
            first: {...ab, order: 0},
            parallel: {...ab, order: 2},
            second: {...ac, order: 1}
        };
        const previous = new Proxy<typeof nodes>(nodes, {ownKeys});

        order(g, {}, previous);
        expect(buildLayerMatrix(g)[1]).toEqual(["ab", "ac"]);
        expect(ownKeys).toHaveBeenCalledTimes(1);
    });

    it("can solve a simple graph", () => {
        // This graph resulted in a single crossing for previous versions of dagre.
        ["a", "d"].forEach(v => g.setNode(v, {rank: 1}));
        ["b", "f", "e"].forEach(v => g.setNode(v, {rank: 2}));
        ["c", "g"].forEach(v => g.setNode(v, {rank: 3}));
        order(g);
        const layering = buildLayerMatrix(g);
        expect(crossCount(g, layering)).toBe(0);
    });

    it("can minimize crossings", () => {
        g.setNode("a", {rank: 1});
        ["b", "e", "g"].forEach(v => g.setNode(v, {rank: 2}));
        ["c", "f", "h"].forEach(v => g.setNode(v, {rank: 3}));
        g.setNode("d", {rank: 4});
        order(g);
        const layering = buildLayerMatrix(g);
        expect(crossCount(g, layering)).toBeLessThanOrEqual(1);
    });

    it('can skip the optimal ordering', () => {
        g.setNode("a", {rank: 1});
        ["b", "d"].forEach(v => g.setNode(v, {rank: 2}));
        ["c", "e"].forEach(v => g.setNode(v, {rank: 3}));
        g.setPath(["a", "b", "c"]);
        g.setPath(["a", "d"]);
        g.setEdge("b", "e");
        g.setEdge("d", "c");

        const opts = {disableOptimalOrderHeuristic: true};

        order(g, opts);
        const layering = buildLayerMatrix(g);
        expect(crossCount(g, layering)).toBe(1);
    });
});
