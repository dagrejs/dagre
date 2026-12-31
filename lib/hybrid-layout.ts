import {Graph} from "./graph-lib";
import type {
    Edge,
    EdgeDirection,
    EdgeLabel,
    Graph as GraphType,
    GraphLabel,
    LayoutOptions,
    NodeLabel,
    Point
} from "./types";

type Axis = "x" | "y";
type Rankdir = "TB" | "BT" | "LR" | "RL";
type LayoutGraph = GraphType<GraphLabel, NodeLabel, EdgeLabel>;

interface NormalizedEdge {
    edge: Edge;
    label: EdgeLabel;
    direction: EdgeDirection;
    minlen: number;
    width: number;
    height: number;
}

interface AxisGroup {
    id: string;
    members: string[];
    center: number;
    halfExtent: number;
    firstIndex: number;
}

interface AxisGroups {
    groups: Map<string, AxisGroup>;
    idByNode: Map<string, string>;
}

interface AxisSolution {
    positions: Map<string, number>;
    orderIndex: Map<string, number>;
}

type Constraints = Map<string, Map<string, number>>;

interface RoutedEdge {
    edge: Edge;
    label: EdgeLabel;
    axis: Axis;
    lane: number;
}

const EPSILON = 1e-9;

export default function hybridLayout(
    graph: LayoutGraph,
    opts: LayoutOptions,
    layoutLayered: (graph: LayoutGraph, opts: LayoutOptions) => void
): void {
    const nodes = graph.nodes();
    const graphLabel = graph.graph();
    if (!nodes.length) {
        if (graphLabel) {
            graphLabel.width = 0;
            graphLabel.height = 0;
        }
        return;
    }
    if (nodes.some(v => graph.children(v).length > 0)) {
        throw new Error("Hybrid layout currently supports flat graphs only; compound clusters are not supported.");
    }

    const rankdir = getRankdir(graphLabel);
    const nodesep = nonNegativeNumber(graphLabel?.nodesep, 50, "nodesep");
    const ranksep = nonNegativeNumber(graphLabel?.ranksep, 50, "ranksep");
    const edgesep = nonNegativeNumber(graphLabel?.edgesep, 20, "edgesep");

    nodes.forEach(v => {
        const node = graph.node(v);
        nonNegativeNumber(node?.width, 0, `width for node ${v}`);
        nonNegativeNumber(node?.height, 0, `height for node ${v}`);
    });

    const edges = normalizeEdges(graph);
    const seed = buildLayeredSeed(graph, edges);
    layoutLayered(seed, opts);

    const xGroups = buildAxisGroups(graph, seed, nodes, edges, "x");
    const yGroups = buildAxisGroups(graph, seed, nodes, edges, "y");
    assertNoCoincidentNodes(nodes, xGroups, yGroups);

    const xConstraints: Constraints = new Map();
    const yConstraints: Constraints = new Map();

    addEdgeConstraints(seed, edges, xGroups, yGroups, xConstraints, yConstraints, nodesep, ranksep, rankdir);
    compactForcedChains(yGroups, xGroups, xConstraints, nodesep);
    compactForcedChains(xGroups, yGroups, yConstraints, ranksep);

    const {xPositions, yPositions} = resolveOverlaps(
        graph, nodes, edges, xGroups, yGroups, xConstraints, yConstraints, nodesep, rankdir
    );

    nodes.forEach(v => {
        const node = graph.node(v);
        node.x = xPositions.get(xGroups.idByNode.get(v)!)!;
        node.y = yPositions.get(yGroups.idByNode.get(v)!)!;
        node.rank = seed.node(v).rank;
    });
    assignOrder(graph, seed, nodes, rankdir);

    routeEdges(graph, edges, rankdir, edgesep);
    translateGraph(graph, edges);
}

