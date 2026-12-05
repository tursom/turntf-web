import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import {
  AppstoreOutlined,
  CodeOutlined,
  CopyOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { getMetrics } from "@/api/metrics";
import { PageHeader } from "@/components/common/PageHeader";
import { QueryStatus } from "@/components/common/QueryStatus";
import { REFETCH_INTERVALS } from "@/utils/constants";
import { filterPrometheusRaw, parsePrometheusMetrics, type PrometheusSample } from "@/utils/prometheus";

const { Text } = Typography;

const TYPE_COLORS: Record<string, string> = {
  counter: "blue",
  gauge: "green",
  histogram: "purple",
  summary: "cyan",
  untyped: "default",
};

export function MetricsPage() {
  const { token } = useAuth();
  const copyingRef = useRef(false);
  const [copying, setCopying] = useState(false);
  const [viewMode, setViewMode] = useState<"structured" | "raw">("structured");
  const [search, setSearch] = useState("");
  const [metricType, setMetricType] = useState<string>();

  const query = useQuery({
    queryKey: ["metrics"],
    queryFn: () => getMetrics(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Metrics,
  });
  const metrics = query.data;

  const families = useMemo(() => (metrics ? parsePrometheusMetrics(metrics) : []), [metrics]);
  const availableTypes = useMemo(
    () => [...new Set(families.map((family) => family.type))].sort(),
    [families],
  );

  const term = search.trim().toLowerCase();
  const filteredFamilies = useMemo(() => {
    return families.filter((family) => {
      if (metricType && family.type !== metricType) return false;
      if (!term) return true;
      return (
        family.name.toLowerCase().includes(term) ||
        family.help.toLowerCase().includes(term) ||
        family.samples.some((sample) => sample.raw.toLowerCase().includes(term))
      );
    });
  }, [families, metricType, term]);

  const filteredRaw = useMemo(
    () => (metrics ? filterPrometheusRaw(metrics, search) : ""),
    [metrics, search],
  );

  const handleCopy = async (content?: string) => {
    const text = content ?? metrics;
    if (!text?.trim() || copyingRef.current) return;
    copyingRef.current = true;
    setCopying(true);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("剪贴板不可用");
      await navigator.clipboard.writeText(text);
      message.success("已复制");
    } catch {
      message.error("复制失败，请检查浏览器剪贴板权限，或手动选择指标文本复制");
    } finally {
      copyingRef.current = false;
      setCopying(false);
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title="系统指标 (Prometheus)"
        subtitle="支持按指标名、说明或标签实时过滤，并在结构化视图与原始文本间切换"
        tags={
          metrics?.trim() ? (
            <Tag color="blue">{families.length} 个指标族</Tag>
          ) : undefined
        }
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={query.isFetching}
              disabled={!token}
              onClick={() => void query.refetch()}
            >
              刷新
            </Button>
            <Button
              icon={<CopyOutlined />}
              onClick={() => void handleCopy(viewMode === "raw" && term ? filteredRaw : metrics)}
              loading={copying}
              disabled={!metrics?.trim()}
            >
              {viewMode === "raw" && term ? "复制筛选结果" : "复制全部"}
            </Button>
          </Space>
        }
      />

      <QueryStatus
        label="指标采集"
        {...query}
        hasData={query.data !== undefined}
        onRefresh={() => {
          void query.refetch();
        }}
        disabled={!token}
      />

      {!token && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="指标尚未加载，请重新登录" />
      )}
      {query.fetchStatus === "paused" && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="指标更新已暂停，请检查网络连接"
        />
      )}

      <Card className="surface-card">
        <div className="toolbar-row">
          <div className="toolbar-filters">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              aria-label="搜索指标名称、说明或标签"
              placeholder="搜索指标名称、说明或标签"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              style={{ width: 280, maxWidth: "100%" }}
            />
            {viewMode === "structured" && (
              <Select
                allowClear
                aria-label="按指标类型筛选"
                placeholder="指标类型"
                value={metricType}
                onChange={setMetricType}
                style={{ width: 150 }}
                options={availableTypes.map((type) => ({ value: type, label: type }))}
              />
            )}
            {metrics?.trim() && (
              <Text type="secondary">
                {viewMode === "structured"
                  ? `显示 ${filteredFamilies.length} / ${families.length} 个指标族`
                  : term
                    ? `匹配 ${filteredRaw ? filteredRaw.split("\n").length : 0} 行`
                    : `共 ${metrics.split("\n").length} 行`}
              </Text>
            )}
          </div>

          <Segmented
            value={viewMode}
            onChange={(value) => setViewMode(value as "structured" | "raw")}
            options={[
              { label: "结构化视图", value: "structured", icon: <AppstoreOutlined /> },
              { label: "原始文本", value: "raw", icon: <CodeOutlined /> },
            ]}
          />
        </div>

        {query.isLoading ? (
          <Skeleton active paragraph={{ rows: 10 }} />
        ) : !metrics?.trim() ? (
          query.isSuccess ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无指标" />
          ) : null
        ) : viewMode === "raw" ? (
          filteredRaw.trim() ? (
            <pre className="code-block-dark">{filteredRaw}</pre>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的指标行" />
          )
        ) : filteredFamilies.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的指标族" />
        ) : (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            {filteredFamilies.map((family) => {
              const matchedSamples = term
                ? family.samples.filter(
                    (sample) =>
                      family.name.toLowerCase().includes(term) ||
                      family.help.toLowerCase().includes(term) ||
                      sample.raw.toLowerCase().includes(term),
                  )
                : family.samples;

              return (
                <Card key={family.name} size="small" className="metric-family-card">
                  <div className="metric-family-header">
                    <Space wrap size={8}>
                      <span className="metric-family-name">{family.name}</span>
                      <Tag color={TYPE_COLORS[family.type] ?? "default"}>{family.type}</Tag>
                      <Tag bordered={false}>{matchedSamples.length} 条样本</Tag>
                    </Space>
                    <Button
                      size="small"
                      type="text"
                      icon={<CopyOutlined />}
                      onClick={() =>
                        void handleCopy(matchedSamples.map((sample) => sample.raw).join("\n"))
                      }
                    >
                      复制样本
                    </Button>
                  </div>
                  {family.help && <div className="metric-family-help">{family.help}</div>}
                  <Table<PrometheusSample>
                    size="small"
                    dataSource={matchedSamples}
                    rowKey={(sample, index) => `${sample.metric}:${sample.labels}:${index}`}
                    pagination={{ pageSize: 8, hideOnSinglePage: true, size: "small" }}
                    scroll={{ x: 560 }}
                    columns={[
                      {
                        title: "指标序列",
                        dataIndex: "metric",
                        width: 240,
                        render: (metric: string) => <Text className="mono">{metric}</Text>,
                      },
                      {
                        title: "标签维度",
                        dataIndex: "labels",
                        render: (labels: string) =>
                          labels ? (
                            <Text className="mono" type="secondary">
                              {labels}
                            </Text>
                          ) : (
                            <Text type="secondary">-</Text>
                          ),
                      },
                      {
                        title: "值",
                        dataIndex: "value",
                        width: 150,
                        align: "right",
                        render: (value: string) => <span className="metric-sample-value">{value}</span>,
                      },
                    ]}
                  />
                </Card>
              );
            })}
          </Space>
        )}
      </Card>
    </div>
  );
}
