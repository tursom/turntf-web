import type { MeshAdjacency, MeshRoute, TopologyStatus } from "@/api/topology";
import type { ElementDefinition } from "cytoscape";

export const trafficLabels: Record<string, string> = {
  transient_interactive: "实时交互",
  control_critical: "关键控制",
  control_query: "控制查询",
  replication_stream: "复制流",
  point_to_point_stream: "点对点流",
  snapshot_bulk: "快照传输",
  consensus: "共识消息",
};

const trafficOrder = [
  "transient_interactive",
  "control_critical",
  "control_query",
  "replication_stream",
  "point_to_point_stream",
  "snapshot_bulk",
  "consensus",
];

export const pathClassLabels: Record<string, string> = {
  direct: "直连",
  same_transport_forward: "同传输转发",
  cross_transport_bridge: "跨传输桥接",
  native_relay: "原生中继",
  unspecified: "未指定",
};

export const transportLabels: Record<string, string> = {
  tcp_mtls: "TCP mTLS",
  websocket: "WebSocket",
  libp2p: "libp2p",
  zeromq: "ZeroMQ",
  unspecified: "未指定",
};

export const dispositionLabels: Record<string, string> = {
  allow: "允许",
  discourage: "降权",
  deny: "拒绝",
  unspecified: "默认允许",
};

export function formatTrafficClass(value: string): string {
  return trafficLabels[value] ?? (value || "未知");
}

export function formatPathClass(value: string): string {
  return pathClassLabels[value] ?? (value || "未知");
}

export function formatTransport(value: string): string {
  return transportLabels[value] ?? (value || "未知");
}

export function formatDisposition(value: string): string {
  return dispositionLabels[value] ?? (value || "默认");
}

export function sortTrafficClasses(classes: string[]): string[] {
  return [...new Set(classes)].sort((a, b) => {
    const ai = trafficOrder.indexOf(a);
    const bi = trafficOrder.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b, "en");
  });
}

export function compareNumericStrings(a: string, b: string): number {
  const aValid = /^\d+$/.test(a);
  const bValid = /^\d+$/.test(b);
  if (aValid && bValid) {
    const left = BigInt(a);
    const right = BigInt(b);
    return left < right ? -1 : left > right ? 1 : 0;
  }
  if (aValid) return -1;
  if (bValid) return 1;
  return a.localeCompare(b, "en", { numeric: true });
}

export function routesForClass(status: TopologyStatus, trafficClass: string): MeshRoute[] {
  return status.routes
    .filter((route) => route.trafficClass === trafficClass && route.destinationNodeId !== status.nodeId)
    .sort((a, b) => compareNumericStrings(a.destinationNodeId, b.destinationNodeId));
}

export function costWidth(cost: string, maxCost: bigint): number {
  if (!maxCost || !/^\d+$/.test(cost)) return 0;
  const value = BigInt(cost);
  return Number((value * 100n) / maxCost);
}

export function bestAdjacencyForPeer(status: TopologyStatus, remoteNodeId: string): MeshAdjacency | undefined {
  const matches = (status.adjacencies ?? []).filter((adj) => adj.remoteNodeId === remoteNodeId);
  if (matches.length === 0) return undefined;
  return [...matches].sort((a, b) => {
    if (a.established !== b.established) return a.established ? -1 : 1;
    if (a.rttMs > 0 && b.rttMs > 0) return a.rttMs - b.rttMs;
    if (a.rttMs > 0) return -1;
    if (b.rttMs > 0) return 1;
    return a.transport.localeCompare(b.transport);
  })[0];
}