function normalizeEdges(graph: LayoutGraph): NormalizedEdge[] {
    return graph.edges().map(edge => {
        let label = graph.edge(edge);
        if (!label) {
            label = {};
            graph.setEdge(edge, label);
        }
        return {
            edge,
            label,
            direction: getDirection(label, edge),
            minlen: nonNegativeNumber(label.minlen, 1, `minlen for edge ${edge.v} -> ${edge.w}`),
            width: nonNegativeNumber(label.width, 0, `width for edge ${edge.v} -> ${edge.w}`),
            height: nonNegativeNumber(label.height, 0, `height for edge ${edge.v} -> ${edge.w}`)
        };
    });
}

function assignOrder(graph: LayoutGraph, seed: LayoutGraph, nodes: string[], rankdir: Rankdir): void {
    const axis: Axis = rankdir === "TB" || rankdir === "BT" ? "x" : "y";
    const inputOrder = new Map(nodes.map((v, index) => [v, index]));
    const nodesByRank = new Map<number, string[]>();
    nodes.forEach(v => {
        const rank = seed.node(v).rank;
        if (typeof rank !== "number") return;
        const rankedNodes = nodesByRank.get(rank) ?? [];
        rankedNodes.push(v);
        nodesByRank.set(rank, rankedNodes);
    });
    nodesByRank.forEach(rankedNodes => {
        rankedNodes.sort((v, w) => {
            const first = graph.node(v);
            const second = graph.node(w);
            const positionDiff = axis === "x" ? first.x! - second.x! : first.y! - second.y!;
            return positionDiff || inputOrder.get(v)! - inputOrder.get(w)!;
        });
        rankedNodes.forEach((v, index) => graph.node(v).order = index);
    });
}

function getRankdir(graphLabel: GraphLabel | undefined): Rankdir {
    const rankdir = (graphLabel?.rankdir ?? "TB").toUpperCase();
    if (rankdir === "TB" || rankdir === "BT" || rankdir === "LR" || rankdir === "RL") {
        return rankdir;
    }
    throw new Error(`Hybrid layout does not support rankdir "${rankdir}".`);
}

function buildLayeredSeed(graph: LayoutGraph, edges: NormalizedEdge[]): LayoutGraph {
    const seed = new Graph<GraphLabel, NodeLabel, EdgeLabel>({multigraph: graph.isMultigraph()});
    seed.setGraph({...graph.graph()});
    graph.nodes().forEach(v => seed.setNode(v, {...graph.node(v)}));
    edges.forEach(({edge, label, direction}) => {
        if (direction === "auto") {
            seed.setEdge(edge, {...label});
        }
    });
    return seed;
}

function getDirection(label: EdgeLabel, edge: Edge): EdgeDirection {
    const direction = label.direction ?? "auto";
    if (direction === "auto" || direction === "vertical" || direction === "horizontal") {
        return direction;
    }
    throw new Error(`Unknown direction "${String(direction)}" for edge ${edge.v} -> ${edge.w}.`);
}

function buildAxisGroups(
    graph: LayoutGraph,
    seed: LayoutGraph,
    nodes: string[],
    edges: NormalizedEdge[],
    axis: Axis
): AxisGroups {
    const parents = new Map<string, string>();
    nodes.forEach(v => parents.set(v, v));
    const find = (v: string): string => {
        const parent = parents.get(v)!;
        if (parent === v) return v;
        const root = find(parent);
        parents.set(v, root);
        return root;
    };
    const alignedDirection: EdgeDirection = axis === "x" ? "vertical" : "horizontal";
    edges.forEach(({edge, direction}) => {
        if (direction === alignedDirection) {
            const rootV = find(edge.v);
            const rootW = find(edge.w);
            if (rootV !== rootW) parents.set(rootW, rootV);
        }
    });

    const groups = new Map<string, AxisGroup>();
    const idByNode = new Map<string, string>();
    nodes.forEach((v, index) => {
        const id = find(v);
        const seedNode = seed.node(v);
        const center = axis === "x" ? seedNode.x ?? 0 : seedNode.y ?? 0;
        const halfExtent = ((axis === "x" ? graph.node(v).width : graph.node(v).height) ?? 0) / 2;
        const group = groups.get(id);
        if (group) {
            group.center += center;
            group.halfExtent = Math.max(group.halfExtent, halfExtent);
            group.members.push(v);
        } else {
            groups.set(id, {
                id,
                members: [v],
                center,
                halfExtent,
                firstIndex: index
            });
        }
        idByNode.set(v, id);
    });
    groups.forEach(group => group.center /= group.members.length);
    return {groups, idByNode};
}

