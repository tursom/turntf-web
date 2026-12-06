import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Divider, Segmented, Select, Space, Tag, Tooltip, Typography } from "antd";
import {
  AimOutlined,
  CloseOutlined,
  CompressOutlined,
  ExpandOutlined,
  ExperimentOutlined,
  MinusOutlined,
  PlusOutlined,
  ReloadOutlined,
  SwapOutlined,
  TagOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import cytoscape, { type Core, type StylesheetStyle } from "cytoscape";
import type { MeshAdjacency, MeshRoute, TopologyStatus } from "@/api/topology";
import type { MessageTrace, TraceEvent } from "@/api/traces";
import { useTheme } from "@/context/ThemeContext";
import {
  computeRadialPositions,
  formatPathClass,
  formatTrafficClass,
  formatTransport,
  graphElements,
  relatedElementIds,
  shortId,
  sortTrafficClasses,
} from "./topologyModel";
import { observedGraphElements, stageLabels } from "./traceModel";

type LayoutMode = "radial" | "cose";
type GraphData = Record<string, unknown>;

export interface RouteGraphProps {
  status: TopologyStatus;
  routes: MeshRoute[];
  trafficClass?: string;
  trace?: MessageTrace;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  focusRequest?: { nodeId: string; nonce: number } | null;
  onSwitchPerspective?: (nodeId: string) => void;
  onProbeNode?: (nodeId: string) => void;
  onViewOnlineUsers?: (nodeId: string) => void;
  probePending?: boolean;
}

function buildGraphStyle(isDark: boolean, showEdgeLabels: boolean): StylesheetStyle[] {
  const labelBg = isDark ? "#151c27" : "#ffffff";
  const textColor = isDark ? "#e2e8f0" : "#1e293b";
  const edgeTextColor = isDark ? "#cbd5e1" : "#475569";

  return [
    {
      selector: "node",
      style: {
        width: 50,
        height: 50,
        "background-color": isDark ? "#1e293b" : "#ffffff",
        "border-width": 2,
        "border-color": isDark ? "#475569" : "#94a3b8",
        label: "data(label)",
        "font-size": 11,
        color: textColor,
        "text-valign": "bottom",
        "text-margin-y": 8,
        "text-background-color": labelBg,
        "text-background-opacity": 0.92,
        "text-background-padding": "3px",
        "text-background-shape": "roundrectangle",
        "text-max-width": "104px",
        "text-wrap": "ellipsis",
        "transition-property": "opacity, border-width, border-color",
        "transition-duration": 140,
      },
    },
    {
      selector: "node.local",
      style: {
        width: 66,
        height: 66,
        "background-color": isDark ? "#0d3b2f" : "#d8f3e9",
        "border-color": isDark ? "#22c55e" : "#0f8a69",
        "border-width": 3.5,
        "font-weight": "bold",
        "font-size": 12,
      },
    },
    {
      selector: "node.peer",
      style: {
        "background-color": isDark ? "#143533" : "#e6f6f1",
        "border-color": isDark ? "#2dd4bf" : "#259a7d",
      },
    },
    {
      selector: "node.destination",
      style: {
        width: 46,
        height: 46,
        "background-color": isDark ? "#3b2c15" : "#fff4df",
        "border-color": isDark ? "#f59e0b" : "#c78529",
      },
    },
    {
      selector: "node.offline",
      style: {
        width: 44,
        height: 44,
        "background-color": isDark ? "#1b2230" : "#f1f5f9",
        "border-color": isDark ? "#475569" : "#94a3b8",
        "border-style": "dashed",
        color: isDark ? "#64748b" : "#64748b",
      },
    },
    {
      selector: "node.observed",
      style: {
        "background-color": isDark ? "#172d4a" : "#e2effa",
        "border-color": isDark ? "#3b82f6" : "#1271ad",
      },
    },
    {
      selector: "node.trace-node",
      style: {
        "border-color": isDark ? "#3b82f6" : "#1271ad",
        "border-width": 4,
      },
    },
    {
      selector: "edge",
      style: {
        "curve-style": "bezier",
        "line-color": isDark ? "#2dd4bf" : "#259a7d",
        width: "mapData(weight, 0, 100, 2, 5)",
        "target-arrow-shape": "none",
        label: showEdgeLabels ? "data(costLabel)" : "",
        "font-size": 10,
        color: edgeTextColor,
        "text-rotation": "autorotate",
        "text-margin-y": -9,
        "text-background-color": labelBg,
        "text-background-opacity": 0.9,
        "text-background-padding": "2px",
        "text-background-shape": "roundrectangle",
        "transition-property": "opacity, line-color, width",
        "transition-duration": 140,
      },
    },
    {
      selector: "edge.route",
      style: {
        "line-color": isDark ? "#f59e0b" : "#c78529",
        "line-style": "dashed",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#f59e0b" : "#c78529",
        "arrow-scale": 0.9,
      },
    },
    {
      selector: "edge.trace-confirmed, edge.trace-replica",
      style: {
        "line-color": isDark ? "#3b82f6" : "#1271ad",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#3b82f6" : "#1271ad",
        width: 4.5,
        "z-index": 20,
        label: "data(label)",
      },
    },
    {
      selector: "edge.trace-unconfirmed",
      style: {
        "line-color": isDark ? "#e879a9" : "#9d466d",
        "line-style": "dashed",
        "target-arrow-shape": "triangle",
        "target-arrow-color": isDark ? "#e879a9" : "#9d466d",
        width: 4,
        "z-index": 20,
        label: "data(label)",
      },
    },
    {
      selector: ".dimmed",
      style: {
        opacity: 0.2,
      },
    },
    {
      selector: "edge.highlighted",
      style: {
        "z-index": 15,
        label: "data(costLabel)",
      },
    },
    {
      selector: "edge.trace-confirmed.highlighted, edge.trace-replica.highlighted, edge.trace-unconfirmed.highlighted",
      style: {
        "z-index": 25,
        label: "data(label)",
      },
    },
    {
      selector: ":selected",
      style: {
        "overlay-opacity": 0,
        "border-color": isDark ? "#60a5fa" : "#2563eb",
        "border-width": 4.5,
        "line-color": isDark ? "#60a5fa" : "#2563eb",
        "target-arrow-color": isDark ? "#60a5fa" : "#2563eb",
      },
    },
  ];
}

function formatMicrosMs(us: number): string {
  if (!us) return "-";
  return `${(us / 1000).toFixed(1)} ms`;
}

function AdjacencyCard({ adj }: { adj: MeshAdjacency }) {
  const retransRate =
    adj.tcp && adj.tcp.segsOut > 0 ? `${((adj.tcp.totalRetrans / adj.tcp.segsOut) * 100).toFixed(2)}%` : null;
  return (
    <div className="topology-adj-card">
      <div className="topology-adj-head">
        <Space size={4} wrap>
          <Tag color="blue" bordered={false} style={{ margin: 0 }}>
            {formatTransport(adj.transport)}
          </Tag>
          <Tag bordered={false} style={{ margin: 0 }}>
            {adj.inbound ? "入站" : "出站"}
          </Tag>
        </Space>
        <Tag color={adj.established ? "success" : "default"} style={{ margin: 0 }}>
          {adj.established ? "已建立" : "未建立"}
        </Tag>
      </div>
      <div className="topology-adj-metrics mono">
        <span>RTT {adj.rttMs > 0 ? `${adj.rttMs} ms` : "-"}</span>
        <span>抖动 {adj.jitterMs > 0 ? `${adj.jitterMs} ms` : "0 ms"}</span>
      </div>
      {adj.tcp && (
        <div className="topology-adj-tcp">
          <span>拥塞 {adj.tcp.congestion || "-"}</span>
          <span>最小RTT {formatMicrosMs(adj.tcp.minRttUs)}</span>
          {retransRate && <span>重传 {retransRate}</span>}
        </div>
      )}
    </div>
  );
}

function OverviewPanel({
  status,
  routes,
  onJumpNode,
}: {
  status: TopologyStatus;
  routes: MeshRoute[];
  onJumpNode: (nodeId: string) => void;
}) {
  const connectedPeers = status.peers.filter((p) => p.connected && p.nodeId !== status.nodeId);
  const offlinePeers = status.peers.filter((p) => !p.connected && p.nodeId !== status.nodeId);
  const unreachableRoutes = routes.filter((r) => !r.reachable);
  const reachableCount = routes.length - unreachableRoutes.length;
  const capabilities = status.transportCapabilities ?? [];

  return (
    <div className="topology-details">
      <div className="topology-details-header">
        <Typography.Title level={5} style={{ margin: 0 }}>
          视角节点概览
        </Typography.Title>
        <Tag color="success" style={{ margin: 0 }}>
          当前视角
        </Tag>
      </div>

      <dl>
        <div>
          <dt>节点 ID</dt>
          <dd>
            <Typography.Text copyable={{ text: status.nodeId }} className="mono">
              {status.nodeId}
            </Typography.Text>
          </dd>
        </div>
        <div>
          <dt>路由概况</dt>
          <dd>
            <Space size={6} wrap>
              <Tag color="cyan" bordered={false} style={{ margin: 0 }}>
                直连 {connectedPeers.length}/{connectedPeers.length + offlinePeers.length}
              </Tag>
              <Tag color="success" bordered={false} style={{ margin: 0 }}>
                可达 {reachableCount}
              </Tag>
              {unreachableRoutes.length > 0 && (
                <Tag color="error" bordered={false} style={{ margin: 0 }}>
                  不可达 {unreachableRoutes.length}
                </Tag>
              )}
            </Space>
          </dd>
        </div>
        {(status.forwardingEnabled !== undefined ||
          status.bridgeEnabled !== undefined ||
          status.nodeFeeWeight !== undefined) && (
          <div>
            <dt>Mesh 能力</dt>
            <dd>
              <Space size={6} wrap>
                {status.forwardingEnabled !== undefined && (
                  <Tag color={status.forwardingEnabled ? "blue" : "default"} bordered={false} style={{ margin: 0 }}>
                    转发：{status.forwardingEnabled ? "开启" : "关闭"}
                  </Tag>
                )}
                {status.bridgeEnabled !== undefined && (
                  <Tag color={status.bridgeEnabled ? "purple" : "default"} bordered={false} style={{ margin: 0 }}>
                    桥接：{status.bridgeEnabled ? "开启" : "关闭"}
                  </Tag>
                )}
                {status.nodeFeeWeight !== undefined && (
                  <Tag bordered={false} style={{ margin: 0 }}>
                    费用权重 {status.nodeFeeWeight}
                  </Tag>
                )}
              </Space>
            </dd>
          </div>
        )}
        {capabilities.length > 0 && (
          <div>
            <dt>传输能力</dt>
            <dd>
              <Space size={[4, 6]} wrap>
                {capabilities.map((cap) => {
                  const dir =
                    cap.inboundEnabled && cap.outboundEnabled
                      ? "双向"
                      : cap.inboundEnabled
                        ? "仅入站"
                        : cap.outboundEnabled
                          ? "仅出站"
                          : "停用";
                  return (
                    <Tag key={cap.transport} bordered={false} style={{ margin: 0 }}>
                      {formatTransport(cap.transport)} · {dir}
                    </Tag>
                  );
                })}
              </Space>
            </dd>
          </div>
        )}
        {unreachableRoutes.length > 0 && (
          <div>
            <dt>不可达目的节点（点击定位）</dt>
            <dd>
              <Space size={[4, 6]} wrap>
                {unreachableRoutes.slice(0, 6).map((r) => (
                  <Tag
                    key={r.destinationNodeId}
                    color="error"
                    style={{ margin: 0, cursor: "pointer" }}
                    onClick={() => onJumpNode(r.destinationNodeId)}
                  >
                    {shortId(r.destinationNodeId)}
                  </Tag>
                ))}
                {unreachableRoutes.length > 6 && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    +{unreachableRoutes.length - 6}
                  </Typography.Text>
                )}
              </Space>
            </dd>
          </div>
        )}
      </dl>

      <Typography.Paragraph type="secondary" className="topology-details-hint">
        点击图中节点或下方表格行，可高亮路径并执行快捷操作；双击远端节点可直接切换视角。
      </Typography.Paragraph>
    </div>
  );
}

