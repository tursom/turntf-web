import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  Input,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  AimOutlined,
  ExperimentOutlined,
  InfoCircleOutlined,
  SearchOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import type { MeshAdjacency, MeshRoute, TopologyStatus } from "@/api/topology";
import type { MessageTrace } from "@/api/traces";
import {
  compareNumericStrings,
  costWidth,
  formatPathClass,
  formatTrafficClass,
  formatTransport,
  routesForClass,
  sortTrafficClasses,
} from "./topologyModel";
import { TracePanel } from "./TracePanel";

const RouteGraph = lazy(() => import("./RouteGraph").then((module) => ({ default: module.RouteGraph })));

export interface TopologyViewProps {
  status: TopologyStatus;
  trace?: MessageTrace;
  onSwitchPerspective?: (nodeId: string) => void;
  onProbeNode?: (nodeId: string) => void;
  onViewOnlineUsers?: (nodeId: string) => void;
  probePending?: boolean;
  detailTab?: string;
  onDetailTabChange?: (tab: string) => void;
}

type ReachFilter = "all" | "reachable" | "unreachable";

function transportTagColor(transport: string): string {
  switch (transport) {
    case "tcp_mtls":
      return "geekblue";
    case "websocket":
      return "cyan";
    case "libp2p":
      return "purple";
    case "zeromq":
      return "gold";
    default:
      return "default";
  }
}

function pathTagColor(pathClass: string): string {
  switch (pathClass) {
    case "direct":
      return "green";
    case "same_transport_forward":
      return "orange";
    case "cross_transport_bridge":
      return "volcano";
    case "native_relay":
      return "magenta";
    default:
      return "default";
  }
}

