import type { ReactNode } from "react";
import { Button, Space, Typography } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  extra?: ReactNode;
  backLabel?: string;
  onBack?: () => void;
  tags?: ReactNode;
}

export function PageHeader({ title, subtitle, extra, backLabel, onBack, tags }: PageHeaderProps) {
  return (
    <div className="page-header">
      <div className="page-header-main">
        {onBack && (
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={onBack}
            className="page-header-back"
            aria-label={backLabel ?? "返回"}
          >
            {backLabel}
          </Button>
        )}
        <div className="page-header-titles">
          <Space align="center" wrap size={8}>
            <Typography.Title level={4} className="page-header-title">
              {title}
            </Typography.Title>
            {tags}
          </Space>
          {subtitle && (
            <Typography.Text type="secondary" className="page-header-subtitle">
              {subtitle}
            </Typography.Text>
          )}
        </div>
      </div>
      {extra && <div className="page-header-extra">{extra}</div>}
    </div>
  );
}
