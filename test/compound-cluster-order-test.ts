import {Graph} from "../lib/graph-lib";
import {layout} from "../lib/layout";

describe("compound layout with ordering constraints between clusters", () => {
    it("lays out clusters whose order constraints would otherwise form a cycle", () => {
        const g = new Graph({compound: true})
            .setGraph({})
            .setDefaultEdgeLabel(() => ({}));
        const parents = ["C2", "C7", "C3", "C6", "C4", "C3", "C6", "C8", "C4", "C4",
            "C8", "C7", "C2", "C0", "C6", "C0", "C4", "C2", "C2"];
        parents.forEach((parent, i) => {
            g.setNode("n" + i, {width: 30, height: 20});
            g.setParent("n" + i, parent);
        });
        const edges = [[8, 3], [0, 14], [6, 9], [5, 15], [18, 7], [6, 12], [15, 8], [2, 4],
            [9, 11], [14, 4], [15, 5], [0, 12], [10, 13], [6, 3], [11, 5], [8, 6], [6, 18],
            [9, 8], [13, 16], [4, 1], [9, 5], [2, 6], [0, 3], [15, 14], [5, 4], [1, 10],
            [8, 5], [13, 10], [5, 15], [4, 7], [13, 8], [0, 13]];
        for (const [v, w] of edges) {
            g.setEdge("n" + v, "n" + w);
        }

        expect(() => layout(g)).not.toThrow();

        for (let i = 0; i < parents.length; i++) {
            expect(Number.isFinite(g.node("n" + i).x)).toBe(true);
            expect(Number.isFinite(g.node("n" + i).y)).toBe(true);
        }
    });
});