function addEdgeConstraints(
    seed: LayoutGraph,
    edges: NormalizedEdge[],
    xGroups: AxisGroups,
    yGroups: AxisGroups,
    xConstraints: Constraints,
    yConstraints: Constraints,
    nodesep: number,
    ranksep: number,
    rankdir: Rankdir
): void {
    const rankAxis: Axis = rankdir === "TB" || rankdir === "BT" ? "y" : "x";
    const rankIncreasesWithCoordinate = rankdir === "TB" || rankdir === "LR";

    edges.forEach(({edge, direction, minlen, width, height}) => {
        if (edge.v === edge.w) return;
        if (direction === "vertical") {
            addNodeConstraint(yConstraints, yGroups, edge.v, edge.w, ranksep * minlen + height);
        } else if (direction === "horizontal") {
            addNodeConstraint(xConstraints, xGroups, edge.v, edge.w, nodesep * minlen + width);
        } else {
            const rankV = seed.node(edge.v).rank;
            const rankW = seed.node(edge.w).rank;
            if (typeof rankV !== "number" || typeof rankW !== "number" || rankV === rankW) return;
            const forward = rankIncreasesWithCoordinate ? rankV < rankW : rankV > rankW;
            const fromNode = forward ? edge.v : edge.w;
            const toNode = forward ? edge.w : edge.v;
            const groups = rankAxis === "x" ? xGroups : yGroups;
            const constraints = rankAxis === "x" ? xConstraints : yConstraints;
            const gap = ranksep * minlen + (rankAxis === "y" ? height : width);
            addNodeConstraint(constraints, groups, fromNode, toNode, gap);
        }
    });
}

