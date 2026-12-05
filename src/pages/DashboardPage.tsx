import { Alert, Button, Card, Col, Empty, Row, Skeleton, Space, Table, Tag, Tooltip, Typography } from "antd";
import {
  CheckCircleOutlined,
  ClusterOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
  ReloadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  ScissorOutlined,
  SyncOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { useAuth } from "@/hooks/useAuth";
import { getHealth, getOpsStatus } from "@/api/ops";
import { listClusterNodes } from "@/api/cluster";
import { PageHeader } from "@/components/common/PageHeader";
import { REFETCH_INTERVALS } from "@/utils/constants";
import { idToStr } from "@/utils/format";

const { Text } = Typography;
const sourceLabels: Record<string, string> = { static: "静态配置", discovered: "自动发现", local: "本地" };

export function DashboardPage() {
  const { token } = useAuth();
  const navigate = useNavigate();

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval: REFETCH_INTERVALS.Health,
  });
  const opsQuery = useQuery({
    queryKey: ["ops"],
    queryFn: () => getOpsStatus(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Dashboard,
  });
  const nodesQuery = useQuery({
    queryKey: ["clusterNodes"],
    queryFn: () => listClusterNodes(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Cluster,
  });

  // 刷新失败后的缓存不能作为当前服务状态，时间戳仍保留最后成功的时间。
  const health = healthQuery.isSuccess ? healthQuery.data : undefined;
  const ops = opsQuery.isSuccess ? opsQuery.data : undefined;
  const nodes = nodesQuery.isSuccess ? nodesQuery.data : undefined;

  const queries = [
    { key: "health", label: "健康检查", query: healthQuery, enabled: true },
    { key: "ops", label: "运行状态", query: opsQuery, enabled: !!token },
    { key: "nodes", label: "集群节点", query: nodesQuery, enabled: !!token },
  ];

  const anyFetching = queries.some(({ query }) => query.isFetching);
  const refreshAll = () => {
    void Promise.all(queries.filter(({ enabled }) => enabled).map(({ query }) => query.refetch()));
  };

  const peers = ops?.peers ?? [];
  const connectedPeers = peers.filter((peer) => peer.connected).length;
  const serviceHealthy = health?.status === "ok";

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title="系统仪表盘"
        subtitle="实时观测节点健康度、集群成员、事件同步进度与对端连接状态"
        extra={
          <Button icon={<ReloadOutlined />} loading={anyFetching} onClick={refreshAll}>
            刷新全部
          </Button>
        }
      />

      <div className="dashboard-status-strip">
        {queries.map(({ key, label, query, enabled }) => {
          const updatedText = query.dataUpdatedAt
            ? dayjs(query.dataUpdatedAt).format("HH:mm:ss")
            : "尚无记录";
          const fullText = query.dataUpdatedAt
            ? dayjs(query.dataUpdatedAt).format("YYYY-MM-DD HH:mm:ss")
            : "尚无成功记录";
          const dotClass =
            !enabled || query.fetchStatus === "paused"
              ? "status-dot status-dot-idle"
              : query.isError
                ? "status-dot status-dot-error"
                : query.isFetching
                  ? "status-dot status-dot-fetching"
                  : query.dataUpdatedAt
                    ? "status-dot status-dot-ok"
                    : "status-dot status-dot-idle";

          return (
            <Tooltip key={key} title={`${label}最后成功更新时间：${fullText}`}>
              <span className="dashboard-status-chip">
                <span className={dotClass} aria-hidden="true" />
                <span>{label}</span>
                <span className="mono">{updatedText}</span>
                {query.isFetching && <Text type="secondary">更新中</Text>}
              </span>
            </Tooltip>
          );
        })}
      </div>

      <Space direction="vertical" size="small" style={{ width: "100%", marginBottom: 16 }}>
        {queries.map(({ key, label, query, enabled }) => (
          <div key={key}>
            {query.isError && (
              <Alert
                type="error"
                showIcon
                message={`${label}加载失败，当前状态未知`}
                action={
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    loading={query.isFetching}
                    disabled={!enabled}
                    onClick={() => void query.refetch()}
                  >
                    重试
                  </Button>
                }
              />
            )}
            {query.fetchStatus === "paused" && (
              <Alert type="warning" showIcon message={`${label}更新已暂停，请检查网络连接`} />
            )}
            {!enabled && <Alert type="warning" showIcon message={`${label}未知，请重新登录`} />}
          </div>
        ))}
      </Space>

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card className="kpi-card" styles={{ body: { padding: 20 } }}>
            {healthQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">服务状态</span>
                  <span className={`kpi-icon-badge ${!health ? "kpi-icon-amber" : serviceHealthy ? "kpi-icon-green" : "kpi-icon-red"}`}>
                    {serviceHealthy ? <CheckCircleOutlined /> : <ExclamationCircleOutlined />}
                  </span>
                </div>
                <div
                  className="kpi-value"
                  style={
                    health
                      ? { color: serviceHealthy ? "var(--success)" : "var(--danger)" }
                      : undefined
                  }
                >
                  {!health ? "未知" : serviceHealthy ? "正常" : "异常"}
                </div>
                <div className="kpi-footnote">
                  {health ? `接口返回：${health.status}` : "等待健康检查响应"}
                </div>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card
            className="kpi-card kpi-card-clickable"
            styles={{ body: { padding: 20 } }}
            onClick={() => navigate("/admin/cluster")}
          >
            {nodesQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">集群节点数</span>
                  <span className="kpi-icon-badge kpi-icon-blue">
                    <ClusterOutlined />
                  </span>
                </div>
                <div className="kpi-value">{nodes?.length ?? "未知"}</div>
                <div className="kpi-footnote">
                  查看集群成员与拓扑 <RightOutlined style={{ fontSize: 10 }} />
                </div>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card
            className="kpi-card kpi-card-clickable"
            styles={{ body: { padding: 20 } }}
            onClick={() => navigate("/admin/events")}
          >
            {opsQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">最新事件序号</span>
                  <span className="kpi-icon-badge kpi-icon-blue">
                    <FileTextOutlined />
                  </span>
                </div>
                <div className="kpi-value">{ops?.lastEventSequence ?? "未知"}</div>
                <div className="kpi-footnote">
                  查看事件日志流 <RightOutlined style={{ fontSize: 10 }} />
                </div>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card className="kpi-card" styles={{ body: { padding: 20 } }}>
            {opsQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">冲突总数</span>
                  <span className={`kpi-icon-badge ${ops?.conflictTotal ? "kpi-icon-amber" : "kpi-icon-green"}`}>
                    <SyncOutlined />
                  </span>
                </div>
                <div className="kpi-value">{ops?.conflictTotal ?? "未知"}</div>
                <div className="kpi-footnote">分布式事件合并冲突计数</div>
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} sm={8}>
          <Card className="kpi-card" styles={{ body: { padding: 20 } }}>
            {opsQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">写入门控</span>
                  <span
                    className={`kpi-icon-badge ${
                      ops?.writeGateReady == null
                        ? "kpi-icon-amber"
                        : ops.writeGateReady
                          ? "kpi-icon-green"
                          : "kpi-icon-red"
                    }`}
                  >
                    <SafetyCertificateOutlined />
                  </span>
                </div>
                <Space align="center" size={10}>
                  <span
                    className="kpi-value"
                    style={{
                      fontSize: 22,
                      color:
                        ops?.writeGateReady == null
                          ? undefined
                          : ops.writeGateReady
                            ? "var(--success)"
                            : "var(--danger)",
                    }}
                  >
                    {ops?.writeGateReady == null ? "未知" : ops.writeGateReady ? "就绪" : "关闭"}
                  </span>
                  {ops?.writeGateReady != null && (
                    <Tag color={ops.writeGateReady ? "success" : "error"}>
                      {ops.writeGateReady ? "可写入" : "写保护"}
                    </Tag>
                  )}
                </Space>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={8}>
          <Card className="kpi-card" styles={{ body: { padding: 20 } }}>
            {opsQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">消息窗口</span>
                  <span className="kpi-icon-badge kpi-icon-blue">
                    <UnorderedListOutlined />
                  </span>
                </div>
                <div className="kpi-value" style={{ fontSize: 22 }}>
                  {ops?.messageWindowSize ?? "未知"}
                </div>
              </>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={8}>
          <Card className="kpi-card" styles={{ body: { padding: 20 } }}>
            {opsQuery.isLoading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <>
                <div className="kpi-card-top">
                  <span className="kpi-label">消息修剪总数</span>
                  <span className="kpi-icon-badge kpi-icon-amber">
                    <ScissorOutlined />
                  </span>
                </div>
                <div className="kpi-value" style={{ fontSize: 22 }}>
                  {ops?.messageTrim?.trimmedTotal ?? "未知"}
                </div>
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Card
        className="surface-card"
        style={{ marginTop: 20 }}
        title={
          <Space wrap size={10}>
            <span>对端状态</span>
            {ops && (
              <Tag color={connectedPeers === peers.length && peers.length > 0 ? "success" : "default"}>
                已连接 {connectedPeers} / {peers.length}
              </Tag>
            )}
          </Space>
        }
        extra={
          <Button type="link" size="small" onClick={() => navigate("/admin/cluster")}>
            前往集群监控 <RightOutlined />
          </Button>
        }
      >
        <Table
          dataSource={peers}
          rowKey="nodeId"
          pagination={false}
          scroll={{ x: 640 }}
          loading={opsQuery.isLoading}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={opsQuery.isSuccess ? "暂无对端" : "对端状态未知"}
              />
            ),
          }}
          columns={[
            {
              title: "节点 ID",
              dataIndex: "nodeId",
              width: 160,
              render: (value) => <Text className="mono">{idToStr(value)}</Text>,
            },
            {
              title: "状态",
              dataIndex: "connected",
              width: 120,
              render: (connected?: boolean) => (
                <Tag color={connected == null ? "default" : connected ? "success" : "error"}>
                  {connected == null ? "未知" : connected ? "已连接" : "未连接"}
                </Tag>
              ),
            },
            {
              title: "地址",
              dataIndex: "configuredUrl",
              ellipsis: true,
              render: (url: string) => <Text className="mono">{url || "-"}</Text>,
            },
            {
              title: "来源",
              dataIndex: "source",
              width: 140,
              render: (source: string) => (
                <Tag bordered={false}>
                  {sourceLabels[source] ?? (source ? `未知来源（${source}）` : "未提供")}
                </Tag>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
