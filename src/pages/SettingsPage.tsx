import { useRef, useState } from "react";
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Segmented,
  Space,
  Tag,
  Typography,
  message,
} from "antd";
import { LockOutlined, LogoutOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import { useAuth } from "@/hooks/useAuth";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import { updateUser } from "@/api/users";
import { PageHeader } from "@/components/common/PageHeader";

const ROLE_LABELS: Record<string, string> = {
  admin: "管理员",
  super_admin: "超级管理员",
  user: "用户",
  channel: "频道",
};

export function SettingsPage() {
  const { user, token, logout, refreshRealtimePassword } = useAuth();
  const { mode, setMode } = useTheme();
  const [changingPwd, setChangingPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [form] = Form.useForm();

  if (!user) return null;

  const handleChangePassword = async (values: { newPassword: string }) => {
    if (!token || pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await updateUser(token, user.nodeId, user.userId, { password: values.newPassword });
      refreshRealtimePassword(values.newPassword);
      message.success("密码修改成功");
      setChangingPwd(false);
      form.resetFields();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "修改密码失败");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <div style={{ minWidth: 0, maxWidth: 720 }}>
      <PageHeader title="个人设置" subtitle="查看当前账户身份、管理密码与控制台外观偏好" />

      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Card className="surface-card" title="账户信息">
          <Descriptions column={{ xs: 1, sm: 2 }} bordered style={{ marginBottom: 20 }}>
            <Descriptions.Item label="节点 ID">
              <Typography.Text className="mono">{user.nodeId}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="用户 ID">
              <Typography.Text className="mono">{user.userId}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="用户名">{user.username}</Descriptions.Item>
            <Descriptions.Item label="角色">
              <Tag color={user.role === "admin" || user.role === "super_admin" ? "red" : "blue"}>
                {ROLE_LABELS[user.role] ?? user.role}
              </Tag>
            </Descriptions.Item>
          </Descriptions>
          <Space wrap>
            <Button icon={<LockOutlined />} onClick={() => setChangingPwd(true)}>
              修改密码
            </Button>
            <Button danger icon={<LogoutOutlined />} onClick={logout}>
              登出
            </Button>
          </Space>
        </Card>

        <Card className="surface-card" title="外观主题">
          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <div>
              <Typography.Text strong style={{ display: "block" }}>
                界面配色模式
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                可在清爽浅色与护眼暗色主题间即时切换，设置将保存在本地浏览器
              </Typography.Text>
            </div>
            <Segmented
              value={mode}
              onChange={(value) => setMode(value as ThemeMode)}
              options={[
                { label: "浅色", value: "light", icon: <SunOutlined /> },
                { label: "暗色", value: "dark", icon: <MoonOutlined /> },
              ]}
            />
          </div>
        </Card>
      </Space>

      <Modal
        title="修改密码"
        open={changingPwd}
        onCancel={() => {
          if (!saving) {
            setChangingPwd(false);
            form.resetFields();
          }
        }}
        onOk={() => form.submit()}
        confirmLoading={saving}
        closable={!saving}
        maskClosable={!saving}
        keyboard={!saving}
        cancelButtonProps={{ disabled: saving }}
      >
        <Form form={form} layout="vertical" onFinish={handleChangePassword} disabled={saving}>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: "请输入新密码" },
              { min: 4, message: "密码至少4位" },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