function compactForcedChains(
    alignedGroups: AxisGroups,
    alongGroups: AxisGroups,
    alongConstraints: Constraints,
    sep: number
): void {
    const hasMultiMemberChain = [...alignedGroups.groups.values()].some(group => group.members.length > 1);
    if (!hasMultiMemberChain) return;

    interface ChainSpan {
        alignedGroup: AxisGroup;
        positions: Map<string, number>;
        min: number;
        max: number;
        avgCenter: number;
    }

    const spans: ChainSpan[] = [];
    for (const alignedGroup of alignedGroups.groups.values()) {
        const alongIds = [...new Set(alignedGroup.members.map(v => alongGroups.idByNode.get(v)!))];
        const avgCenter = alongIds.reduce((sum, id) => sum + alongGroups.groups.get(id)!.center, 0) / alongIds.length;
        const positions = new Map<string, number>();

        if (alongIds.length === 1) {
            const id = alongIds[0]!;
            const group = alongGroups.groups.get(id)!;
            positions.set(id, group.center);
            spans.push({
                alignedGroup,
                positions,
                min: group.center - group.halfExtent,
                max: group.center + group.halfExtent,
                avgCenter
            });
            continue;
        }

        const localOrder = localTopologicalOrder(alongIds, alongGroups, alongConstraints);
        if (!localOrder) return; // Let solveAxis report the cycle error.

        const relPos = new Map<string, number>();
        localOrder.forEach((id, index) => {
            const group = alongGroups.groups.get(id)!;
            let pos = 0;
            if (index > 0) {
                const prevId = localOrder[index - 1]!;
                const prevGroup = alongGroups.groups.get(prevId)!;
                pos = relPos.get(prevId)! + prevGroup.halfExtent + group.halfExtent + sep;
            }
            for (let i = 0; i < index; i++) {
                const priorId = localOrder[i]!;
                const dist = alongConstraints.get(priorId)?.get(id);
                if (dist !== undefined) {
                    pos = Math.max(pos, relPos.get(priorId)! + dist);
                }
            }
            relPos.set(id, pos);
        });

        let min = Number.POSITIVE_INFINITY;
        let max = Number.NEGATIVE_INFINITY;
        localOrder.forEach(id => {
            const group = alongGroups.groups.get(id)!;
            const pos = relPos.get(id)!;
            min = Math.min(min, pos - group.halfExtent);
            max = Math.max(max, pos + group.halfExtent);
        });
        const shift = avgCenter - (min + max) / 2;
        localOrder.forEach(id => positions.set(id, relPos.get(id)! + shift));
        spans.push({
            alignedGroup,
            positions,
            min: min + shift,
            max: max + shift,
            avgCenter
        });
    }

    spans.sort((a, b) => a.avgCenter - b.avgCenter || a.alignedGroup.firstIndex - b.alignedGroup.firstIndex);
    for (let i = 0; i < spans.length; i++) {
        const curr = spans[i]!;
        let shift = 0;
        for (let j = 0; j < i; j++) {
            const prev = spans[j]!;
            const alignedOverlap = Math.abs(prev.alignedGroup.center - curr.alignedGroup.center) <
                prev.alignedGroup.halfExtent + curr.alignedGroup.halfExtent + sep;
            if (alignedOverlap && curr.min + shift < prev.max + sep) {
                shift = prev.max + sep - curr.min;
            }
        }
        if (shift > 0) {
            curr.min += shift;
            curr.max += shift;
            curr.positions.forEach((pos, id) => curr.positions.set(id, pos + shift));
        }
    }

    const targets = new Map<string, number[]>();
    spans.forEach(span => {
        span.positions.forEach((pos, id) => {
            const list = targets.get(id) ?? [];
            list.push(pos);
            targets.set(id, list);
        });
    });
    targets.forEach((values, id) => {
        alongGroups.groups.get(id)!.center = values.reduce((sum, v) => sum + v, 0) / values.length;
    });
}

function localTopologicalOrder(
    ids: string[],
    groups: AxisGroups,
    constraints: Constraints
): string[] | null {
    const included = new Set(ids);
    const indegree = new Map<string, number>();
    ids.forEach(id => indegree.set(id, 0));
    ids.forEach(from => {
        constraints.get(from)?.forEach((_, to) => {
            if (included.has(to)) indegree.set(to, indegree.get(to)! + 1);
        });
    });

    const compare = (aId: string, bId: string): number => {
        const a = groups.groups.get(aId)!;
        const b = groups.groups.get(bId)!;
        return a.center - b.center || a.firstIndex - b.firstIndex;
    };
    const ready = ids.filter(id => indegree.get(id) === 0).sort(compare);
    const order: string[] = [];
    while (ready.length) {
        const current = ready.shift()!;
        order.push(current);
        constraints.get(current)?.forEach((_, to) => {
            if (!included.has(to)) return;
            const next = indegree.get(to)! - 1;
            indegree.set(to, next);
            if (next === 0) insertSorted(ready, to, compare);
        });
    }
    return order.length === ids.length ? order : null;
}

