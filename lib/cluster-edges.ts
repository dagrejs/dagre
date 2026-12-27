import type {EdgeLabel, Graph, GraphLabel, NodeLabel, Point} from "./types";

type LayoutGraph = Graph<GraphLabel, NodeLabel, EdgeLabel>;

// Ranking and positioning operate on the leaves of the compound graph.
// Give each cluster used as an endpoint a temporary leaf in the layout graph.
export function addClusterEndpoints(g: LayoutGraph): Map<string, string> {
    const endpoints = new Map<string, string>();
    for (const v of g.nodes()) {
        if (!g.children(v).length) continue;
        const edges = g.nodeEdges(v);
        if (!edges?.length) continue;

        let id = "_endpoint" + v;
        while (g.hasNode(id)) id = "_" + id;
        endpoints.set(id, v);
        g.setNode(id, {width: 0, height: 0}).setParent(id, v);
        for (const e of edges) {
            const label = g.edge(e);
            g.removeEdge(e);
            g.setEdge(e.v === v ? {...e, v: id} : {...e, w: id}, label);
        }
    }
    return endpoints;
}

export function removeClusterEndpoints(g: LayoutGraph, endpoints: Map<string, string>): void {
    if (!endpoints.size) return;
    const dir = g.graph().rankdir?.toLowerCase();
    const horizontal = dir === "lr" || dir === "rl";
    const clippedLabels = new Map<EdgeLabel, Point>();
    for (const [id, v] of endpoints) {
        for (const e of g.nodeEdges(id)!) {
            const label = g.edge(e);
            // At zero rank separation several bends can coincide with the endpoint.
            const points = label.points!.filter((p, i, path) =>
                i === 0 || p.x !== path[i - 1]!.x || p.y !== path[i - 1]!.y);
            label.points = points;
            const incoming = e.w === id;
            if (incoming) points.reverse();
            const removed = clipToBorder(points, g.node(v), horizontal, incoming);
            if (label.x !== undefined) {
                const anchor = removed.find(p => horizontal ? p.x === label.x : p.y === label.y);
                if (anchor) clippedLabels.set(label, anchor);
            }
            if (incoming) points.reverse();
            g.setEdge(incoming ? {...e, w: v} : {...e, v}, label);
        }
        g.removeNode(id);
    }

    // Both ends can be clipped. Put a displaced label on the longest remaining
    // segment, preserving its offset from the original route.
    for (const [label, anchor] of clippedLabels) {
        const points = label.points!;
        const offsetX = label.x! - anchor.x;
        const offsetY = label.y! - anchor.y;
        let longest = -1;
        for (let i = 1; i < points.length; ++i) {
            const a = points[i - 1]!;
            const b = points[i]!;
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            if (length > longest) {
                longest = length;
                label.x = (a.x + b.x) / 2 + offsetX;
                label.y = (a.y + b.y) / 2 + offsetY;
            }
        }
    }
}

// Start at the temporary endpoint and trim the route at the first crossing.
function clipToBorder(points: Point[], node: NodeLabel, horizontal: boolean, incoming: boolean): Point[] {
    const outside = points.findIndex(p =>
        Math.abs(p.x - node.x!) > node.width / 2 ||
        Math.abs(p.y - node.y!) > node.height / 2);
    if (outside === 0) return [];
    if (outside === -1) {
        // The other end is a descendant. Extend the first bend along the
        // rank axis so parallel edges stay separate at the cluster border.
        const end = points[0]!;
        const p = points[1] ?? end;
        const delta = horizontal ? end.x - p.x : end.y - p.y;
        // When ranks touch, follow the boundary between them instead.
        const sign = Math.sign(delta) || (incoming ? 1 : -1);
        const border = (delta ? horizontal : !horizontal)
            ? {x: node.x! + sign * node.width / 2, y: p.y}
            : {x: p.x, y: node.y! + sign * node.height / 2};
        return points.splice(0, points.length > 1 ? 1 : 0, border);
    }
    const a = points[outside - 1]!;
    const b = points[outside]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const tx = dx ? (node.x! + Math.sign(dx) * node.width / 2 - a.x) / dx : Infinity;
    const ty = dy ? (node.y! + Math.sign(dy) * node.height / 2 - a.y) / dy : Infinity;
    const t = Math.min(tx, ty);
    return points.splice(0, outside, {x: a.x + dx * t, y: a.y + dy * t});
}
