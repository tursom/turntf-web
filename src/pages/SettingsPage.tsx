import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Segmented,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  EditOutlined,
  LogoutOutlined,
  MoonOutlined,
  ReloadOutlined,
  SunOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useTheme, type ThemeMode } from "@/context/ThemeContext";
import { getUser, listUsers } from "@/api/users";
import { PageHeader } from "@/components/common/PageHeader";
import { UserFormModal } from "@/components/users/UserFormModal";
import { UserMetadataPanel } from "@/components/users/UserMetadataPanel";
import { UserBlacklistPanel } from "@/components/users/UserRelationsPanel";
import { formatTime, idToStr } from "@/utils/format";
import {
  canManageUserMetadata,
  getEditUserPermission,
  getRoleColor,
  getRoleLabel,
  isLoginRole,
  parseUserProfile,
} from "@/utils/users";

export function SettingsPage() {
  const { user, token, logout, updateCurrentUser, refreshRealtimePassword } = useAuth();
  const { mode, setMode } = useTheme();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  const detailQuery = useQuery({
    queryKey: ["user", user?.nodeId, user?.userId],
    queryFn: () => getUser(token!, user!.nodeId, user!.userId),
    enabled: !!token && !!user,
  });

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token!),
    enabled: !!token,
  });

  const detailUser = detailQuery.data;

  useEffect(() => {
    if (!detailUser || !user) return;
    if (
      detailUser.username !== user.username ||
      detailUser.loginName !== user.loginName ||
      detailUser.role !== user.role
    ) {
      updateCurrentUser({
        username: detailUser.username,
        loginName: detailUser.loginName,
        role: detailUser.role,
      });
    }
  }, [detailUser, user, updateCurrentUser]);

  if (!user || !token) return null;

  const ownerRef = { nodeId: user.nodeId, userId: user.userId };
  const effectiveUser = detailUser ?? {
    nodeId: user.nodeId,
    userId: user.userId,
    username: user.username,
    loginName: user.loginName,
    role: user.role,
    profileJson: new Uint8Array(),
    systemReserved: false,
    createdAt: "",
    updatedAt: "",
    originNodeId: user.nodeId,
  };
  const parsedProfile = parseUserProfile(detailUser?.profileJson);
  const editPerm = detailUser ? getEditUserPermission(user, detailUser) : null;
  const metadataPerm = canManageUserMetadata(user, effectiveUser);

  return (
    <div style={{ minWidth: 0, maxWidth: 960 }}>
      <PageHeader
        title="个人设置"
        subtitle="管理当前账户信息、隐私可见性、黑名单、个人元数据与控制台外观"
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={detailQuery.isFetching}
            onClick={() => void detailQuery.refetch()}
          >
            同步账户信息
          </Button>
        }
      />

      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <Card className="surface-card" title="账户信息" loading={detailQuery.isLoading}>
          {detailQuery.isError && (
            <Alert
              type="warning"
              showIcon
              message="无法从服务端获取最新账号详情，当前显示本地会话信息"
              description={detailQuery.error instanceof Error ? detailQuery.error.message : undefined}
              style={{ marginBottom: 16 }}
            />
          )}

          <Descriptions column={{ xs: 1, sm: 2 }} bordered style={{ marginBottom: 16 }}>
            <Descriptions.Item label="节点 ID">
              <Typography.Text className="mono">{idToStr(effectiveUser.nodeId)}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="用户 ID">
              <Typography.Text className="mono">{idToStr(effectiveUser.userId)}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="用户名">{effectiveUser.username}</Descriptions.Item>
            <Descriptions.Item label="显示名称">
              {parsedProfile.displayName || <Typography.Text type="secondary">-</Typography.Text>}
            </Descriptions.Item>
            <Descriptions.Item label="登录名">
              <Typography.Text className="mono">{effectiveUser.loginName || "-"}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="角色">
              <Space size={6} wrap>
                <Tag color={getRoleColor(effectiveUser.role)}>{getRoleLabel(effectiveUser.role)}</Tag>
                {detailUser?.systemReserved && <Tag color="warning">系统保留</Tag>}
              </Space>
            </Descriptions.Item>
            {detailUser && (
              <>
                <Descriptions.Item label="来源节点">
                  <Typography.Text className="mono">{idToStr(detailUser.originNodeId)}</Typography.Text>
                </Descriptions.Item>
                <Descriptions.Item label="创建时间">
                  <Typography.Text className="mono">{formatTime(detailUser.createdAt)}</Typography.Text>
                </Descriptions.Item>
                <Descriptions.Item label="更新时间" span={2}>
                  <Typography.Text className="mono">{formatTime(detailUser.updatedAt)}</Typography.Text>
                </Descriptions.Item>
              </>
            )}
          </Descriptions>

          {editPerm && !editPerm.allowed && (
            <Alert
              type="info"
              showIcon
              message={
                detailUser?.systemReserved
                  ? "系统保留账号（引导超级管理员）的用户名、角色与密码由节点启动配置维护，不可通过控制台修改。"
                  : "根据服务端权限模型，用户名、登录名、角色与密码由管理员在「用户管理」中统一维护。"
              }
              style={{ marginBottom: 16 }}
            />
          )}

          <Space wrap>
            {editPerm?.allowed && (
              <Button type="primary" icon={<EditOutlined />} onClick={() => setEditing(true)}>
                编辑资料 / 修改密码
              </Button>
            )}
            <Button danger icon={<LogoutOutlined />} onClick={logout}>
              登出
            </Button>
          </Space>
        </Card>

        <UserMetadataPanel
          token={token}
          owner={ownerRef}
          canWrite={metadataPerm.allowed}
          readOnlyReason={metadataPerm.reason}
          title="隐私可见性与个人元数据"
        />

        {isLoginRole(effectiveUser.role) && (
          <UserBlacklistPanel
            token={token}
            owner={ownerRef}
            knownUsers={usersQuery.data ?? []}
            canManage
            title="我的黑名单"
          />
        )}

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

      {detailUser && (
        <UserFormModal
          open={editing}
          mode="edit"
          token={token}
          actor={user}
          targetUser={detailUser}
          onCancel={() => setEditing(false)}
          onSuccess={(updated, { passwordChanged }) => {
            setEditing(false);
            updateCurrentUser({
              username: updated.username,
              loginName: updated.loginName,
              role: updated.role,
            });
            if (passwordChanged) {
              refreshRealtimePassword(passwordChanged);
            }
            void queryClient.invalidateQueries({ queryKey: ["user", user.nodeId, user.userId] });
            void queryClient.invalidateQueries({ queryKey: ["users"] });
          }}
        />
      )}
    </div>
  );
}