function resolveOverlaps(
    graph: LayoutGraph,
    nodes: string[],
    edges: NormalizedEdge[],
    xGroups: AxisGroups,
    yGroups: AxisGroups,
    xConstraints: Constraints,
    yConstraints: Constraints,
    nodesep: number,
    rankdir: Rankdir
): {xPositions: Map<string, number>; yPositions: Map<string, number>} {
    const crossAxis: Axis = rankdir === "TB" || rankdir === "BT" ? "x" : "y";
    let xSolution = solveAxis(xGroups, xConstraints, "x");
    let ySolution = solveAxis(yGroups, yConstraints, "y");

    for (;;) {
        let addedX = false;
        let addedY = false;

        for (let i = 0; i < nodes.length; i++) {
            const u = nodes[i]!;
            const nodeU = graph.node(u);
            const xIdU = xGroups.idByNode.get(u)!;
            const yIdU = yGroups.idByNode.get(u)!;
            const xU = xSolution.positions.get(xIdU)!;
            const yU = ySolution.positions.get(yIdU)!;

            for (let j = i + 1; j < nodes.length; j++) {
                const v = nodes[j]!;
                const nodeV = graph.node(v);
                const xIdV = xGroups.idByNode.get(v)!;
                const yIdV = yGroups.idByNode.get(v)!;
                const dx = Math.abs(xU - xSolution.positions.get(xIdV)!);
                const minDx = ((nodeU.width ?? 0) + (nodeV.width ?? 0)) / 2 + nodesep;
                if (dx + EPSILON >= minDx) continue;

                const dy = Math.abs(yU - ySolution.positions.get(yIdV)!);
                const minDy = ((nodeU.height ?? 0) + (nodeV.height ?? 0)) / 2 + nodesep;
                if (dy + EPSILON >= minDy) continue;

                let axis: Axis;
                if (xIdU === xIdV) {
                    axis = "y";
                } else if (yIdU === yIdV) {
                    axis = "x";
                } else {
                    const overlapX = minDx - dx;
                    const overlapY = minDy - dy;
                    if (Math.abs(overlapX - overlapY) > EPSILON) {
                        axis = overlapX < overlapY ? "x" : "y";
                    } else {
                        axis = crossAxis;
                    }
                }

                // Orienting forward in (position, orderIndex) is guaranteed to preserve acyclicity.
                if (axis === "x") {
                    const [firstId, secondId] = orderPair(xIdU, xIdV, xSolution);
                    addGroupConstraint(xConstraints, xGroups.groups.get(firstId)!, xGroups.groups.get(secondId)!, nodesep);
                    addedX = true;
                } else {
                    const [firstId, secondId] = orderPair(yIdU, yIdV, ySolution);
                    addGroupConstraint(yConstraints, yGroups.groups.get(firstId)!, yGroups.groups.get(secondId)!, nodesep);
                    addedY = true;
                }
            }
        }

        // Prevent unrelated nodes from sitting directly inside a forced edge's corridor.
        for (const {edge, direction} of edges) {
            if (direction === "auto" || edge.v === edge.w) continue;
            if (direction === "horizontal") {
                const yEdgeId = yGroups.idByNode.get(edge.v)!;
                const yLine = ySolution.positions.get(yEdgeId)!;
                const xStart = xSolution.positions.get(xGroups.idByNode.get(edge.v)!)!;
                const xEnd = xSolution.positions.get(xGroups.idByNode.get(edge.w)!)!;
                for (const w of nodes) {
                    if (w === edge.v || w === edge.w) continue;
                    const yWId = yGroups.idByNode.get(w)!;
                    if (yWId === yEdgeId) continue;
                    const xW = xSolution.positions.get(xGroups.idByNode.get(w)!)!;
                    if (xW <= xStart + EPSILON || xW >= xEnd - EPSILON) continue;
                    const yW = ySolution.positions.get(yWId)!;
                    const halfH = (graph.node(w).height ?? 0) / 2;
                    if (Math.abs(yW - yLine) + EPSILON < halfH + nodesep) {
                        const [firstId, secondId] = orderPair(yEdgeId, yWId, ySolution);
                        addGroupConstraint(yConstraints, yGroups.groups.get(firstId)!, yGroups.groups.get(secondId)!, nodesep);
                        addedY = true;
                    }
                }
            } else {
                const xEdgeId = xGroups.idByNode.get(edge.v)!;
                const xLine = xSolution.positions.get(xEdgeId)!;
                const yStart = ySolution.positions.get(yGroups.idByNode.get(edge.v)!)!;
                const yEnd = ySolution.positions.get(yGroups.idByNode.get(edge.w)!)!;
                for (const w of nodes) {
                    if (w === edge.v || w === edge.w) continue;
                    const xWId = xGroups.idByNode.get(w)!;
                    if (xWId === xEdgeId) continue;
                    const yW = ySolution.positions.get(yGroups.idByNode.get(w)!)!;
                    if (yW <= yStart + EPSILON || yW >= yEnd - EPSILON) continue;
                    const xW = xSolution.positions.get(xWId)!;
                    const halfW = (graph.node(w).width ?? 0) / 2;
                    if (Math.abs(xW - xLine) + EPSILON < halfW + nodesep) {
                        const [firstId, secondId] = orderPair(xEdgeId, xWId, xSolution);
                        addGroupConstraint(xConstraints, xGroups.groups.get(firstId)!, xGroups.groups.get(secondId)!, nodesep);
                        addedX = true;
                    }
                }
            }
        }

        if (!addedX && !addedY) break;
        if (addedX) xSolution = solveAxis(xGroups, xConstraints, "x");
        if (addedY) ySolution = solveAxis(yGroups, yConstraints, "y");
    }

    return {xPositions: xSolution.positions, yPositions: ySolution.positions};
}

