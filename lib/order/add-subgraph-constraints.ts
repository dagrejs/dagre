import type {Graph} from '../types';

export default function addSubgraphConstraints(graph: Graph, constraintGraph: Graph, vs: string[]): void {
    const prev = new Map<string, string>();
    let rootPrev: string | undefined;
    // Active ancestor chain of the most recently processed node (root-to-leaf).
    // Every ancestor on this chain already has `prev` pointing along the chain,
    // so walking up from the next node can stop as soon as it reaches the chain.
    const activeChain: string[] = [];
    const activeSet = new Set<string>();

    for (let i = 0; i < vs.length; ++i) {
        const startChild = graph.parent(vs[i]!) as string | undefined;
        if (!startChild) {
            continue;
        }
        if (activeSet.has(startChild)) {
            while (activeChain.length > 0 && activeChain[activeChain.length - 1] !== startChild) {
                activeSet.delete(activeChain.pop()!);
            }
            continue;
        }

        let child: string | undefined = startChild;
        const climbed: string[] = [];
        while (child) {
            climbed.push(child);
            const parent = graph.parent(child) as string | undefined;
            let prevChild: string | undefined;
            if (parent) {
                prevChild = prev.get(parent);
                prev.set(parent, child);
            } else {
                prevChild = rootPrev;
                rootPrev = child;
            }
            if (prevChild && prevChild !== child) {
                constraintGraph.setEdge(prevChild, child);
                // Only keep `activeChain` when `parent` is already verified all the way to root.
                if (!parent) {
                    activeChain.length = 0;
                    activeSet.clear();
                    for (let j = climbed.length - 1; j >= 0; --j) {
                        const node = climbed[j]!;
                        activeChain.push(node);
                        activeSet.add(node);
                    }
                } else if (activeSet.has(parent)) {
                    while (activeChain.length > 0 && activeChain[activeChain.length - 1] !== parent) {
                        activeSet.delete(activeChain.pop()!);
                    }
                    for (let j = climbed.length - 1; j >= 0; --j) {
                        const node = climbed[j]!;
                        activeChain.push(node);
                        activeSet.add(node);
                    }
                } else {
                    activeChain.length = 0;
                    activeSet.clear();
                }
                break;
            }
            if (parent && activeSet.has(parent)) {
                while (activeChain.length > 0 && activeChain[activeChain.length - 1] !== parent) {
                    activeSet.delete(activeChain.pop()!);
                }
                for (let j = climbed.length - 1; j >= 0; --j) {
                    const node = climbed[j]!;
                    activeChain.push(node);
                    activeSet.add(node);
                }
                break;
            }
            if (!parent) {
                activeChain.length = 0;
                activeSet.clear();
                for (let j = climbed.length - 1; j >= 0; --j) {
                    const node = climbed[j]!;
                    activeChain.push(node);
                    activeSet.add(node);
                }
                break;
            }
            child = parent;
        }
    }

    /*
    function dfs(v) {
      var children = v ? g.children(v) : g.children();
      if (children.length) {
        var min = Number.POSITIVE_INFINITY,
            subgraphs = [];
        children.forEach(function(child) {
          var childMin = dfs(child);
          if (g.children(child).length) {
            subgraphs.push({ v: child, order: childMin });
          }
          min = Math.min(min, childMin);
        });
        _.sortBy(subgraphs, "order").reduce(function(prev, curr) {
          cg.setEdge(prev.v, curr.v);
          return curr;
        });
        return min;
      }
      return g.node(v).order;
    }
    dfs(undefined);
    */
}
