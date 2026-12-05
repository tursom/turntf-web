import { Alert, Button, Space, Typography } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import dayjs from "dayjs";

export interface QueryStatusProps {
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  dataUpdatedAt: number;
  hasData: boolean;
  onRefresh: () => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}

export function QueryStatus({
  isFetching,
  isError,
  error,
  dataUpdatedAt,
  hasData,
  onRefresh,
  disabled = false,
  label,
  compact = false,
}: QueryStatusProps) {
  const dotClass = isError
    ? "status-dot status-dot-error"
    : isFetching
      ? "status-dot status-dot-fetching"
      : dataUpdatedAt
        ? "status-dot status-dot-ok"
        : "status-dot status-dot-idle";

  return (
    <div className={compact ? "query-status query-status-compact" : "query-status"}>
      <div className="query-status-bar">
        <Space wrap size={10} align="center">
          <span className="query-status-pill">
            <span className={dotClass} aria-hidden="true" />
            {label && <Typography.Text strong className="query-status-label">{label}</Typography.Text>}
            <Typography.Text type="secondary" className="query-status-time">
              最后成功更新时间：{dataUpdatedAt ? dayjs(dataUpdatedAt).format("YYYY-MM-DD HH:mm:ss") : "尚未成功加载"}
            </Typography.Text>
          </span>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={isFetching}
            disabled={disabled}
            onClick={onRefresh}
          >
            {isError ? "重试" : "刷新"}
          </Button>
        </Space>
      </div>
      {isError && (
        <Alert
          className="query-status-alert"
          type={hasData ? "warning" : "error"}
          showIcon
          message={hasData ? "刷新失败，当前保留上次成功加载的数据" : "数据加载失败，请重试"}
          description={error instanceof Error ? error.message : "请求未成功，请稍后重试"}
        />
      )}
    </div>
  );
}
