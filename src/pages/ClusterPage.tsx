import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Input, Select, Space, Spin, Table, Tabs, Tag, Typography } from "antd";
import {
  CloseOutlined,
  ExperimentOutlined,
  HomeOutlined,
  NodeIndexOutlined,
  SearchOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { listClusterNodes, listNodeLoggedInUsers } from "@/api/cluster";
import { getTopologyStatus } from "@/api/topology";
import { getMessageTrace, startMessageProbe, type ProbeResult } from "@/api/traces";
import { TopologyView } from "@/components/cluster/TopologyView";
import { TracePanel } from "@/components/cluster/TracePanel";
import { PageHeader } from "@/components/common/PageHeader";
import { QueryStatus } from "@/components/common/QueryStatus";
import { REFETCH_INTERVALS } from "@/utils/constants";
import { idToStr } from "@/utils/format";
import type { LoggedInUser } from "@/types";

const SOURCE_LABELS: Record<string, string> = {
  static: "静态连接",
  discovered: "动态发现",
  inbound: "入站连接",
  mesh: "集群拓扑",
  local: "本地",
};

export function ClusterPage() {
  const { token, user, isAdmin } = useAuth();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [activeTab, setActiveTab] = useState("nodes");
  const [perspectiveId, setPerspectiveId] = useState<string | null>(null);
  const [probeTarget, setProbeTarget] = useState<string | null>(null);
  const [probe, setProbe] = useState<(ProbeResult & { startedAt: number }) | null>(null);
  const [topologyDetailTab, setTopologyDetailTab] = useState("routes");
  const topologySectionRef = useRef<HTMLDivElement>(null);

  const nodesQuery = useQuery({
    queryKey: ["clusterNodes"],
    queryFn: () => listClusterNodes(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Cluster,
  });
  const usersQuery = useQuery({
    queryKey: ["loggedInUsers", selectedNodeId],
    queryFn: () => listNodeLoggedInUsers(token!, selectedNodeId!),
    enabled: !!token && !!selectedNodeId,
    refetchInterval: REFETCH_INTERVALS.LoggedInUsers,
  });
  const localTopologyQuery = useQuery({
    queryKey: ["topology", "local", token],
    queryFn: () => getTopologyStatus(token!),
    enabled: !!token && isAdmin && activeTab === "topology",
    refetchInterval: REFETCH_INTERVALS.Cluster,
  });

  const localId = localTopologyQuery.data?.nodeId;
  const viewingRemote = perspectiveId !== null && localId !== undefined && perspectiveId !== localId;
  const remoteTopologyQuery = useQuery({
    queryKey: ["topology", "remote", token, perspectiveId],
    queryFn: () => getTopologyStatus(token!, perspectiveId!),
    enabled: !!token && isAdmin && activeTab === "topology" && viewingRemote,
    refetchInterval: REFETCH_INTERVALS.Cluster,
  });
  const topologyQuery = viewingRemote ? remoteTopologyQuery : localTopologyQuery;

  const probeMutation = useMutation({
    mutationFn: ({ source, target }: { source: string; target: string }) =>
      startMessageProbe(token!, source, target),
    onSuccess: (result) => setProbe({ ...result, startedAt: Date.now() }),
    onError: () => setProbe(null),
  });

  const traceQuery = useQuery({
    queryKey: ["messageTrace", probe?.traceId, token],
    queryFn: () => getMessageTrace(token!, probe!.traceId),
    enabled: !!token && isAdmin && activeTab === "topology" && !!probe,
    refetchInterval: (query) =>
      !probe ||
      probe.status === "failed" ||
      query.state.data?.events.some(
        (event) => event.stage === "probe_reached" && event.nodeId === probe.targetNodeId,
      ) ||
      Date.now() - probe.startedAt >= 12000
        ? false
        : 1500,
  });

  const probeReached =
    !!probe &&
    !!traceQuery.data?.events.some(
      (event) => event.stage === "probe_reached" && event.nodeId === probe.targetNodeId,
    );
  const probeExpired =
    !!probe && !probeReached && !traceQuery.isFetching && Date.now() - probe.startedAt >= 12000;

  const perspectiveOptions = [
    ...new Set([
      ...(localId ? [localId] : []),
      ...(nodesQuery.data?.map((node) => idToStr(node.nodeId)) ?? []),
      ...(localTopologyQuery.data?.routes.map((route) => route.destinationNodeId) ?? []),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((id) => ({ label: `节点 ${id}${id === localId ? "（当前入口）" : ""}`, value: id }));

  const { data: nodes = [], isLoading: nodesLoading } = nodesQuery;
  const { data: loggedInUsers = [], isLoading: usersLoading } = usersQuery;

  const userTerm = userSearch.trim().toLowerCase();
  const filteredLoggedInUsers = loggedInUsers.filter(
    (item) =>
      !userTerm ||
      item.username.toLowerCase().includes(userTerm) ||
      idToStr(item.userId).includes(userTerm) ||
      `${idToStr(item.nodeId)}:${idToStr(item.userId)}`.includes(userTerm),
  );

  useEffect(() => {
    if (nodesQuery.data === undefined) return;
    if (nodes.length === 0) {
      setSelectedNodeId(null);
      return;
    }
    if (selectedNodeId !== null && nodes.some((node) => idToStr(node.nodeId) === selectedNodeId)) return;
    const preferred =
      nodes.find((node) => node.isLocal) ??
      nodes.find((node) => node.nodeId === user?.nodeId) ??
      nodes[0];
    setSelectedNodeId(idToStr(preferred.nodeId));
  }, [selectedNodeId, nodes, nodesQuery.data, user?.nodeId]);

  const isCurrentUser = (record: LoggedInUser): boolean =>
    user !== null && record.nodeId === user.nodeId && record.userId === user.userId;

  const switchPerspective = (nodeId: string) => {
    setPerspectiveId(nodeId === localId ? null : nodeId);
    setProbe(null);
    probeMutation.reset();
    setProbeTarget((current) => (current === nodeId ? null : current));
  };

  const launchProbe = (targetNodeId: string) => {
    if (!topologyQuery.data || !targetNodeId || probeMutation.isPending) return;
    if (targetNodeId === topologyQuery.data.nodeId) return;
    setProbeTarget(targetNodeId);
    setProbe(null);
    probeMutation.mutate({
      source: topologyQuery.data.nodeId,
      target: targetNodeId,
    });
  };

  const clearProbe = () => {
    setProbe(null);
    probeMutation.reset();
  };

  const viewNodeOnlineUsers = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setUserSearch("");
    setActiveTab("onlineUsers");
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title="集群监控"
        subtitle="实时掌握集群成员列表、各节点在线用户与 Mesh 路由拓扑及探测轨迹"
        tags={nodesQuery.isSuccess ? <Tag color="blue">{nodes.length} 个成员节点</Tag> : undefined}
      />

      <QueryStatus
        label="集群节点"
        {...nodesQuery}
        hasData={nodesQuery.data !== undefined}
        onRefresh={() => {
          void nodesQuery.refetch();
        }}
        disabled={!token}
      />

      <Card className="cluster-tabs-card" styles={{ body: { paddingTop: 8 } }}>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: "nodes",
              label: `集群节点 (${nodes.length})`,
              children: (
                <Table
                  dataSource={nodes}
                  rowKey="nodeId"
                  loading={nodesLoading}
                  pagination={false}
                  scroll={{ x: 800 }}
                  columns={[
                    {
                      title: "节点 ID",
                      dataIndex: "nodeId",
                      width: 150,
                      render: (value) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
                    },
                    {
                      title: "节点位置",
                      dataIndex: "isLocal",
                      width: 110,
                      render: (value: boolean) =>
                        value ? <Tag color="success">本地入口</Tag> : <Tag>远程节点</Tag>,
                    },
                    {
                      title: "配置 URL",
                      dataIndex: "configuredUrl",
                      ellipsis: true,
                      render: (url: string) => <Typography.Text className="mono">{url || "-"}</Typography.Text>,
                    },
                    {
                      title: "来源",
                      dataIndex: "source",
                      width: 140,
                      render: (source: string) => (
                        <Tag bordered={false}>
                          {SOURCE_LABELS[source] ?? (source ? `未知来源（${source}）` : "未提供")}
                        </Tag>
                      ),
                    },
                    {
                      title: "操作",
                      width: 240,
                      render: (_, record) => (
                        <Space size={4}>
                          <Button
                            type="link"
                            size="small"
                            icon={<TeamOutlined />}
                            onClick={() => {
                              setSelectedNodeId(idToStr(record.nodeId));
                              setActiveTab("onlineUsers");
                            }}
                          >
                            在线用户
                          </Button>
                          {isAdmin && (
                            <Button
                              type="link"
                              size="small"
                              icon={<ExperimentOutlined />}
                              onClick={() => {
                                const nodeIdStr = idToStr(record.nodeId);
                                switchPerspective(nodeIdStr);
                                setActiveTab("topology");
                              }}
                            >
                              视角拓扑
                            </Button>
                          )}
                        </Space>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: "onlineUsers",
              label: "在线用户",
              children: (
                <div>
                  <div className="toolbar-row">
                    <div className="toolbar-filters">
                      <Select
                        aria-label="选择在线用户所属节点"
                        placeholder="选择节点"
                        style={{ width: 240, maxWidth: "100%" }}
                        value={selectedNodeId}
                        onChange={(value) => {
                          setSelectedNodeId(value);
                          setUserSearch("");
                        }}
                        options={nodes.map((node) => ({
                          label: `节点 ${idToStr(node.nodeId)}${node.isLocal ? " (本地)" : ""}`,
                          value: idToStr(node.nodeId),
                        }))}
                      />
                      <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="过滤用户名或 ID"
                        value={userSearch}
                        onChange={(event) => setUserSearch(event.target.value)}
                        style={{ width: 220, maxWidth: "100%" }}
                      />
                    </div>
                    {selectedNodeId && usersQuery.isSuccess && (
                      <Typography.Text type="secondary">
                        在线 {loggedInUsers.length} 人
                        {userTerm ? `，匹配 ${filteredLoggedInUsers.length} 人` : ""}
                      </Typography.Text>
                    )}
                  </div>
                  {selectedNodeId ? (
                    <>
                      <QueryStatus
                        compact
                        label={`节点 ${selectedNodeId} 在线状态`}
                        {...usersQuery}
                        hasData={usersQuery.data !== undefined}
                        onRefresh={() => {
                          void usersQuery.refetch();
                        }}
                        disabled={!token}
                      />
                      <Table
                        dataSource={filteredLoggedInUsers}
                        rowKey={(record) => `${record.nodeId}:${record.userId}`}
                        loading={usersLoading}
                        pagination={{ pageSize: 20, hideOnSinglePage: true }}
                        scroll={{ x: 600 }}
                        rowClassName={(record) => (isCurrentUser(record) ? "raft-key-selected" : "")}
                        columns={[
                          {
                            title: "节点 ID",
                            dataIndex: "nodeId",
                            width: 160,
                            render: (value) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
                          },
                          {
                            title: "用户 ID",
                            dataIndex: "userId",
                            width: 160,
                            render: (value) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
                          },
                          {
                            title: "用户名",
                            dataIndex: "username",
                            render: (username: string, record: LoggedInUser) => (
                              <Space size={8}>
                                <span>{username}</span>
                                {isCurrentUser(record) && <Tag color="blue">我</Tag>}
                              </Space>
                            ),
                          },
                        ]}
                      />
                    </>
                  ) : (
                    <Empty description="暂无可查询节点" />
                  )}
                </div>
              ),
            },
            ...(isAdmin
              ? [
                  {
                    key: "topology",
                    label: "拓扑与成本",
                    children: (
                      <div ref={topologySectionRef}>
                        <Card size="small" className="topology-control-card">
                          <div className="topology-controls-grid">
                            <div className="topology-perspective">
                              <Typography.Text strong>节点视角</Typography.Text>
                              <Select
                                showSearch
                                optionFilterProp="label"
                                aria-label="选择节点视角"
                                value={viewingRemote ? perspectiveId : localId}
                                placeholder="选择节点"
                                loading={localTopologyQuery.isLoading}
                                disabled={probeMutation.isPending}
                                style={{ minWidth: 230, maxWidth: "100%" }}
                                options={perspectiveOptions}
                                onChange={switchPerspective}
                              />
                              {viewingRemote && localId && (
                                <Button
                                  size="small"
                                  icon={<HomeOutlined />}
                                  disabled={probeMutation.isPending}
                                  onClick={() => switchPerspective(localId)}
                                >
                                  返回入口
                                </Button>
                              )}
                            </div>

                            <div className="trace-search">
                              <Typography.Text strong>瞬时消息路由探测</Typography.Text>
                              <Select
                                showSearch
                                allowClear
                                optionFilterProp="label"
                                aria-label="探测目标节点"
                                placeholder="选择目标节点"
                                value={probeTarget}
                                onChange={(value) => setProbeTarget(value ?? null)}
                                disabled={probeMutation.isPending}
                                options={perspectiveOptions.filter(
                                  (option) => option.value !== topologyQuery.data?.nodeId,
                                )}
                                style={{ minWidth: 210, maxWidth: "100%" }}
                              />
                              <Button
                                type="primary"
                                icon={<ExperimentOutlined />}
                                loading={probeMutation.isPending}
                                disabled={
                                  !topologyQuery.data ||
                                  !probeTarget ||
                                  probeTarget === topologyQuery.data.nodeId
                                }
                                onClick={() => {
                                  if (probeTarget) launchProbe(probeTarget);
                                }}
                              >
                                发起探测
                              </Button>
                            </div>
                          </div>
                        </Card>

                        <QueryStatus
                          compact
                          label="拓扑状态"
                          {...topologyQuery}
                          hasData={topologyQuery.data !== undefined}
                          onRefresh={() => {
                            void topologyQuery.refetch();
                          }}
                          disabled={!token}
                        />

                        {probeMutation.isError && (
                          <Alert
                            type="error"
                            showIcon
                            closable
                            onClose={() => probeMutation.reset()}
                            style={{ marginBottom: 12 }}
                            message={
                              probeMutation.error instanceof Error
                                ? probeMutation.error.message
                                : "探测发起失败"
                            }
                          />
                        )}

                        {probe && (
                          <div className="trace-run-status">
                            <div className="trace-run-meta">
                              <Tag color="blue" bordered={false} style={{ margin: 0 }}>
                                节点 {probe.sourceNodeId} → 节点 {probe.targetNodeId}
                              </Tag>
                              <Tag
                                style={{ margin: 0 }}
                                color={
                                  probeReached
                                    ? "success"
                                    : probe.status === "failed"
                                      ? "error"
                                      : probeExpired
                                        ? "warning"
                                        : "processing"
                                }
                              >
                                {probeReached
                                  ? "目标已观测到达"
                                  : probe.status === "failed"
                                    ? "发起失败"
                                    : probeExpired
                                      ? "未确认到达"
                                      : "探测中"}
                              </Tag>
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                探测 ID：
                                <Typography.Text copyable={{ text: probe.traceId }} className="mono" style={{ fontSize: 12 }}>
                                  {probe.traceId}
                                </Typography.Text>
                              </Typography.Text>
                              {traceQuery.data && (
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  已记录 {traceQuery.data.events.length} 条事件
                                </Typography.Text>
                              )}
                            </div>
                            <Space size={6}>
                              {traceQuery.data && (
                                <Button
                                  size="small"
                                  type="link"
                                  icon={<NodeIndexOutlined />}
                                  onClick={() => {
                                    setTopologyDetailTab("trace");
                                    topologySectionRef.current
                                      ?.querySelector(".topology-detail-tabs")
                                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                                  }}
                                >
                                  查看轨迹详情
                                </Button>
                              )}
                              <Button size="small" type="text" icon={<CloseOutlined />} onClick={clearProbe}>
                                清除
                              </Button>
                            </Space>
                          </div>
                        )}

                        {probe && traceQuery.isError && (
                          <Alert
                            type="error"
                            showIcon
                            style={{ marginBottom: 12 }}
                            message={
                              traceQuery.error instanceof Error
                                ? traceQuery.error.message
                                : "轨迹查询失败"
                            }
                          />
                        )}
                        {probe && traceQuery.isLoading && <Spin style={{ marginBottom: 12 }} />}

                        {topologyQuery.data && (
                          <TopologyView
                            status={topologyQuery.data}
                            trace={
                              probe?.traceId === traceQuery.data?.traceId ? traceQuery.data : undefined
                            }
                            onSwitchPerspective={switchPerspective}
                            onProbeNode={launchProbe}
                            onViewOnlineUsers={viewNodeOnlineUsers}
                            probePending={probeMutation.isPending}
                            detailTab={topologyDetailTab}
                            onDetailTabChange={setTopologyDetailTab}
                          />
                        )}
                        {!topologyQuery.data && probe && traceQuery.data && <TracePanel trace={traceQuery.data} />}
                        {topologyQuery.isLoading && (
                          <div style={{ textAlign: "center", padding: 32 }}>
                            <Spin />
                          </div>
                        )}
                        {!topologyQuery.data && !topologyQuery.isLoading && !topologyQuery.isError && (
                          <Empty description="暂无拓扑数据" />
                        )}
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
    </div>
  );
}
