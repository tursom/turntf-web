import { describe, expect, it } from "vitest";
import type { TopologyStatus } from "@/api/topology";
import {
  computeRadialPositions,
  costWidth,
  formatPathClass,
  formatTrafficClass,
  formatTransport,
  graphElements,
  relatedElementIds,
  routesForClass,
  sortTrafficClasses,
} from "./topologyModel";

describe("topology model", () => {
  it("filters by traffic class and excludes local node", () => {
    const status: TopologyStatus = {
      nodeId: "1", enabled: true, topologyGeneration: "3", peers: [],
      routes: [
        { destinationNodeId: "10", trafficClass: "control_query", reachable: false, nextHopNodeId: "", outboundTransport: "", pathClass: "", estimatedCost: "" },
        { destinationNodeId: "1", trafficClass: "control_query", reachable: true, nextHopNodeId: "1", outboundTransport: "", pathClass: "", estimatedCost: "2" },
        { destinationNodeId: "2", trafficClass: "control_query", reachable: true, nextHopNodeId: "2", outboundTransport: "", pathClass: "", estimatedCost: "10" },
        { destinationNodeId: "3", trafficClass: "snapshot_bulk", reachable: true, nextHopNodeId: "3", outboundTransport: "", pathClass: "", estimatedCost: "8" },
      ],
    };
    expect(routesForClass(status, "control_query").map((route) => route.destinationNodeId)).toEqual(["2", "10"]);
    expect(costWidth("9223372036854775804", 9223372036854775808n)).toBe(99);
    expect(costWidth("", 8n)).toBe(0);
  });

  it("draws only observed connections and routes via connected next hops", () => {
    const status: TopologyStatus = {
      nodeId: "1", enabled: true, topologyGeneration: "4",
      peers: [
        { nodeId: "2", connected: true, transport: "websocket" },
        { nodeId: "3", connected: false, transport: "libp2p" },
      ],
      routes: [],
    };
    const route = (destinationNodeId: string, nextHopNodeId: string, reachable: boolean) => ({
      destinationNodeId, nextHopNodeId, reachable, trafficClass: "control_query", estimatedCost: "9223372036854775804",
      outboundTransport: "websocket", pathClass: "same_transport_forward",
    });
    const elements = graphElements(status, [route("2", "2", true), route("4", "2", true), route("5", "3", true), route("6", "", false)]);
    expect(elements.filter((element) => element.data.source).map((element) => element.data.id)).toEqual(["link:2", "route:4"]);
    expect(elements.find((element) => element.data.id === "link:2")?.data).toMatchObject({ cost: "9223372036854775804", weight: 100 });
    expect(elements.find((element) => element.data.id === "route:4")?.data).toMatchObject({ source: "node:2", target: "node:4" });
    expect(elements.find((element) => element.data.id === "node:6")?.classes).toBe("offline");
  });

  it("places perspective node at origin, peers on inner ring, multi-hop on outer ring, and offline below", () => {
    const status: TopologyStatus = {
      nodeId: "1",
      enabled: true,
      topologyGeneration: "5",
      peers: [
        { nodeId: "2", connected: true, transport: "tcp_mtls" },
        { nodeId: "3", connected: false, transport: "websocket" },
      ],
      routes: [],
    };
    const elements = graphElements(status, [
      { destinationNodeId: "2", nextHopNodeId: "2", reachable: true, trafficClass: "transient_interactive", outboundTransport: "tcp_mtls", pathClass: "direct", estimatedCost: "10" },
      { destinationNodeId: "4", nextHopNodeId: "2", reachable: true, trafficClass: "transient_interactive", outboundTransport: "tcp_mtls", pathClass: "same_transport_forward", estimatedCost: "25" },
      { destinationNodeId: "6", nextHopNodeId: "", reachable: false, trafficClass: "transient_interactive", outboundTransport: "", pathClass: "", estimatedCost: "0" },
    ]);
    const pos = computeRadialPositions(elements, "1");
    expect(pos["node:1"]).toEqual({ x: 0, y: 0 });
    const dist = (id: string) => Math.hypot(pos[id].x, pos[id].y);
    expect(dist("node:2")).toBeGreaterThan(100);
    expect(dist("node:4")).toBeGreaterThan(dist("node:2"));
    expect(pos["node:3"].y).toBeGreaterThan(pos["node:2"].y);
    expect(pos["node:6"].y).toBe(pos["node:3"].y);
  });

  it("highlights the full multi-hop path when selecting a destination node or route edge", () => {
    const status: TopologyStatus = {
      nodeId: "1",
      enabled: true,
      topologyGeneration: "5",
      peers: [
        { nodeId: "2", connected: true, transport: "tcp_mtls" },
        { nodeId: "9", connected: true, transport: "websocket" },
      ],
      routes: [],
    };
    const elements = graphElements(status, [
      { destinationNodeId: "2", nextHopNodeId: "2", reachable: true, trafficClass: "control_query", outboundTransport: "tcp_mtls", pathClass: "direct", estimatedCost: "10" },
      { destinationNodeId: "9", nextHopNodeId: "9", reachable: true, trafficClass: "control_query", outboundTransport: "websocket", pathClass: "direct", estimatedCost: "20" },
      { destinationNodeId: "4", nextHopNodeId: "2", reachable: true, trafficClass: "control_query", outboundTransport: "tcp_mtls", pathClass: "same_transport_forward", estimatedCost: "30" },
    ]);
    const relatedForDest = relatedElementIds(elements, "1", "node:4");
    expect([...relatedForDest].sort()).toEqual(["link:2", "node:1", "node:2", "node:4", "route:4"]);
    const relatedForEdge = relatedElementIds(elements, "1", "route:4");
    expect([...relatedForEdge].sort()).toEqual(["link:2", "node:1", "node:2", "node:4", "route:4"]);
  });

  it("formats traffic classes, path classes, and transports in Chinese and sorts logically", () => {
    expect(sortTrafficClasses(["snapshot_bulk", "transient_interactive", "point_to_point_stream", "control_query"]))
      .toEqual(["transient_interactive", "control_query", "point_to_point_stream", "snapshot_bulk"]);
    expect(formatTrafficClass("point_to_point_stream")).toBe("点对点流");
    expect(formatPathClass("cross_transport_bridge")).toBe("跨传输桥接");
    expect(formatTransport("tcp_mtls")).toBe("TCP mTLS");
  });
});
