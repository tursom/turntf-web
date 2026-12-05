import { useState } from "react";
import {
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import { CopyOutlined, EyeOutlined, SearchOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { listEvents } from "@/api/events";
import { PageHeader } from "@/components/common/PageHeader";
import { QueryStatus } from "@/components/common/QueryStatus";
import { formatTime, idToStr } from "@/utils/format";
import { REFETCH_INTERVALS } from "@/utils/constants";
import { tryParseJsonBytes } from "@/utils/text";
import type { Event } from "@/types";

const { Text } = Typography;

function eventTypeColor(eventType: string): string {
  const lower = eventType.toLowerCase();
  if (lower.includes("delete") || lower.includes("remove") || lower.includes("revoke")) return "error";
  if (lower.includes("create") || lower.includes("register") || lower.includes("grant")) return "success";
  if (lower.includes("update") || lower.includes("edit") || lower.includes("put")) return "processing";
  return "blue";
}

export function EventLogPage() {
  const { token } = useAuth();
  const [detailEvent, setDetailEvent] = useState<Event | null>(null);
  const [keyword, setKeyword] = useState("");
  const [eventType, setEventType] = useState<string>();
  const [originNode, setOriginNode] = useState<string>();
  const [page, setPage] = useState(1);

  const eventsQuery = useQuery({
    queryKey: ["events"],
    queryFn: () => listEvents(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Events,
  });

  const { data: events = [], isLoading } = eventsQuery;
  const term = keyword.trim().toLowerCase();
  const filteredEvents = events.filter((event) => {
    if (eventType && event.eventType !== eventType) return false;
    if (originNode && idToStr(event.originNodeId) !== originNode) return false;
    if (!term) return true;
    const aggId = `${idToStr(event.aggregateNodeId)}:${idToStr(event.aggregateId)}`;
    return (
      event.eventId.toLowerCase().includes(term) ||
      event.eventType.toLowerCase().includes(term) ||
      event.aggregate.toLowerCase().includes(term) ||
      aggId.includes(term) ||
      idToStr(event.sequence).includes(term)
    );
  });

  const eventTypes = [...new Set(events.map((event) => event.eventType))].sort();
  const originNodes = [...new Set(events.map((event) => idToStr(event.originNodeId)))].sort();
  const hasFilters = Boolean(keyword || eventType || originNode);

  const detailJson = detailEvent
    ? JSON.stringify(
        {
          eventId: detailEvent.eventId,
          eventType: detailEvent.eventType,
          aggregate: detailEvent.aggregate,
          aggregateNodeId: idToStr(detailEvent.aggregateNodeId),
          aggregateId: idToStr(detailEvent.aggregateId),
          sequence: idToStr(detailEvent.sequence),
          hlc: detailEvent.hlc,
          originNodeId: idToStr(detailEvent.originNodeId),
          event: tryParseJsonBytes(detailEvent.eventJson) ?? "[二进制数据]",
        },
        null,
        2,
      )
    : "";

  const copyDetailJson = async () => {
    if (!detailJson) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("剪贴板不可用");
      await navigator.clipboard.writeText(detailJson);
      message.success("已复制事件 JSON");
    } catch {
      message.error("复制失败，请手动选择内容复制");
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title="事件日志"
        subtitle="浏览分布式状态机事件流、聚合变更记录与 HLC 时序详情"
        tags={eventsQuery.isSuccess ? <Tag color="blue">{events.length} 条已加载事件</Tag> : undefined}
      />

      <QueryStatus
        label="事件流"
        {...eventsQuery}
        hasData={eventsQuery.data !== undefined}
        onRefresh={() => {
          void eventsQuery.refetch();
        }}
        disabled={!token}
      />

      <Card className="surface-card">
        <div className="toolbar-row">
          <div className="toolbar-filters">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              aria-label="搜索事件 ID、聚合 ID 或序号"
              placeholder="搜索序号 / 事件 ID / 聚合 ID"
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
              style={{ width: 240, maxWidth: "100%" }}
            />
            <Select
              allowClear
              showSearch
              aria-label="筛选已加载事件类型"
              placeholder="已加载事件类型"
              value={eventType}
              style={{ width: 210 }}
              onChange={(value) => {
                setEventType(value);
                setPage(1);
              }}
              options={eventTypes.map((value) => ({ value, label: value }))}
            />
            <Select
              allowClear
              showSearch
              aria-label="筛选已加载事件来源节点"
              placeholder="已加载事件来源节点"
              value={originNode}
              style={{ width: 190 }}
              onChange={(value) => {
                setOriginNode(value);
                setPage(1);
              }}
              options={originNodes.map((value) => ({ value, label: `节点 ${value}` }))}
            />
            {hasFilters && (
              <Button
                onClick={() => {
                  setKeyword("");
                  setEventType(undefined);
                  setOriginNode(undefined);
                  setPage(1);
                }}
              >
                重置筛选
              </Button>
            )}
          </div>
          <Text type="secondary">
            已加载 {events.length} 条事件，筛选后 {filteredEvents.length} 条
          </Text>
        </div>

        <Table
          scroll={{ x: 1000 }}
          dataSource={filteredEvents}
          rowKey="eventId"
          loading={isLoading}
          columns={[
            {
              title: "序号",
              dataIndex: "sequence",
              width: 110,
              render: (value: string) => <Text className="mono">{idToStr(value)}</Text>,
            },
            {
              title: "事件类型",
              dataIndex: "eventType",
              width: 190,
              render: (value: string) => <Tag color={eventTypeColor(value)}>{value}</Tag>,
            },
            {
              title: "聚合类型",
              dataIndex: "aggregate",
              width: 130,
              render: (value: string) => <Tag bordered={false}>{value}</Tag>,
            },
            {
              title: "聚合 ID",
              key: "aggId",
              width: 170,
              render: (_: unknown, record: Event) => (
                <Text className="mono" copyable>
                  {`${idToStr(record.aggregateNodeId)}:${idToStr(record.aggregateId)}`}
                </Text>
              ),
            },
            {
              title: "HLC 时间",
              dataIndex: "hlc",
              width: 190,
              render: (value: string) => <Text className="mono">{formatTime(value)}</Text>,
            },
            {
              title: "来源节点",
              dataIndex: "originNodeId",
              width: 110,
              render: (value: string) => <Text className="mono">{idToStr(value)}</Text>,
            },
            {
              title: "详情",
              width: 84,
              render: (_: unknown, record: Event) => (
                <Tooltip title="查看事件详情">
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    aria-label="查看事件详情"
                    onClick={() => setDetailEvent(record)}
                  />
                </Tooltip>
              ),
            },
          ]}
          pagination={{
            current: page,
            onChange: setPage,
            pageSize: 20,
            showTotal: (total) => `共 ${total} 条已加载事件`,
          }}
        />
      </Card>

      <Drawer
        title="事件详情"
        open={!!detailEvent}
        onClose={() => setDetailEvent(null)}
        width={640}
        extra={
          <Button size="small" icon={<CopyOutlined />} onClick={() => void copyDetailJson()}>
            复制 JSON
          </Button>
        }
      >
        {detailEvent && (
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
              <Descriptions.Item label="序号">
                <Text className="mono">{idToStr(detailEvent.sequence)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="事件类型">
                <Tag color={eventTypeColor(detailEvent.eventType)}>{detailEvent.eventType}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="聚合类型">{detailEvent.aggregate}</Descriptions.Item>
              <Descriptions.Item label="聚合 ID">
                <Text className="mono" copyable>
                  {`${idToStr(detailEvent.aggregateNodeId)}:${idToStr(detailEvent.aggregateId)}`}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="来源节点">
                <Text className="mono">{idToStr(detailEvent.originNodeId)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="HLC 时间">
                <Text className="mono">{formatTime(detailEvent.hlc)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="事件 ID" span={2}>
                <Text className="mono" copyable>
                  {detailEvent.eventId}
                </Text>
              </Descriptions.Item>
            </Descriptions>
            <div>
              <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                完整载荷
              </Typography.Text>
              <pre className="code-block-surface">{detailJson}</pre>
            </div>
          </Space>
        )}
      </Drawer>
    </div>
  );
}
