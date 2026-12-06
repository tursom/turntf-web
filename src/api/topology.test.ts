import { afterEach, describe, expect, it, vi } from "vitest";
import { getTopologyStatus } from "./topology";

afterEach(() => vi.unstubAllGlobals());

describe("getTopologyStatus", () => {
  it("preserves int64 node IDs and costs without rounding", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(`{
      "node_id": 9223372036854775807,
      "mesh": {"enabled": true, "topology_generation": 9, "routes": [{
        "destination_node_id": 9223372036854775806, "traffic_class": "control_query",
        "reachable": true, "next_hop_node_id": 9223372036854775805,
        "estimated_cost": 9223372036854775804, "outbound_transport": "websocket", "path_class": "same_transport_forward"
      }]},
      "peers": [{"node_id": 9223372036854775805, "connected": true, "transport": "websocket"}]
    }`));
    vi.stubGlobal("fetch", fetchMock);
    const result = await getTopologyStatus("test-token");
    expect(fetchMock).toHaveBeenCalledWith("/api/ops/status", { headers: { Authorization: "Bearer test-token" } });
    expect(result.nodeId).toBe("9223372036854775807");
    expect(result.peers[0].nodeId).toBe("9223372036854775805");
    expect(result.routes[0]).toMatchObject({ destinationNodeId: "9223372036854775806", estimatedCost: "9223372036854775804" });
  });

  it("rejects errors and missing mesh status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })));
    await expect(getTopologyStatus("token")).rejects.toThrow("forbidden");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"node_id":1}')));
    await expect(getTopologyStatus("token")).rejects.toThrow("缺少 mesh");
  });

  it("treats an omitted estimated cost as zero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(`{"node_id":1,"mesh":{"enabled":true,"routes":[
      {"destination_node_id":2,"traffic_class":"control_query","reachable":true}
    ]}}`)));
    expect((await getTopologyStatus("token")).routes[0].estimatedCost).toBe("0");
  });

  it("queries a selected node through the same-origin status proxy", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"node_id":2,"mesh":{"enabled":true,"routes":[]}}'));
    vi.stubGlobal("fetch", fetchMock);
    expect((await getTopologyStatus("token", "2")).nodeId).toBe("2");
    expect(fetchMock).toHaveBeenCalledWith("/ui-api/topology/2", { headers: { Authorization: "Bearer token" } });
  });

  it("parses mesh adjacencies, TCP metrics, capabilities and node settings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`{
          "node_id": 1,
          "mesh": {
            "enabled": true,
            "forwarding_enabled": true,
            "bridge_enabled": false,
            "node_fee_weight": 50,
            "topology_generation": 12,
            "transport_capabilities": [{
              "transport": "tcp_mtls",
              "inbound_enabled": true,
              "outbound_enabled": false,
              "advertised_endpoints": ["10.0.0.1:9000"]
            }],
            "adjacencies": [{
              "remote_node_id": 9223372036854775800,
              "transport": "tcp_mtls",
              "inbound": true,
              "established": true,
              "rtt_ms": 18,
              "jitter_ms": 3,
              "probe_interval_ms": 5000,
              "tcp": {
                "congestion": "bbr",
                "rtt_us": 18200,
                "min_rtt_us": 16000,
                "segs_out": 1000,
                "total_retrans": 2
              }
            }],
            "routes": []
          },
          "peers": []
        }`),
      ),
    );
    const result = await getTopologyStatus("token");
    expect(result.forwardingEnabled).toBe(true);
    expect(result.bridgeEnabled).toBe(false);
    expect(result.nodeFeeWeight).toBe("50");
    expect(result.transportCapabilities).toHaveLength(1);
    expect(result.transportCapabilities?.[0]).toMatchObject({
      transport: "tcp_mtls",
      inboundEnabled: true,
      outboundEnabled: false,
    });
    expect(result.adjacencies?.[0]).toMatchObject({
      remoteNodeId: "9223372036854775800",
      transport: "tcp_mtls",
      inbound: true,
      established: true,
      rttMs: 18,
      jitterMs: 3,
      tcp: { congestion: "bbr", minRttUs: 16000, segsOut: 1000, totalRetrans: 2 },
    });
  });
});