function SelectionDetails({
  data,
  status,
  routes,
  trafficClass,
  onClear,
  onJumpNode,
  onSwitchPerspective,
  onProbeNode,
  onViewOnlineUsers,
  probePending,
}: {
  data: GraphData;
  status: TopologyStatus;
  routes: MeshRoute[];
  trafficClass?: string;
  onClear: () => void;
  onJumpNode: (nodeId: string) => void;
  onSwitchPerspective?: (nodeId: string) => void;
  onProbeNode?: (nodeId: string) => void;
  onViewOnlineUsers?: (nodeId: string) => void;
  probePending?: boolean;
}) {
  const isEdge = data.source !== undefined;

  if (isEdge) {
    const sourceId = String(data.source).replace(/^node:/, "");
    const targetId = String(data.target).replace(/^node:/, "");
    const route = data.route as MeshRoute | undefined;
    const traceEvent = data.traceEvent as TraceEvent | undefined;
    const kind = String(data.kind ?? "");
    const kindLabel =
      kind === "connection"
        ? "直连对等链路"
        : kind === "trace-confirmed"
          ? "探测转发（两端已观测）"
          : kind === "trace-unconfirmed"
            ? "探测转发（仅发送端观测）"
            : kind === "trace-replica"
              ? "复制对端已记录"
              : "多跳逻辑路由（非物理链路）";
    const kindColor =
      kind === "connection"
        ? "success"
        : kind === "trace-confirmed" || kind === "trace-replica"
          ? "processing"
          : kind === "trace-unconfirmed"
            ? "magenta"
            : "warning";
    const adjacencies =
      kind === "connection"
        ? (status.adjacencies ?? []).filter((adj) => adj.remoteNodeId === targetId)
        : [];

    return (
      <div className="topology-details">
        <div className="topology-details-header">
          <Typography.Title level={5} style={{ margin: 0 }}>
            连线详情
          </Typography.Title>
          <Button type="text" size="small" icon={<CloseOutlined />} aria-label="关闭详情" onClick={onClear} />
        </div>
        <div style={{ marginBottom: 12 }}>
          <Tag color={kindColor}>{kindLabel}</Tag>
        </div>
        <dl>
          <div>
            <dt>来源节点</dt>
            <dd>
              <Button type="link" size="small" className="topology-node-link mono" onClick={() => onJumpNode(sourceId)}>
                节点 {sourceId}
              </Button>
            </dd>
          </div>
          <div>
            <dt>目标节点</dt>
            <dd>
              <Button type="link" size="small" className="topology-node-link mono" onClick={() => onJumpNode(targetId)}>
                节点 {targetId}
              </Button>
            </dd>
          </div>
          {route && (
            <>
              <div>
                <dt>出站传输 / 路径类型</dt>
                <dd>
                  <Space size={4} wrap>
                    <Tag color="blue" bordered={false} style={{ margin: 0 }}>
                      {formatTransport(route.outboundTransport)}
                    </Tag>
                    <Tag bordered={false} style={{ margin: 0 }}>
                      {formatPathClass(route.pathClass)}
                    </Tag>
                  </Space>
                </dd>
              </div>
              <div>
                <dt>估算成本 (权重)</dt>
                <dd className="mono">{route.reachable ? route.estimatedCost : "不可达"}</dd>
              </div>
            </>
          )}
          {traceEvent && (
            <>
              <div>
                <dt>事件阶段</dt>
                <dd>{stageLabels[traceEvent.stage] ?? traceEvent.stage}</dd>
              </div>
              {traceEvent.path && (
                <div>
                  <dt>记录路径</dt>
                  <dd>{traceEvent.path}</dd>
                </div>
              )}
              {traceEvent.reason && (
                <div>
                  <dt>附加说明</dt>
                  <dd>{traceEvent.reason}</dd>
                </div>
              )}
            </>
          )}
        </dl>
        {adjacencies.length > 0 && (
          <>
            <Divider style={{ margin: "12px 0" }} />
            <Typography.Text strong className="topology-section-caption">
              物理邻接 ({adjacencies.length})
            </Typography.Text>
            <div className="topology-adj-list">
              {adjacencies.map((adj, idx) => (
                <AdjacencyCard key={`${adj.transport}-${adj.inbound}-${idx}`} adj={adj} />
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  const id = String(data.nodeId ?? "");
  const isLocal = id === status.nodeId;
  const peer = status.peers.find((item) => item.nodeId === id);
  const route = (data.route as MeshRoute | undefined) ?? routes.find((item) => item.destinationNodeId === id);
  const adjacencies = (status.adjacencies ?? []).filter((adj) => adj.remoteNodeId === id);
  const allClassRoutes = isLocal
    ? []
    : sortTrafficClasses(status.routes.filter((r) => r.destinationNodeId === id).map((r) => r.trafficClass))
        .map((cls) => status.routes.find((r) => r.destinationNodeId === id && r.trafficClass === cls))
        .filter((r): r is MeshRoute => Boolean(r));

  const roleTag = isLocal
    ? { color: "success", label: "当前视角" }
    : peer?.connected
      ? { color: "cyan", label: "直连对等" }
      : route?.reachable
        ? { color: "warning", label: "多跳可达" }
        : data.kind === "observed"
          ? { color: "processing", label: "轨迹观测" }
          : { color: "error", label: peer ? "对等离线" : "不可达" };

  return (
    <div className="topology-details">
      <div className="topology-details-header">
        <Space size={6}>
          <Typography.Title level={5} style={{ margin: 0 }}>
            节点详情
          </Typography.Title>
          <Tag color={roleTag.color} style={{ margin: 0 }}>
            {roleTag.label}
          </Tag>
        </Space>
        <Button type="text" size="small" icon={<CloseOutlined />} aria-label="关闭详情" onClick={onClear} />
      </div>

      <div className="topology-node-id-box">
        <Typography.Text copyable={{ text: id }} className="mono" strong>
          {id}
        </Typography.Text>
      </div>

      {!isLocal && (onSwitchPerspective || onProbeNode || onViewOnlineUsers) && (
        <div className="topology-quick-actions">
          {onSwitchPerspective && (
            <Button size="small" type="primary" ghost icon={<SwapOutlined />} onClick={() => onSwitchPerspective(id)}>
              切换视角
            </Button>
          )}
          {onProbeNode && (
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              loading={probePending}
              disabled={probePending}
              onClick={() => onProbeNode(id)}
            >
              探测路由
            </Button>
          )}
          {onViewOnlineUsers && (
            <Button size="small" icon={<TeamOutlined />} onClick={() => onViewOnlineUsers(id)}>
              在线用户
            </Button>
          )}
        </div>
      )}

      <dl>
        {peer && (
          <div>
            <dt>对等连接</dt>
            <dd>
              <Space size={6} wrap>
                <Tag color={peer.connected ? "success" : "default"} style={{ margin: 0 }}>
                  {peer.connected ? "已连接" : "未连接"}
                </Tag>
                {peer.transport && (
                  <Tag color="blue" bordered={false} style={{ margin: 0 }}>
                    {formatTransport(peer.transport)}
                  </Tag>
                )}
              </Space>
            </dd>
          </div>
        )}
        {route && (
          <>
            <div>
              <dt>当前类别 ({formatTrafficClass(trafficClass ?? route.trafficClass)})</dt>
              <dd>
                <Space size={6} wrap>
                  <Tag color={route.reachable ? "success" : "error"} style={{ margin: 0 }}>
                    {route.reachable ? "可达" : "不可达"}
                  </Tag>
                  {route.reachable && (
                    <Typography.Text className="mono">权重 {route.estimatedCost}</Typography.Text>
                  )}
                </Space>
              </dd>
            </div>
            {route.reachable && (
              <>
                <div>
                  <dt>下一跳</dt>
                  <dd>
                    {route.nextHopNodeId === id ? (
                      <span>直连目标</span>
                    ) : route.nextHopNodeId ? (
                      <Button
                        type="link"
                        size="small"
                        className="topology-node-link mono"
                        onClick={() => onJumpNode(route.nextHopNodeId)}
                      >
                        节点 {route.nextHopNodeId}
                      </Button>
                    ) : (
                      "-"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>出站传输 / 路径</dt>
                  <dd>
                    <Space size={4} wrap>
                      <Tag color="blue" bordered={false} style={{ margin: 0 }}>
                        {formatTransport(route.outboundTransport)}
                      </Tag>
                      <Tag bordered={false} style={{ margin: 0 }}>
                        {formatPathClass(route.pathClass)}
                      </Tag>
                    </Space>
                  </dd>
                </div>
              </>
            )}
          </>
        )}
      </dl>

      {adjacencies.length > 0 && (
        <>
          <Divider style={{ margin: "12px 0" }} />
          <Typography.Text strong className="topology-section-caption">
            物理邻接 ({adjacencies.length})
          </Typography.Text>
          <div className="topology-adj-list">
            {adjacencies.map((adj, idx) => (
              <AdjacencyCard key={`${adj.transport}-${adj.inbound}-${idx}`} adj={adj} />
            ))}
          </div>
        </>
      )}

      {allClassRoutes.length > 1 && (
        <>
          <Divider style={{ margin: "12px 0" }} />
          <Typography.Text strong className="topology-section-caption">
            全流量类别路由对比
          </Typography.Text>
          <div className="topology-class-compare">
            {allClassRoutes.map((item) => (
              <div
                key={item.trafficClass}
                className={`topology-class-row${item.trafficClass === trafficClass ? " active" : ""}`}
              >
                <span className="topology-class-name">{formatTrafficClass(item.trafficClass)}</span>
                {item.reachable ? (
                  <span className="topology-class-val mono">
                    {formatTransport(item.outboundTransport)} · {item.estimatedCost}
                  </span>
                ) : (
                  <Tag color="error" bordered={false} style={{ margin: 0, fontSize: 11 }}>
                    不可达
                  </Tag>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function RouteGraph({
  status,
  routes,
  trafficClass,
  trace,
  selectedId,
  onSelectId,
  focusRequest,
  onSwitchPerspective,
  onProbeNode,
  onViewOnlineUsers,
  probePending,
}: RouteGraphProps) {
  const { isDark } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("radial");
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const prevStructureKeyRef = useRef<string>("");

  const graphStyle = useMemo(() => buildGraphStyle(isDark, showEdgeLabels), [isDark, showEdgeLabels]);

  const elements = useMemo(() => {
    const base = graphElements(status, routes);
    const ids = new Set(base.map((element) => element.data.id));
    const observed = observedGraphElements(trace);
    const traceNodeIds = new Set(
      observed.filter((element) => !element.data.source).map((element) => element.data.id),
    );
    for (const element of base) {
      if (traceNodeIds.has(element.data.id)) element.classes = `${element.classes ?? ""} trace-node`;
    }
    return [...base, ...observed.filter((element) => !ids.has(element.data.id))];
  }, [status, routes, trace]);

  const nodeOptions = useMemo(() => {
    const nodes = elements.filter((el) => !el.data.source);
    return nodes
      .map((el) => {
        const nodeId = String(el.data.nodeId ?? "");
        const classes = String(el.classes ?? "").split(/\s+/);
        const role = classes.includes("local")
          ? "当前视角"
          : classes.includes("offline")
            ? "不可达/离线"
            : classes.includes("peer")
              ? "直连"
              : classes.includes("destination")
                ? "多跳"
                : "观测";
        return {
          value: nodeId,
          label: `节点 ${nodeId}（${role}）`,
          shortLabel: shortId(nodeId),
          role,
        };
      })
      .sort((a, b) => a.value.localeCompare(b.value, "en", { numeric: true }));
  }, [elements]);

  const selected = elements.find((element) => element.data.id === selectedId)?.data as GraphData | undefined;

  const onSelectIdRef = useRef(onSelectId);
  onSelectIdRef.current = onSelectId;
  const onSwitchPerspectiveRef = useRef(onSwitchPerspective);
  onSwitchPerspectiveRef.current = onSwitchPerspective;
  const localNodeIdRef = useRef(status.nodeId);
  localNodeIdRef.current = status.nodeId;

  useEffect(() => {
    if (!container.current) return;
    const cy = cytoscape({
      container: container.current,
      elements: [],
      style: graphStyle,
      layout: { name: "preset" },
      minZoom: 0.25,
      maxZoom: 2.5,
      wheelSensitivity: 0.18,
    });
    cyRef.current = cy;
    cy.on("tap", "node, edge", (event) => onSelectIdRef.current(event.target.id()));
    cy.on("tap", (event) => {
      if (event.target === cy) onSelectIdRef.current(null);
    });
    cy.on("dbltap", "node", (event) => {
      const nodeId = String(event.target.data("nodeId") ?? "");
      if (nodeId && nodeId !== localNodeIdRef.current && onSwitchPerspectiveRef.current) {
        onSwitchPerspectiveRef.current(nodeId);
      }
    });
    const observer = new ResizeObserver(() => {
      cy.resize();
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      cy.destroy();
      cyRef.current = null;
      prevStructureKeyRef.current = "";
    };
  }, []);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.style(graphStyle);
  }, [graphStyle]);

  const runLayout = useCallback(
    (cy: Core, mode: LayoutMode) => {
      if (cy.nodes().length === 0) return;
      if (mode === "radial") {
        const positions = computeRadialPositions(elements, status.nodeId);
        cy.layout({
          name: "preset",
          positions,
          fit: true,
          padding: 56,
          animate: false,
        }).run();
      } else {
        cy.layout({
          name: "cose",
          animate: false,
          randomize: false,
          fit: true,
          padding: 60,
          nodeRepulsion: () => 220000,
          idealEdgeLength: () => 145,
          numIter: 400,
        }).run();
      }
    },
    [elements, status.nodeId],
  );

  // Sync elements and re-layout only when graph structure, perspective, layout mode, or manual relayout changes.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const ids = new Set(elements.map((item) => item.data.id));
    cy.batch(() => {
      cy.elements().forEach((element) => {
        if (!ids.has(element.id())) {
          element.remove();
        }
      });
      for (const item of elements) {
        const existing = cy.getElementById(item.data.id!);
        if (existing.length) {
          existing.data(item.data);
          // Preserve dimmed/highlighted classes that are managed separately.
          const isDimmed = existing.hasClass("dimmed");
          const isHighlighted = existing.hasClass("highlighted");
          existing.classes(item.classes ?? "");
          if (isDimmed) existing.addClass("dimmed");
          if (isHighlighted) existing.addClass("highlighted");
        } else {
          cy.add(item);
        }
      }
    });

    const structureKey = `${status.nodeId}|${layoutMode}|${layoutVersion}|${elements
      .map((el) => `${el.data.id}:${el.data.source ?? ""}:${el.data.target ?? ""}:${el.classes ?? ""}`)
      .sort()
      .join(",")}`;
    if (structureKey !== prevStructureKeyRef.current) {
      prevStructureKeyRef.current = structureKey;
      runLayout(cy, layoutMode);
    }
  }, [elements, status.nodeId, layoutMode, layoutVersion, runLayout]);

  // Highlight active route path and sync cytoscape selection state with selectedId.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const related = relatedElementIds(elements, status.nodeId, selectedId);
    cy.batch(() => {
      cy.elements().unselect();
      cy.elements().removeClass("dimmed highlighted");
      if (selectedId && related.size > 0) {
        const target = cy.getElementById(selectedId);
        if (target.length) target.select();
        cy.elements().forEach((el) => {
          if (related.has(el.id())) {
            el.addClass("highlighted");
          } else {
            el.addClass("dimmed");
          }
        });
      }
    });
  }, [elements, status.nodeId, selectedId]);

  // Focus & fit viewport when requested externally (e.g. table click or quick jump).
  const focusNode = useCallback(
    (nodeId: string) => {
      const cy = cyRef.current;
      const id = `node:${nodeId}`;
      onSelectId(id);
      if (!cy) return;
      const related = relatedElementIds(elements, status.nodeId, id);
      const collection = cy.elements().filter((el) => related.has(el.id()));
      if (collection.length > 0) {
        cy.animate({ fit: { eles: collection, padding: 84 } }, { duration: 220 });
      }
    },
    [elements, status.nodeId, onSelectId],
  );

  useEffect(() => {
    if (!focusRequest) return;
    focusNode(focusRequest.nodeId);
  }, [focusRequest, focusNode]);

  // Fit graph gracefully when toggling expanded canvas height.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const timer = window.setTimeout(() => {
      cy.resize();
      if (cy.nodes().length) cy.fit(undefined, 56);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  const zoom = (factor: number) => {
    const cy = cyRef.current;
    if (cy) {
      cy.zoom({
        level: Math.min(2.5, Math.max(0.25, cy.zoom() * factor)),
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    }
  };

  return (
    <div className={`topology-workspace${expanded ? " topology-workspace-expanded" : ""}`}>
      <div className="topology-canvas-area">
        <div className="topology-graph-tools">
          <Select
            showSearch
            allowClear
            aria-label="定位图中节点"
            placeholder="快速定位节点 ID..."
            value={selectedId?.startsWith("node:") ? selectedId.slice(5) : undefined}
            options={nodeOptions}
            filterOption={(input, option) =>
              (option?.value ?? "").toLowerCase().includes(input.trim().toLowerCase()) ||
              (option?.role ?? "").includes(input.trim())
            }
            onChange={(value) => {
              if (!value) {
                onSelectId(null);
              } else {
                focusNode(value);
              }
            }}
            style={{ width: 240, maxWidth: "100%" }}
          />
          <Space size={8} wrap>
            <Segmented
              size="small"
              aria-label="布局模式"
              value={layoutMode}
              onChange={(value) => setLayoutMode(value as LayoutMode)}
              options={[
                { label: "分层辐射", value: "radial" },
                { label: "力导向", value: "cose" },
              ]}
            />
            <Tooltip title={showEdgeLabels ? "隐藏连线权重标签" : "显示连线权重标签"}>
              <Button
                size="small"
                type={showEdgeLabels ? "primary" : "default"}
                ghost={showEdgeLabels}
                aria-label="切换连线标签"
                icon={<TagOutlined />}
                onClick={() => setShowEdgeLabels((prev) => !prev)}
              />
            </Tooltip>
            <Space.Compact size="small">
              <Tooltip title="放大">
                <Button aria-label="放大" icon={<PlusOutlined />} onClick={() => zoom(1.25)} />
              </Tooltip>
              <Tooltip title="缩小">
                <Button aria-label="缩小" icon={<MinusOutlined />} onClick={() => zoom(0.8)} />
              </Tooltip>
              <Tooltip title="适应视图">
                <Button aria-label="适应视图" icon={<AimOutlined />} onClick={() => cyRef.current?.fit(undefined, 56)} />
              </Tooltip>
              <Tooltip title="重新整理布局">
                <Button
                  aria-label="重新整理布局"
                  icon={<ReloadOutlined />}
                  onClick={() => setLayoutVersion((v) => v + 1)}
                />
              </Tooltip>
              <Tooltip title={expanded ? "还原画布高度" : "展开画布高度"}>
                <Button
                  aria-label={expanded ? "还原画布高度" : "展开画布高度"}
                  icon={expanded ? <CompressOutlined /> : <ExpandOutlined />}
                  onClick={() => setExpanded((prev) => !prev)}
                />
              </Tooltip>
            </Space.Compact>
          </Space>
        </div>

        <div ref={container} className="topology-canvas" aria-label="可缩放拖动的节点关系图" />

        <div className="topology-legend">
          <span className="topology-legend-item">
            <span className="topology-legend-dot topology-legend-local" />
            当前视角
          </span>
          <span className="topology-legend-item">
            <span className="topology-legend-link" />
            直连对等
          </span>
          <span className="topology-legend-item">
            <span className="topology-legend-route" />
            多跳逻辑路由
          </span>
          <span className="topology-legend-item">
            <span className="topology-legend-offline" />
            离线 / 不可达
          </span>
          {trace && (
            <>
              <span className="topology-legend-item">
                <span className="topology-legend-observed" />
                探测两端观测
              </span>
              <span className="topology-legend-item">
                <span className="topology-legend-unconfirmed" />
                仅发送端观测
              </span>
            </>
          )}
        </div>
      </div>

      {selected ? (
        <SelectionDetails
          data={selected}
          status={status}
          routes={routes}
          trafficClass={trafficClass}
          onClear={() => onSelectId(null)}
          onJumpNode={focusNode}
          onSwitchPerspective={onSwitchPerspective}
          onProbeNode={onProbeNode}
          onViewOnlineUsers={onViewOnlineUsers}
          probePending={probePending}
        />
      ) : (
        <OverviewPanel status={status} routes={routes} onJumpNode={focusNode} />
      )}
    </div>
  );
}