function assertNoCoincidentNodes(nodes: string[], xGroups: AxisGroups, yGroups: AxisGroups): void {
    const byCell = new Map<string, string[]>();
    nodes.forEach(v => {
        const key = `${xGroups.idByNode.get(v)!}\0${yGroups.idByNode.get(v)!}`;
        const members = byCell.get(key) ?? [];
        members.push(v);
        byCell.set(key, members);
    });
    byCell.forEach(members => {
        if (members.length > 1) {
            throw new Error(`Hybrid layout would overlap nodes ${members.join(", ")} because forced directions align both axes.`);
        }
    });
}

function orderPair(firstId: string, secondId: string, solution: AxisSolution): [string, string] {
    const posDiff = solution.positions.get(firstId)! - solution.positions.get(secondId)!;
    const orderDiff = posDiff || solution.orderIndex.get(firstId)! - solution.orderIndex.get(secondId)!;
    return orderDiff <= 0 ? [firstId, secondId] : [secondId, firstId];
}

function addNodeConstraint(
    constraints: Constraints,
    groups: AxisGroups,
    fromNode: string,
    toNode: string,
    extraGap: number
): void {
    const from = groups.groups.get(groups.idByNode.get(fromNode)!)!;
    const to = groups.groups.get(groups.idByNode.get(toNode)!)!;
    addGroupConstraint(constraints, from, to, extraGap);
}

function addGroupConstraint(constraints: Constraints, from: AxisGroup, to: AxisGroup, extraGap: number): void {
    const distance = from.halfExtent + to.halfExtent + extraGap;
    if (from.id === to.id) {
        if (distance > 0) {
            throw new Error(`Hybrid layout cannot satisfy forced directions for aligned nodes ${from.members.join(", ")}.`);
        }
        return;
    }
    let outgoing = constraints.get(from.id);
    if (!outgoing) {
        outgoing = new Map();
        constraints.set(from.id, outgoing);
    }
    outgoing.set(to.id, Math.max(outgoing.get(to.id) ?? 0, distance));
}

function solveAxis(groups: AxisGroups, constraints: Constraints, axis: Axis): AxisSolution {
    const incoming = new Map<string, Array<{from: string; distance: number}>>();
    groups.groups.forEach((_, id) => incoming.set(id, []));
    constraints.forEach((outgoing, from) => outgoing.forEach((distance, to) => {
        incoming.get(to)!.push({from, distance});
    }));

    const order = topologicalOrder(groups, constraints, axis);
    const positions = new Map<string, number>();
    const orderIndex = new Map<string, number>();
    order.forEach((id, index) => {
        orderIndex.set(id, index);
        const group = groups.groups.get(id)!;
        const position = incoming.get(id)!.reduce(
            (value, constraint) => Math.max(value, positions.get(constraint.from)! + constraint.distance),
            group.center
        );
        positions.set(id, position);
    });
    return {positions, orderIndex};
}

