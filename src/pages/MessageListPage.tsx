import { Card, Table, Tag, Typography } from "antd";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { listMessages } from "@/api/messages";
import { PageHeader } from "@/components/common/PageHeader";
import { QueryStatus } from "@/components/common/QueryStatus";
import type { Message } from "@/types";
import { formatTime, formatBytes, idToStr } from "@/utils/format";
import { REFETCH_INTERVALS } from "@/utils/constants";

export function MessageListPage() {
  const { nodeId, userId } = useParams<{ nodeId: string; userId: string }>();
  const { token } = useAuth();
  const navigate = useNavigate();

  const messagesQuery = useQuery({
    queryKey: ["messages", nodeId, userId],
    queryFn: () => listMessages(token!, nodeId!, userId!),
    enabled: !!token && !!nodeId && !!userId,
    refetchInterval: REFETCH_INTERVALS.Messages,
  });

  const { data: messages = [], isLoading } = messagesQuery;

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title={`消息列表 (${idToStr(nodeId ?? "")}:${idToStr(userId ?? "")})`}
        subtitle="查看该用户在当前窗口内已投递的历史消息记录"
        backLabel="返回"
        onBack={() => navigate(-1)}
        tags={messagesQuery.isSuccess ? <Tag color="blue">{messages.length} 条消息</Tag> : undefined}
      />

      <QueryStatus
        label="消息列表"
        {...messagesQuery}
        hasData={messagesQuery.data !== undefined}
        onRefresh={() => {
          void messagesQuery.refetch();
        }}
        disabled={!token || !nodeId || !userId}
      />

      <Card className="surface-card">
        <Table<Message>
          scroll={{ x: 760 }}
          dataSource={messages}
          rowKey={(record) => `${record.nodeId}-${record.seq}`}
          loading={isLoading}
          columns={[
            {
              title: "序号",
              dataIndex: "seq",
              width: 90,
              render: (value: string) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
            },
            {
              title: "发送者",
              key: "sender",
              width: 170,
              render: (_: unknown, record: Message) => (
                <Typography.Text className="mono">
                  {`${idToStr(record.sender.nodeId)}:${idToStr(record.sender.userId)}`}
                </Typography.Text>
              ),
            },
            {
              title: "内容",
              dataIndex: "body",
              render: (b: Uint8Array) => {
                const t = formatBytes(b);
                if (t.startsWith("[二进制")) return <Typography.Text code>{t}</Typography.Text>;
                return (
                  <Typography.Paragraph
                    ellipsis={{ rows: 2, expandable: true, symbol: "展开" }}
                    style={{ margin: 0, overflowWrap: "anywhere" }}
                  >
                    {t}
                  </Typography.Paragraph>
                );
              },
            },
            {
              title: "时间",
              dataIndex: "createdAtHlc",
              width: 190,
              render: (value: string) => <Typography.Text className="mono">{formatTime(value)}</Typography.Text>,
            },
          ]}
          pagination={{ pageSize: 20, showTotal: (total) => `共 ${total} 条消息` }}
        />
      </Card>
    </div>
  );
}
