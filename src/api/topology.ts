import { parseJson } from "@tursom/turntf-web-sdk";
import { getApiUrl } from "./client";
import { wrappedFetch } from "./fetchWrapper";

export interface MeshRoute {
  destinationNodeId: string;
  trafficClass: string;
  reachable: boolean;
  nextHopNodeId: string;
  outboundTransport: string;
  pathClass: string;
  estimatedCost: string;
}

export interface MeshTCPInfo {
  congestion: string;
  rttUs: number;
  rttVarUs: number;
  minRttUs: number;
  sndCwnd: number;
  sndMss: number;
  unacked: number;
  notSentBytes: number;
  bytesSent: string;
  bytesRetrans: string;
  segsOut: number;
  totalRetrans: number;
  deliveryRateBps: string;
  pacingRateBps: string;
}

export interface MeshAdjacency {
  remoteNodeId: string;
  transport: string;
  inbound: boolean;
  established: boolean;
  rttMs: number;
  jitterMs: number;
  probeIntervalMs: number;
  tcp?: MeshTCPInfo;
}

export interface MeshTransportCapability {
  transport: string;
  inboundEnabled: boolean;
  outboundEnabled: boolean;
  nativeRelayClientEnabled: boolean;
  nativeRelayServiceEnabled: boolean;
  advertisedEndpoints: string[];
}

export interface MeshTrafficRule {
  trafficClass: string;
  disposition: string;
}

export interface TopologyPeer {
  nodeId: string;
  connected: boolean;
  transport: string;
  sessionDirection?: string;
  source?: string;
  configuredUrl?: string;
  discoveredUrl?: string;
  discoveryState?: string;
}

export interface TopologyStatus {
  nodeId: string;
  enabled: boolean;
  topologyGeneration: string;
  forwardingEnabled?: boolean;
  bridgeEnabled?: boolean;
  nodeFeeWeight?: string;
  transportCapabilities?: MeshTransportCapability[];
  trafficRules?: MeshTrafficRule[];
  adjacencies?: MeshAdjacency[];
  peers: TopologyPeer[];
  routes: MeshRoute[];
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function num(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function optionalBool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function parseTCPInfo(value: unknown): MeshTCPInfo | undefined {
  if (!value || typeof value !== "object") return undefined;
  return {
    congestion: text(field(value, "congestion")),
    rttUs: num(field(value, "rtt_us")),
    rttVarUs: num(field(value, "rttvar_us")),
    minRttUs: num(field(value, "min_rtt_us")),
    sndCwnd: num(field(value, "snd_cwnd")),
    sndMss: num(field(value, "snd_mss")),
    unacked: num(field(value, "unacked")),
    notSentBytes: num(field(value, "notsent_bytes")),
    bytesSent: text(field(value, "bytes_sent") ?? 0),
    bytesRetrans: text(field(value, "bytes_retrans") ?? 0),
    segsOut: num(field(value, "segs_out")),
    totalRetrans: num(field(value, "total_retrans")),
    deliveryRateBps: text(field(value, "delivery_rate_bps") ?? 0),
    pacingRateBps: text(field(value, "pacing_rate_bps") ?? 0),
  };
}

export function topologyFromHTTP(value: unknown): TopologyStatus {
  const mesh = field(value, "mesh");
  if (!mesh || typeof mesh !== "object") throw new Error("运维状态缺少 mesh 数据");
  const peers = field(value, "peers");
  const routes = field(mesh, "routes");
  const adjacencies = field(mesh, "adjacencies");
  const capabilities = field(mesh, "transport_capabilities");
  const trafficRules = field(mesh, "traffic_rules");
  const rawFeeWeight = field(mesh, "node_fee_weight");

  return {
    nodeId: text(field(value, "node_id")),
    enabled: field(mesh, "enabled") === true,
    topologyGeneration: text(field(mesh, "topology_generation")),
    forwardingEnabled: optionalBool(field(mesh, "forwarding_enabled")),
    bridgeEnabled: optionalBool(field(mesh, "bridge_enabled")),
    nodeFeeWeight: rawFeeWeight == null ? undefined : text(rawFeeWeight),
    transportCapabilities: Array.isArray(capabilities)
      ? capabilities.map((cap) => ({
          transport: text(field(cap, "transport")),
          inboundEnabled: field(cap, "inbound_enabled") === true,
          outboundEnabled: field(cap, "outbound_enabled") === true,
          nativeRelayClientEnabled: field(cap, "native_relay_client_enabled") === true,
          nativeRelayServiceEnabled: field(cap, "native_relay_service_enabled") === true,
          advertisedEndpoints: Array.isArray(field(cap, "advertised_endpoints"))
            ? (field(cap, "advertised_endpoints") as unknown[]).map(text).filter(Boolean)
            : [],
        }))
      : [],
    trafficRules: Array.isArray(trafficRules)
      ? trafficRules.map((rule) => ({
          trafficClass: text(field(rule, "traffic_class")),
          disposition: text(field(rule, "disposition")),
        }))
      : [],
    adjacencies: Array.isArray(adjacencies)
      ? adjacencies.map((adj) => ({
          remoteNodeId: text(field(adj, "remote_node_id")),
          transport: text(field(adj, "transport")),
          inbound: field(adj, "inbound") === true,
          established: field(adj, "established") === true,
          rttMs: num(field(adj, "rtt_ms")),
          jitterMs: num(field(adj, "jitter_ms")),
          probeIntervalMs: num(field(adj, "probe_interval_ms")),
          tcp: parseTCPInfo(field(adj, "tcp")),
        }))
      : [],
    peers: (Array.isArray(peers) ? peers : []).map((peer) => {
      const sessionDirection = text(field(peer, "session_direction"));
      const source = text(field(peer, "source"));
      const configuredUrl = text(field(peer, "configured_url"));
      const discoveredUrl = text(field(peer, "discovered_url"));
      const discoveryState = text(field(peer, "discovery_state"));
      return {
        nodeId: text(field(peer, "node_id")),
        connected: field(peer, "connected") === true,
        transport: text(field(peer, "transport")),
        ...(sessionDirection ? { sessionDirection } : {}),
        ...(source ? { source } : {}),
        ...(configuredUrl ? { configuredUrl } : {}),
        ...(discoveredUrl ? { discoveredUrl } : {}),
        ...(discoveryState ? { discoveryState } : {}),
      };
    }),
    routes: (Array.isArray(routes) ? routes : []).map((route) => ({
      destinationNodeId: text(field(route, "destination_node_id")),
      trafficClass: text(field(route, "traffic_class")),
      reachable: field(route, "reachable") === true,
      nextHopNodeId: text(field(route, "next_hop_node_id")),
      outboundTransport: text(field(route, "outbound_transport")),
      pathClass: text(field(route, "path_class")),
      estimatedCost: text(field(route, "estimated_cost") ?? 0),
    })),
  };
}

export async function getTopologyStatus(token: string, nodeId?: string): Promise<TopologyStatus> {
  const path = nodeId ? `/ui-api/topology/${encodeURIComponent(nodeId)}` : `${getApiUrl()}/ops/status`;
  const response = await wrappedFetch(path, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const body = await response.text();
    try { throw new Error((JSON.parse(body) as { error?: string }).error ?? body); }
    catch (error) { if (error instanceof SyntaxError) throw new Error(body); throw error; }
  }
  return topologyFromHTTP(parseJson(await response.text()));
}