function topologicalOrder(groups: AxisGroups, constraints: Constraints, axis: Axis): string[] {
    const indegree = new Map<string, number>();
    groups.groups.forEach((_, id) => indegree.set(id, 0));
    constraints.forEach(outgoing => outgoing.forEach((_, to) => indegree.set(to, (indegree.get(to) ?? 0) + 1)));

    const compare = (aId: string, bId: string): number => {
        const a = groups.groups.get(aId)!;
        const b = groups.groups.get(bId)!;
        return a.center - b.center || a.firstIndex - b.firstIndex;
    };
    const ready = [...groups.groups.keys()]
        .filter(id => indegree.get(id) === 0)
        .sort(compare);

    const order: string[] = [];
    while (ready.length) {
        const current = ready.shift()!;
        order.push(current);
        constraints.get(current)?.forEach((_, to) => {
            const next = indegree.get(to)! - 1;
            indegree.set(to, next);
            if (next === 0) insertSorted(ready, to, compare);
        });
    }
    if (order.length !== groups.groups.size) {
        throw new Error(`Hybrid layout has contradictory ${axis}-axis constraints (a directed cycle).`);
    }
    return order;
}

function insertSorted(list: string[], value: string, compare: (a: string, b: string) => number): void {
    let low = 0;
    let high = list.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (compare(list[mid]!, value) <= 0) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    list.splice(low, 0, value);
}

function routeEdges(
    graph: LayoutGraph,
    edges: NormalizedEdge[],
    rankdir: Rankdir,
    edgesep: number
): void {
    const autoAxis: Axis = rankdir === "LR" || rankdir === "RL" ? "x" : "y";
    const routes: RoutedEdge[] = [];
    const laneGroups = new Map<string, RoutedEdge[]>();

    edges.forEach(({edge, label, direction}) => {
        const axis: Axis = direction === "horizontal" ? "x" : direction === "vertical" ? "y" : autoAxis;
        const [first, second] = edge.v <= edge.w ? [edge.v, edge.w] : [edge.w, edge.v];
        const key = `${axis}\0${first}\0${second}`;
        const route: RoutedEdge = {edge, label, axis, lane: 0};
        routes.push(route);
        const laneGroup = laneGroups.get(key) ?? [];
        laneGroup.push(route);
        laneGroups.set(key, laneGroup);
    });
    laneGroups.forEach(lanes => lanes.forEach((route, index) => {
        route.lane = (index - (lanes.length - 1) / 2) * edgesep;
    }));

    routes.forEach(({edge, label, axis, lane}) => {
        const source = graph.node(edge.v);
        const target = graph.node(edge.w);
        const hasLabel = (label.width ?? 0) > 0 || (label.height ?? 0) > 0;

        if (edge.v === edge.w) {
            label.points = selfLoopPoints(source, edgesep);
            if (hasLabel) {
                label.x = source.x! + (source.width ?? 0) / 2 + edgesep;
                label.y = source.y! - (source.height ?? 0) / 2 - edgesep;
            } else {
                delete label.x;
                delete label.y;
            }
            return;
        }

        const sign = (axis === "x" ? target.x! - source.x! : target.y! - source.y!) >= 0 ? 1 : -1;
        const start = port(source, axis, sign);
        const end = port(target, axis, -sign);

        let points: Point[];
        let labelX: number;
        let labelY: number;
        if (axis === "x") {
            if (start.y === end.y) {
                const laneY = start.y + lane;
                points = [start, {x: start.x, y: laneY}, {x: end.x, y: laneY}, end];
                labelX = (start.x + end.x) / 2;
                labelY = laneY;
            } else {
                const midX = (start.x + end.x) / 2 + lane;
                points = [start, {x: midX, y: start.y}, {x: midX, y: end.y}, end];
                labelX = midX;
                labelY = (start.y + end.y) / 2;
            }
        } else {
            if (start.x === end.x) {
                const laneX = start.x + lane;
                points = [start, {x: laneX, y: start.y}, {x: laneX, y: end.y}, end];
                labelX = laneX;
                labelY = (start.y + end.y) / 2;
            } else {
                const midY = (start.y + end.y) / 2 + lane;
                points = [start, {x: start.x, y: midY}, {x: end.x, y: midY}, end];
                labelX = (start.x + end.x) / 2;
                labelY = midY;
            }
        }

        label.points = removeDuplicatePoints(points);
        if (hasLabel) {
            label.x = labelX;
            label.y = labelY;
        } else {
            delete label.x;
            delete label.y;
        }
    });
}