export function graphElements(status: TopologyStatus, routes: MeshRoute[]): ElementDefinition[] {
  const elements: ElementDefinition[] = [
    {
      data: {
        id: `node:${status.nodeId}`,
        nodeId: status.nodeId,
        label: shortId(status.nodeId),
        kind: "local",
      },
      classes: "local",
    },
  ];
  const peers = new Map(
    status.peers
      .filter((peer) => peer.nodeId && peer.nodeId !== status.nodeId)
      .map((peer) => [peer.nodeId, peer]),
  );
  const routeById = new Map(routes.map((route) => [route.destinationNodeId, route]));
  const maxCost = routes.reduce(
    (max, route) =>
      route.reachable && /^\d+$/.test(route.estimatedCost) && BigInt(route.estimatedCost) > max
        ? BigInt(route.estimatedCost)
        : max,
    0n,
  );

  for (const peer of peers.values()) {
    const adjacency = bestAdjacencyForPeer(status, peer.nodeId);
    const route = routeById.get(peer.nodeId);
    elements.push({
      data: {
        id: `node:${peer.nodeId}`,
        nodeId: peer.nodeId,
        label: shortId(peer.nodeId),
        kind: "peer",
        connected: peer.connected,
        transport: peer.transport || adjacency?.transport || "",
        rttMs: adjacency?.established && adjacency.rttMs > 0 ? adjacency.rttMs : undefined,
        route,
      },
      classes: peer.connected ? "peer" : "offline",
    });
    if (peer.connected) {
      const rttTag = adjacency?.established && adjacency.rttMs > 0 ? `${adjacency.rttMs}ms` : "";
      const costTag = route?.reachable ? `权重 ${shortCost(route.estimatedCost)}` : "";
      const costLabel = [rttTag, costTag].filter(Boolean).join(" · ");
      elements.push({
        data: {
          id: `link:${peer.nodeId}`,
          source: `node:${status.nodeId}`,
          target: `node:${peer.nodeId}`,
          kind: "connection",
          cost: route?.reachable ? route.estimatedCost : "",
          rttMs: adjacency?.established && adjacency.rttMs > 0 ? adjacency.rttMs : undefined,
          transport: peer.transport || adjacency?.transport || "",
          route,
          costLabel,
          weight: route?.reachable ? costWidth(route.estimatedCost, maxCost) : 0,
        },
        classes: "connection",
      });
    }
  }

  for (const route of routes) {
    if (peers.has(route.destinationNodeId)) continue;
    elements.push({
      data: {
        id: `node:${route.destinationNodeId}`,
        nodeId: route.destinationNodeId,
        label: shortId(route.destinationNodeId),
        kind: "destination",
        route,
      },
      classes: route.reachable ? "destination" : "offline",
    });
    // A next hop is a known connection, not proof of a physical link to the destination.
    if (route.reachable && peers.get(route.nextHopNodeId)?.connected) {
      elements.push({
        data: {
          id: `route:${route.destinationNodeId}`,
          source: `node:${route.nextHopNodeId}`,
          target: `node:${route.destinationNodeId}`,
          kind: "route",
          cost: route.estimatedCost,
          costLabel: `权重 ${shortCost(route.estimatedCost)}`,
          weight: costWidth(route.estimatedCost, maxCost),
          route,
        },
        classes: "route",
      });
    }
  }
  return elements;
}

export interface NodePosition {
  x: number;
  y: number;
}

/**
 * 为以视角节点为中心的拓扑图计算稳定的同心辐射布局：
 * - 中心为当前视角节点；
 * - 内圈为已连接对等节点；
 * - 外圈为经由对应下一跳可达的多跳目的节点（对齐到其下一跳的扇区，避免连线交叉）；
 * - 离线/不可达节点统一整理在下方区域，避免在力导向中飘远而压缩主体视图。
 */
