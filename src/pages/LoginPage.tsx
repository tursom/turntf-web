import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Form, Input, Button, Card, Typography, Segmented, Tooltip, message } from "antd";
import {
  UserOutlined,
  LockOutlined,
  NumberOutlined,
  IdcardOutlined,
  SunOutlined,
  MoonOutlined,
} from "@ant-design/icons";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/context/ThemeContext";
import type { LoginResult } from "@/types";

const { Title, Text } = Typography;

export function LoginPage() {
  const { login, loginByLoginName } = useAuth();
  const { isDark, toggleMode } = useTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const [loginMode, setLoginMode] = useState<"id" | "loginName">("id");

  const onFinish = async (values: {
    nodeId?: string;
    userId?: string;
    loginName?: string;
    password: string;
  }) => {
    if (pending.current) return;
    pending.current = true;
    setSubmitting(true);
    try {
      let resp: LoginResult;
      if (loginMode === "loginName") {
        resp = await loginByLoginName(values.loginName!, values.password);
      } else {
        resp = await login(values.nodeId!, values.userId!, values.password);
      }
      const redirect = searchParams.get("redirect");
      if (redirect) {
        navigate(redirect, { replace: true });
      } else if (resp.user.role === "admin" || resp.user.role === "super_admin") {
        navigate("/admin", { replace: true });
      } else {
        navigate("/chat", { replace: true });
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : "登录失败");
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-theme-toggle">
        <Tooltip title={isDark ? "切换为浅色模式" : "切换为暗色模式"}>
          <Button
            type="text"
            shape="circle"
            icon={isDark ? <SunOutlined /> : <MoonOutlined />}
            aria-label={isDark ? "切换为浅色模式" : "切换为暗色模式"}
            onClick={toggleMode}
          />
        </Tooltip>
      </div>

      <Card className="login-card" styles={{ body: { padding: "36px 32px 28px" } }}>
        <div className="login-brand">
          <div className="login-brand-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="3" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.95" />
              <rect x="13" y="3" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.45" />
              <rect x="3" y="13" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.45" />
              <rect x="13" y="13" width="8" height="8" rx="2.2" fill="currentColor" opacity="0.95" />
            </svg>
          </div>
          <Title level={3} style={{ margin: "12px 0 4px" }}>
            turntf
          </Title>
          <Text type="secondary">分布式通知服务管理与运维平台</Text>
        </div>

        <Segmented
          disabled={submitting}
          block
          options={[
            { label: "ID 登录", value: "id" },
            { label: "登录名登录", value: "loginName" },
          ]}
          value={loginMode}
          onChange={(value) => {
            setLoginMode(value as "id" | "loginName");
            form.resetFields();
          }}
          style={{ marginBottom: 24 }}
        />

        <Form form={form} layout="vertical" onFinish={onFinish} size="large" disabled={submitting} requiredMark={false}>
          {loginMode === "id" ? (
            <div className="login-id-grid">
              <Form.Item name="nodeId" label="节点 ID" initialValue="1" rules={[{ required: true, message: "请输入节点 ID" }]}>
                <Input prefix={<NumberOutlined />} aria-label="节点 ID" inputMode="numeric" placeholder="默认 1" />
              </Form.Item>
              <Form.Item name="userId" label="用户 ID" initialValue="1" rules={[{ required: true, message: "请输入用户 ID" }]}>
                <Input prefix={<UserOutlined />} aria-label="用户 ID" inputMode="numeric" placeholder="默认 1" />
              </Form.Item>
            </div>
          ) : (
            <Form.Item name="loginName" label="登录名" rules={[{ required: true, message: "请输入登录名" }]}>
              <Input prefix={<IdcardOutlined />} aria-label="登录名" autoComplete="username" placeholder="请输入登录名" />
            </Form.Item>
          )}
          <Form.Item name="password" label="密码" rules={[{ required: true, message: "请输入密码" }]}>
            <Input.Password prefix={<LockOutlined />} aria-label="密码" autoComplete="current-password" placeholder="请输入密码" />
          </Form.Item>
          <Form.Item style={{ marginBottom: 4, marginTop: 8 }}>
            <Button type="primary" htmlType="submit" block loading={submitting} style={{ height: 42, fontWeight: 500 }}>
              登录控制台
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}