export function TopologyView({
  status,
  trace,
  onSwitchPerspective,
  onProbeNode,
  onViewOnlineUsers,
  probePending,
  detailTab,
  onDetailTabChange,
}: TopologyViewProps) {
  const classes = useMemo(
    () => sortTrafficClasses(status.routes.map((route) => route.trafficClass)),
    [status.routes],
  );
  const [trafficClass, setTrafficClass] = useState("transient_interactive");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ nodeId: string; nonce: number } | null>(null);
  const [routeSearch, setRouteSearch] = useState("");
  const [reachFilter, setReachFilter] = useState<ReachFilter>("all");
  const [pathFilter, setPathFilter] = useState<string>("all");
  const [internalDetailTab, setInternalDetailTab] = useState<string>("routes");

  const activeDetailTab = detailTab ?? internalDetailTab;
  const setActiveDetailTab = onDetailTabChange ?? setInternalDetailTab;

  useEffect(() => {
    if (trace?.events.some((event) => event.kind === "probe")) {
      setTrafficClass("transient_interactive");
    }
  }, [trace?.traceId]);

  useEffect(() => {
    setSelectedId(null);
    setFocusRequest(null);
  }, [status.nodeId]);

  useEffect(() => {
    if (!trace && activeDetailTab === "trace") {
      setActiveDetailTab("routes");
    }
  }, [trace, activeDetailTab, setActiveDetailTab]);

  const selectedClass = classes.includes(trafficClass) ? trafficClass : classes[0];
  const routes = useMemo(
    () => (selectedClass ? routesForClass(status, selectedClass) : []),
    [status, selectedClass],
  );

  const unreachableByClass = useMemo(() => {
    const counts = new Map<string, number>();
    for (const route of status.routes) {
      if (route.destinationNodeId === status.nodeId) continue;
      if (!route.reachable) {
        counts.set(route.trafficClass, (counts.get(route.trafficClass) ?? 0) + 1);
      }
    }
    return counts;
  }, [status.routes, status.nodeId]);

  const costs = routes
    .filter((route) => route.reachable && /^\d+$/.test(route.estimatedCost))
    .map((route) => BigInt(route.estimatedCost));
  const maxCost = costs.reduce((max, cost) => (cost > max ? cost : max), 0n);

  const pathOptions = useMemo(() => {
    const unique = [...new Set(routes.filter((r) => r.reachable && r.pathClass).map((r) => r.pathClass))];
    return [
      { label: "全部路径类型", value: "all" },
      ...unique.map((value) => ({ label: formatPathClass(value), value })),
    ];
  }, [routes]);

  const filteredRoutes = useMemo(() => {
    const term = routeSearch.trim().toLowerCase();
    return routes.filter((route) => {
      if (reachFilter === "reachable" && !route.reachable) return false;
      if (reachFilter === "unreachable" && route.reachable) return false;
      if (pathFilter !== "all" && route.pathClass !== pathFilter) return false;
      if (term) {
        const hitDest = route.destinationNodeId.toLowerCase().includes(term);
        const hitNext = route.nextHopNodeId.toLowerCase().includes(term);
        const hitTransport = formatTransport(route.outboundTransport).toLowerCase().includes(term);
        if (!hitDest && !hitNext && !hitTransport) return false;
      }
      return true;
    });
  }, [routes, reachFilter, pathFilter, routeSearch]);

  const connectedPeersCount = status.peers.filter((p) => p.connected && p.nodeId !== status.nodeId).length;
  const totalPeersCount = status.peers.filter((p) => p.nodeId !== status.nodeId).length;
  const reachableCount = routes.filter((r) => r.reachable).length;
  const unreachableCount = routes.length - reachableCount;

  const adjacencies = status.adjacencies ?? [];
  const establishedWithRtt = adjacencies.filter((a) => a.established && a.rttMs > 0);
  const avgRttMs =
    establishedWithRtt.length > 0
      ? Math.round(establishedWithRtt.reduce((sum, a) => sum + a.rttMs, 0) / establishedWithRtt.length)
      : null;

  const selectedNodeId = selectedId?.startsWith("node:") ? selectedId.slice(5) : null;

  const triggerFocusNode = useCallback((nodeId: string) => {
    setSelectedId(`node:${nodeId}`);
    setFocusRequest((prev) => ({ nodeId, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  if (!status.enabled) {
    return <Empty description="当前节点未启用 mesh，暂无拓扑与路由成本" />;
  }

  return (
    <div className="topology-view">
      <div className="topology-header-block">
        <div className="topology-toolbar">
          <div className="topology-title-group">
            <Typography.Title level={5} style={{ margin: 0 }}>
              节点拓扑与通信成本
            </Typography.Title>
            <Tooltip title="连线粗细与数值代表整条路由的估算权重（非实际费用或实时流量）；橙色虚线表示经下一跳可达的逻辑路由，不代表物理直连。">
              <InfoCircleOutlined className="topology-info-icon" />
            </Tooltip>
          </div>
          <div className="topology-kpi-strip">
            <span className="topology-kpi-chip">
              <span className="topology-kpi-label">视角</span>
              <strong className="mono">节点 {status.nodeId}</strong>
            </span>
            <span className="topology-kpi-chip">
              <span className="topology-kpi-label">拓扑版本</span>
              <strong className="mono">{status.topologyGeneration || "未知"}</strong>
            </span>
            <span className="topology-kpi-chip">
              <span className="topology-kpi-label">直连对等</span>
              <strong className="mono">
                {connectedPeersCount}/{totalPeersCount}
              </strong>
            </span>
            <span className={`topology-kpi-chip${unreachableCount > 0 ? " topology-kpi-warn" : ""}`}>
              <span className="topology-kpi-label">当前可达</span>
              <strong className="mono">
                {reachableCount}/{routes.length}
              </strong>
            </span>
            {avgRttMs !== null && (
              <span className="topology-kpi-chip">
                <span className="topology-kpi-label">平均 RTT</span>
                <strong className="mono">{avgRttMs} ms</strong>
              </span>
            )}
          </div>
        </div>

        {classes.length > 0 && (
          <div className="topology-class-bar">
            <Typography.Text type="secondary" className="topology-class-label">
              流量类别
            </Typography.Text>
            <div className="topology-class-segmented">
              <Segmented
                aria-label="流量类别"
                value={selectedClass}
                onChange={(value) => setTrafficClass(String(value))}
                options={classes.map((value) => {
                  const bad = unreachableByClass.get(value) ?? 0;
                  return {
                    value,
                    label: (
                      <Space size={6}>
                        <span>{formatTrafficClass(value)}</span>
                        {bad > 0 && <Badge count={bad} size="small" />}
                      </Space>
                    ),
                  };
                })}
              />
            </div>
          </div>
        )}
      </div>

      <Suspense fallback={<Skeleton active paragraph={{ rows: 8 }} />}>
        <RouteGraph
          status={status}
          routes={routes}
          trafficClass={selectedClass}
          trace={trace}
          selectedId={selectedId}
          onSelectId={setSelectedId}
          focusRequest={focusRequest}
          onSwitchPerspective={onSwitchPerspective}
          onProbeNode={onProbeNode}
          onViewOnlineUsers={onViewOnlineUsers}
          probePending={probePending}
        />
      </Suspense>

      <div className="topology-detail-tabs">
        <Tabs
          activeKey={activeDetailTab}
          onChange={setActiveDetailTab}
          items={[
            {
              key: "routes",
              label: `目的节点路由 (${routes.length})`,
              children: (
                <div>
                  <div className="topology-table-filters">
                    <Space size={8} wrap>
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="按目的节点 / 下一跳 / 传输过滤"
                        value={routeSearch}
                        onChange={(e) => setRouteSearch(e.target.value)}
                        style={{ width: 240, maxWidth: "100%" }}
                      />
                      <Segmented
                        value={reachFilter}
                        onChange={(value) => setReachFilter(value as ReachFilter)}
                        options={[
                          { label: `全部 (${routes.length})`, value: "all" },
                          { label: `可达 (${reachableCount})`, value: "reachable" },
                          { label: `不可达 (${unreachableCount})`, value: "unreachable" },
                        ]}
                      />
                      {pathOptions.length > 2 && (
                        <Select
                          aria-label="按路径类型过滤"
                          value={pathFilter}
                          onChange={setPathFilter}
                          options={pathOptions}
                          style={{ width: 156 }}
                        />
                      )}
                    </Space>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      点击行可在上方拓扑图中高亮并定位路由路径
                    </Typography.Text>
                  </div>

                  <Table<MeshRoute>
                    size="middle"
                    rowKey="destinationNodeId"
                    dataSource={filteredRoutes}
                    pagination={{ pageSize: 12, hideOnSinglePage: true, showSizeChanger: false }}
                    scroll={{ x: 860 }}
                    locale={{ emptyText: "当前筛选条件下暂无目的节点路由" }}
                    rowClassName={(record) =>
                      record.destinationNodeId === selectedNodeId ? "topology-row-selected" : ""
                    }
                    onRow={(record) => ({
                      onClick: () => triggerFocusNode(record.destinationNodeId),
                      style: { cursor: "pointer" },
                    })}
                    columns={[
                      {
                        title: "目的节点",
                        dataIndex: "destinationNodeId",
                        width: 170,
                        sorter: (a, b) => compareNumericStrings(a.destinationNodeId, b.destinationNodeId),
                        render: (value: string) => (
                          <Typography.Text className="mono" strong={value === selectedNodeId}>
                            {value}
                          </Typography.Text>
                        ),
                      },
                      {
                        title: "状态",
                        dataIndex: "reachable",
                        width: 96,
                        sorter: (a, b) => Number(a.reachable) - Number(b.reachable),
                        render: (reachable: boolean) => (
                          <Tag color={reachable ? "success" : "error"}>{reachable ? "可达" : "不可达"}</Tag>
                        ),
                      },
                      {
                        title: "下一跳",
                        width: 170,
                        sorter: (a, b) => compareNumericStrings(a.nextHopNodeId, b.nextHopNodeId),
                        render: (_, route) => {
                          if (!route.reachable) return "-";
                          if (!route.nextHopNodeId) return "未知";
                          if (route.nextHopNodeId === route.destinationNodeId) {
                            return (
                              <Tag color="cyan" bordered={false}>
                                直连目标
                              </Tag>
                            );
                          }
                          return (
                            <Button
                              type="link"
                              size="small"
                              className="topology-node-link mono"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerFocusNode(route.nextHopNodeId);
                              }}
                            >
                              节点 {route.nextHopNodeId}
                            </Button>
                          );
                        },
                      },
                      {
                        title: "出站传输",
                        width: 120,
                        render: (_, route) =>
                          route.reachable ? (
                            <Tag color={transportTagColor(route.outboundTransport)} bordered={false}>
                              {formatTransport(route.outboundTransport)}
                            </Tag>
                          ) : (
                            "-"
                          ),
                      },
                      {
                        title: "路径类型",
                        width: 130,
                        render: (_, route) =>
                          route.reachable ? (
                            <Tag color={pathTagColor(route.pathClass)} bordered={false}>
                              {formatPathClass(route.pathClass)}
                            </Tag>
                          ) : (
                            "-"
                          ),
                      },
                      {
                        title: "估算成本 (权重)",
                        width: 200,
                        sorter: (a, b) => {
                          if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
                          return compareNumericStrings(a.estimatedCost, b.estimatedCost);
                        },
                        render: (_, route) =>
                          route.reachable ? (
                            <div className="topology-cost">
                              <span className="mono">{route.estimatedCost}</span>
                              <div className="topology-cost-track">
                                <span style={{ width: `${costWidth(route.estimatedCost, maxCost)}%` }} />
                              </div>
                            </div>
                          ) : (
                            <Typography.Text type="secondary">不可达</Typography.Text>
                          ),
                      },
                      {
                        title: "快捷操作",
                        width: 185,
                        render: (_, route) => (
                          <Space size={2} onClick={(e) => e.stopPropagation()}>
                            <Tooltip title="在图中高亮并定位">
                              <Button
                                type="link"
                                size="small"
                                icon={<AimOutlined />}
                                onClick={() => triggerFocusNode(route.destinationNodeId)}
                              >
                                定位
                              </Button>
                            </Tooltip>
                            {onSwitchPerspective && (
                              <Tooltip title="切换为该节点视角">
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<SwapOutlined />}
                                  onClick={() => onSwitchPerspective(route.destinationNodeId)}
                                >
                                  视角
                                </Button>
                              </Tooltip>
                            )}
                            {onProbeNode && (
                              <Tooltip title="从当前视角向此节点发起探测">
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<ExperimentOutlined />}
                                  disabled={probePending}
                                  onClick={() => onProbeNode(route.destinationNodeId)}
                                >
                                  探测
                                </Button>
                              </Tooltip>
                            )}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: "adjacencies",
              label: `物理邻接与延迟 (${adjacencies.length > 0 ? adjacencies.length : totalPeersCount})`,
              children:
                adjacencies.length > 0 ? (
                  <Table<MeshAdjacency>
                    size="middle"
                    rowKey={(adj) => `${adj.remoteNodeId}:${adj.transport}:${adj.inbound ? "in" : "out"}`}
                    dataSource={adjacencies}
                    pagination={{ pageSize: 12, hideOnSinglePage: true }}
                    scroll={{ x: 840 }}
                    rowClassName={(record) =>
                      record.remoteNodeId === selectedNodeId ? "topology-row-selected" : ""
                    }
                    onRow={(record) => ({
                      onClick: () => triggerFocusNode(record.remoteNodeId),
                      style: { cursor: "pointer" },
                    })}
                    columns={[
                      {
                        title: "对端节点",
                        dataIndex: "remoteNodeId",
                        width: 165,
                        sorter: (a, b) => compareNumericStrings(a.remoteNodeId, b.remoteNodeId),
                        render: (value: string) => <Typography.Text className="mono">{value}</Typography.Text>,
                      },
                      {
                        title: "传输协议",
                        dataIndex: "transport",
                        width: 120,
                        render: (value: string) => (
                          <Tag color={transportTagColor(value)} bordered={false}>
                            {formatTransport(value)}
                          </Tag>
                        ),
                      },
                      {
                        title: "连接方向",
                        dataIndex: "inbound",
                        width: 100,
                        render: (inbound: boolean) => (
                          <Tag bordered={false}>{inbound ? "入站" : "出站"}</Tag>
                        ),
                      },
                      {
                        title: "状态",
                        dataIndex: "established",
                        width: 96,
                        render: (established: boolean) => (
                          <Tag color={established ? "success" : "default"}>
                            {established ? "已建立" : "未建立"}
                          </Tag>
                        ),
                      },
                      {
                        title: "RTT / 抖动",
                        width: 160,
                        sorter: (a, b) => (a.rttMs || Number.MAX_SAFE_INTEGER) - (b.rttMs || Number.MAX_SAFE_INTEGER),
                        render: (_, adj) => (
                          <Typography.Text className="mono">
                            {adj.rttMs > 0 ? `${adj.rttMs} ms` : "-"}
                            {adj.jitterMs > 0 ? ` ±${adj.jitterMs} ms` : ""}
                          </Typography.Text>
                        ),
                      },
                      {
                        title: "TCP 内核观测",
                        render: (_, adj) => {
                          if (!adj.tcp) return <Typography.Text type="secondary">-</Typography.Text>;
                          const retrans =
                            adj.tcp.segsOut > 0
                              ? `${((adj.tcp.totalRetrans / adj.tcp.segsOut) * 100).toFixed(2)}%`
                              : "0%";
                          return (
                            <Space size={8} wrap className="mono" style={{ fontSize: 12 }}>
                              <span>{adj.tcp.congestion || "-"}</span>
                              <span>
                                minRTT {adj.tcp.minRttUs ? `${(adj.tcp.minRttUs / 1000).toFixed(1)}ms` : "-"}
                              </span>
                              <span>重传 {retrans}</span>
                            </Space>
                          );
                        },
                      },
                      {
                        title: "快捷操作",
                        width: 140,
                        render: (_, adj) => (
                          <Space size={2} onClick={(e) => e.stopPropagation()}>
                            <Button
                              type="link"
                              size="small"
                              icon={<AimOutlined />}
                              onClick={() => triggerFocusNode(adj.remoteNodeId)}
                            >
                              定位
                            </Button>
                            {onSwitchPerspective && (
                              <Button
                                type="link"
                                size="small"
                                icon={<SwapOutlined />}
                                onClick={() => onSwitchPerspective(adj.remoteNodeId)}
                              >
                                视角
                              </Button>
                            )}
                          </Space>
                        ),
                      },
                    ]}
                  />
                ) : (
                  <Table
                    size="middle"
                    rowKey="nodeId"
                    dataSource={status.peers.filter((p) => p.nodeId !== status.nodeId)}
                    pagination={{ pageSize: 12, hideOnSinglePage: true }}
                    locale={{ emptyText: "当前节点暂无对等连接记录" }}
                    rowClassName={(record) => (record.nodeId === selectedNodeId ? "topology-row-selected" : "")}
                    onRow={(record) => ({
                      onClick: () => triggerFocusNode(record.nodeId),
                      style: { cursor: "pointer" },
                    })}
                    columns={[
                      {
                        title: "对端节点",
                        dataIndex: "nodeId",
                        render: (value: string) => <Typography.Text className="mono">{value}</Typography.Text>,
                      },
                      {
                        title: "连接状态",
                        dataIndex: "connected",
                        render: (connected: boolean) => (
                          <Tag color={connected ? "success" : "default"}>{connected ? "已连接" : "未连接"}</Tag>
                        ),
                      },
                      {
                        title: "传输协议",
                        dataIndex: "transport",
                        render: (value: string) => (
                          <Tag color={transportTagColor(value)} bordered={false}>
                            {formatTransport(value)}
                          </Tag>
                        ),
                      },
                    ]}
                  />
                ),
            },
            ...(trace
              ? [
                  {
                    key: "trace",
                    label: (
                      <Space size={6}>
                        <span>实际轨迹观测</span>
                        <Badge count={trace.events.length} color="#2563eb" overflowCount={99} />
                      </Space>
                    ),
                    children: <TracePanel trace={trace} />,
                  },
                ]
              : []),
          ]}
        />
      </div>
    </div>
  );
}