export function computeRadialPositions(
  elements: ElementDefinition[],
  localNodeId: string,
): Record<string, NodePosition> {
  const positions: Record<string, NodePosition> = {};
  const localId = `node:${localNodeId}`;
  positions[localId] = { x: 0, y: 0 };

  const nodes = elements.filter((el) => !el.data.source);
  const edges = elements.filter((el) => Boolean(el.data.source));

  const connectedPeers: string[] = [];
  const offlineNodes: string[] = [];
  const otherConnected: string[] = [];
  const multiHopByNextHop = new Map<string, string[]>();

  const peerParentByDest = new Map<string, string>();
  for (const edge of edges) {
    if (edge.data.kind === "route" && typeof edge.data.source === "string" && typeof edge.data.target === "string") {
      peerParentByDest.set(edge.data.target, edge.data.source);
    }
  }

  for (const node of nodes) {
    const id = String(node.data.id ?? "");
    if (!id || id === localId) continue;
    const cls = String(node.classes ?? "").split(/\s+/);
    if (cls.includes("offline")) {
      offlineNodes.push(id);
      continue;
    }
    if (node.data.kind === "peer") {
      connectedPeers.push(id);
      continue;
    }
    const parent = peerParentByDest.get(id);
    if (parent) {
      const list = multiHopByNextHop.get(parent) ?? [];
      list.push(id);
      multiHopByNextHop.set(parent, list);
    } else {
      otherConnected.push(id);
    }
  }

  const sortByNodeId = (a: string, b: string) =>
    compareNumericStrings(a.replace(/^node:/, ""), b.replace(/^node:/, ""));
  connectedPeers.sort(sortByNodeId);
  offlineNodes.sort(sortByNodeId);
  otherConnected.sort(sortByNodeId);
  for (const list of multiHopByNextHop.values()) list.sort(sortByNodeId);

  // Give peers with multi-hop children proportionally more angular room.
  const peerWeights = connectedPeers.map((id) => Math.max(1, (multiHopByNextHop.get(id)?.length ?? 0) * 0.7 + 0.6));
  const totalWeight = peerWeights.reduce((sum, w) => sum + w, 0) || 1;
  const r1 = Math.max(165, Math.min(260, 120 + connectedPeers.length * 24));
  const r2 = r1 + 155;

  let cursorAngle = -Math.PI / 2;
  let maxConnectedY = 0;

  connectedPeers.forEach((peerId, index) => {
    const span = (peerWeights[index] / totalWeight) * Math.PI * 2;
    const midAngle = cursorAngle + span / 2;
    const x = Math.cos(midAngle) * r1;
    const y = Math.sin(midAngle) * r1;
    positions[peerId] = { x, y };
    if (y > maxConnectedY) maxConnectedY = y;

    const children = multiHopByNextHop.get(peerId) ?? [];
    if (children.length > 0) {
      const childSpan = Math.min(span * 0.82, Math.max(0.45, children.length * 0.34));
      children.forEach((childId, childIdx) => {
        const ratio = children.length === 1 ? 0 : childIdx / (children.length - 1) - 0.5;
        const angle = midAngle + ratio * childSpan;
        const cx = Math.cos(angle) * r2;
        const cy = Math.sin(angle) * r2;
        positions[childId] = { x: cx, y: cy };
        if (cy > maxConnectedY) maxConnectedY = cy;
      });
    }
    cursorAngle += span;
  });

  if (otherConnected.length > 0) {
    const rOther = connectedPeers.length > 0 ? r2 : 175;
    otherConnected.forEach((id, idx) => {
      const angle = -Math.PI / 2 + (idx / otherConnected.length) * Math.PI * 2 + 0.35;
      const ox = Math.cos(angle) * rOther;
      const oy = Math.sin(angle) * rOther;
      positions[id] = { x: ox, y: oy };
      if (oy > maxConnectedY) maxConnectedY = oy;
    });
  }

  if (offlineNodes.length > 0) {
    const spacing = 128;
    const perRow = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(offlineNodes.length * 2))));
    const baseY = Math.max(maxConnectedY, connectedPeers.length > 0 ? r1 : 60) + 135;
    offlineNodes.forEach((id, idx) => {
      const row = Math.floor(idx / perRow);
      const col = idx % perRow;
      const countInRow = Math.min(perRow, offlineNodes.length - row * perRow);
      const x = (col - (countInRow - 1) / 2) * spacing;
      const y = baseY + row * 105;
      positions[id] = { x, y };
    });
  }

  return positions;
}

/**
 * 计算与当前选中节点或连线直接关联的拓扑元素集合，用于在图中高亮完整路径并淡化无关元素。
 */
export function relatedElementIds(
  elements: ElementDefinition[],
  localNodeId: string,
  selectedId: string | null,
): Set<string> {
  const result = new Set<string>();
  if (!selectedId) return result;
  const localId = `node:${localNodeId}`;
  const byId = new Map(elements.map((el) => [String(el.data.id ?? ""), el]));
  const selected = byId.get(selectedId);
  if (!selected) return result;

  result.add(selectedId);
  const edges = elements.filter((el) => Boolean(el.data.source));

  if (selected.data.source !== undefined) {
    const src = String(selected.data.source);
    const tgt = String(selected.data.target);
    result.add(src);
    result.add(tgt);
    // If this is a multi-hop route edge (nextHop -> dest), also include local -> nextHop.
    if (selected.data.kind === "route" && src !== localId) {
      result.add(localId);
      for (const edge of edges) {
        if (edge.data.source === localId && edge.data.target === src) {
          result.add(String(edge.data.id));
        }
      }
    }
    return result;
  }

  // Selected is a node.
  for (const edge of edges) {
    const src = String(edge.data.source);
    const tgt = String(edge.data.target);
    if (src === selectedId || tgt === selectedId) {
      result.add(String(edge.data.id));
      result.add(src);
      result.add(tgt);
      // If selected is a multi-hop destination reached via nextHop, also highlight local -> nextHop.
      if (edge.data.kind === "route" && tgt === selectedId && src !== localId) {
        result.add(localId);
        for (const upstream of edges) {
          if (upstream.data.source === localId && upstream.data.target === src) {
            result.add(String(upstream.data.id));
          }
        }
      }
    }
  }
  return result;
}

export function shortId(id: string): string {
  return id.length > 15 ? `${id.slice(0, 5)}…${id.slice(-7)}` : id;
}

function shortCost(cost: string): string {
  return cost.length > 9 ? `${cost.slice(0, 6)}…` : cost;
}
