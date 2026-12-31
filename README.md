# dagre - Graph layout for JavaScript

[![Build Status](https://github.com/dagrejs/dagre/workflows/Build%20Status/badge.svg?branch=master)](https://github.com/dagrejs/dagre/actions?query=workflow%3A%22Build+Status%22)
[![npm](https://img.shields.io/npm/v/@dagrejs/dagre.svg)](https://www.npmjs.com/package/@dagrejs/dagre)


Dagre is a JavaScript library that makes it easy to lay out directed graphs on the client-side.

For more details, including examples and configuration options, please see our [wiki](https://github.com/dagrejs/dagre/wiki).

There are 2 versions on NPM, but only [the one in the DagreJs org](https://www.npmjs.com/package/@dagrejs/dagre) is receiving updates right now.

## Hybrid layout

The default layout remains layered. For flat graphs that need mixed edge directions, use `algorithm: "hybrid"` and set edge `direction` to `"vertical"`, `"horizontal"`, or `"auto"`:

```ts
graph.setEdge("component", "member", {direction: "vertical"});
graph.setEdge("left", "right", {direction: "horizontal"});
graph.setEdge("optional", "related", {direction: "auto"});
layout(graph, {algorithm: "hybrid"});
```

Vertical and horizontal directions are forced: vertical edges align endpoints on x and place the target below the source; horizontal edges align on y and place the target to the right. `"auto"` (also the default when omitted) follows the graph's `rankdir`-based hierarchical layout. Incompatible forced directions throw an error. Hybrid layout currently does not support compound graphs.

## License

dagre is licensed under the terms of the MIT License. See the LICENSE file for details.