function port(node: NodeLabel, axis: Axis, sign: number): Point {
    if (axis === "x") {
        return {x: node.x! + sign * (node.width ?? 0) / 2, y: node.y!};
    }
    return {x: node.x!, y: node.y! + sign * (node.height ?? 0) / 2};
}

function selfLoopPoints(node: NodeLabel, edgesep: number): Point[] {
    const right = node.x! + (node.width ?? 0) / 2;
    const top = node.y! - (node.height ?? 0) / 2;
    return [
        {x: right, y: node.y!},
        {x: right + edgesep, y: node.y!},
        {x: right + edgesep, y: top - edgesep},
        {x: node.x!, y: top - edgesep},
        {x: node.x!, y: top}
    ];
}

function removeDuplicatePoints(points: Point[]): Point[] {
    return points.filter((point, index) => index === 0 ||
        point.x !== points[index - 1]!.x || point.y !== points[index - 1]!.y);
}

function translateGraph(graph: LayoutGraph, edges: NormalizedEdge[]): void {
    const label = graph.graph();
    const marginx = finiteNumber(label?.marginx, 0, "marginx");
    const marginy = finiteNumber(label?.marginy, 0, "marginy");
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    graph.nodes().forEach(v => {
        const node = graph.node(v);
        minX = Math.min(minX, node.x! - (node.width ?? 0) / 2);
        maxX = Math.max(maxX, node.x! + (node.width ?? 0) / 2);
        minY = Math.min(minY, node.y! - (node.height ?? 0) / 2);
        maxY = Math.max(maxY, node.y! + (node.height ?? 0) / 2);
    });
    edges.forEach(({label: edgeLabel}) => {
        edgeLabel.points?.forEach(point => {
            minX = Math.min(minX, point.x);
            maxX = Math.max(maxX, point.x);
            minY = Math.min(minY, point.y);
            maxY = Math.max(maxY, point.y);
        });
        if (typeof edgeLabel.x === "number" && typeof edgeLabel.y === "number") {
            minX = Math.min(minX, edgeLabel.x - (edgeLabel.width ?? 0) / 2);
            maxX = Math.max(maxX, edgeLabel.x + (edgeLabel.width ?? 0) / 2);
            minY = Math.min(minY, edgeLabel.y - (edgeLabel.height ?? 0) / 2);
            maxY = Math.max(maxY, edgeLabel.y + (edgeLabel.height ?? 0) / 2);
        }
    });

    const offsetX = marginx - minX;
    const offsetY = marginy - minY;
    graph.nodes().forEach(v => {
        graph.node(v).x! += offsetX;
        graph.node(v).y! += offsetY;
    });
    edges.forEach(({label: edgeLabel}) => {
        edgeLabel.points?.forEach(point => {
            point.x += offsetX;
            point.y += offsetY;
        });
        if (typeof edgeLabel.x === "number") edgeLabel.x += offsetX;
        if (typeof edgeLabel.y === "number") edgeLabel.y += offsetY;
    });
    if (label) {
        label.width = maxX - minX + marginx * 2;
        label.height = maxY - minY + marginy * 2;
    }
}

function finiteNumber(value: number | undefined, fallback: number, name: string): number {
    if (value === undefined) return fallback;
    if (!Number.isFinite(value)) {
        throw new Error(`Hybrid layout requires ${name} to be finite.`);
    }
    return value;
}

function nonNegativeNumber(value: number | undefined, fallback: number, name: string): number {
    if (value === undefined) return fallback;
    if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Hybrid layout requires ${name} to be a finite non-negative number.`);
    }
    return value;
}
