import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Popconfirm,
  Space,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  CommentOutlined,
  DeleteOutlined,
  EditOutlined,
  MessageOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useClusterOnlinePresence } from "@/hooks/useClusterOnlinePresence";
import { deleteUser, getUser, listUsers } from "@/api/users";
import { PageHeader } from "@/components/common/PageHeader";
import { UserFormModal } from "@/components/users/UserFormModal";
import { UserMetadataPanel } from "@/components/users/UserMetadataPanel";
import { UserRelationsPanel } from "@/components/users/UserRelationsPanel";
import { ROLES } from "@/utils/constants";
import { formatTime, idToStr } from "@/utils/format";
import {
  canManageUserMetadata,
  formatUserKey,
  getDeleteUserPermission,
  getEditUserPermission,
  getRoleColor,
  getRoleLabel,
  isSameUserRef,
  parseUserProfile,
} from "@/utils/users";

export function UserDetailPage() {
  const { nodeId, userId } = useParams<{ nodeId: string; userId: string }>();
  const { token, user: currentUser, updateCurrentUser, refreshRealtimePassword } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const userQuery = useQuery({
    queryKey: ["user", nodeId, userId],
    queryFn: () => getUser(token!, nodeId!, userId!),
    enabled: !!token && !!nodeId && !!userId,
  });

  const allUsersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token!),
    enabled: !!token,
  });

  const { onlineNodesByUser } = useClusterOnlinePresence(!!token);

  if (!nodeId || !userId) return null;

  const user = userQuery.data;
  const targetRef = { nodeId: idToStr(nodeId), userId: idToStr(userId) };
  const targetKey = formatUserKey(targetRef);
  const onlineNodes = onlineNodesByUser.get(targetKey) ?? [];
  const parsedProfile = parseUserProfile(user?.profileJson);

  const editPerm = getEditUserPermission(currentUser, user);
  const deletePerm = getDeleteUserPermission(currentUser, user);
  const metadataPerm = canManageUserMetadata(currentUser, user);
  const isSelf = isSameUserRef(currentUser, user);

  const handleDelete = async () => {
    if (!token || !user) return;
    setDeleting(true);
    try {
      await deleteUser(token, user.nodeId, user.userId);
      message.success(`已删除「${user.username}」`);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      navigate("/admin/users", { replace: true });
    } catch (e) {
      message.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title={`用户详情：${parsedProfile.displayName || user?.username || "加载中"}`}
        subtitle={`标识 ${targetKey}`}
        backLabel="返回列表"
        onBack={() => navigate("/admin/users")}
        tags={
          user ? (
            <Space size={6} wrap>
              <Tag color={getRoleColor(user.role)}>{getRoleLabel(user.role)}</Tag>
              {isSelf && <Tag color="cyan">当前登录</Tag>}
              {user.systemReserved && <Tag color="warning">系统保留</Tag>}
              {onlineNodes.length > 0 ? (
                <Tag color="success">在线 ({onlineNodes.map((n) => `节点 ${n}`).join(", ")})</Tag>
              ) : (
                <Tag>离线</Tag>
              )}
            </Space>
          ) : undefined
        }
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={userQuery.isFetching}
              onClick={() => void userQuery.refetch()}
            >
              刷新
            </Button>
            {user?.role !== ROLES.Node && (
              <Button
                icon={<CommentOutlined />}
                onClick={() => navigate(`/chat/${targetRef.nodeId}/${targetRef.userId}`)}
              >
                发起聊天
              </Button>
            )}
            <Button
              type="primary"
              icon={<MessageOutlined />}
              onClick={() => navigate(`/admin/messages/${targetRef.nodeId}/${targetRef.userId}`)}
            >
              查看消息
            </Button>
            <Tooltip title={editPerm.allowed ? "编辑资料" : editPerm.reason}>
              <Button
                disabled={!user || userQuery.isError || !editPerm.allowed}
                icon={<EditOutlined />}
                onClick={() => setEditing(true)}
              >
                编辑
              </Button>
            </Tooltip>
            {deletePerm.allowed ? (
              <Popconfirm
                title={`确认删除「${user?.username}」？`}
                description="删除后该账号无法继续登录或接收新配置。"
                onConfirm={() => void handleDelete()}
              >
                <Button danger icon={<DeleteOutlined />} loading={deleting}>
                  删除
                </Button>
              </Popconfirm>
            ) : (
              <Tooltip title={deletePerm.reason}>
                <Button danger disabled icon={<DeleteOutlined />}>
                  删除
                </Button>
              </Tooltip>
            )}
          </Space>
        }
      />

      {userQuery.isError && (
        <Alert
          type="error"
          showIcon
          message="用户详情加载失败"
          description={userQuery.error instanceof Error ? userQuery.error.message : "请稍后重试"}
          action={
            <Button size="small" loading={userQuery.isFetching} onClick={() => void userQuery.refetch()}>
              重试
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      <Tabs
        items={[
          {
            key: "overview",
            label: "基本资料与状态",
            children: (
              <Space direction="vertical" size={16} style={{ width: "100%" }}>
                <Card className="user-detail surface-card" loading={userQuery.isLoading} title="账号信息">
                  {user && (
                    <Descriptions column={{ xs: 1, sm: 1, md: 2 }} bordered>
                      <Descriptions.Item label="节点 ID">
                        <Typography.Text className="mono">{idToStr(user.nodeId)}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="用户 ID">
                        <Typography.Text className="mono">{idToStr(user.userId)}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="用户名">{user.username}</Descriptions.Item>
                      <Descriptions.Item label="显示名称">
                        {parsedProfile.displayName || <Typography.Text type="secondary">-</Typography.Text>}
                      </Descriptions.Item>
                      <Descriptions.Item label="登录名">
                        <Typography.Text className="mono">{user.loginName || "-"}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="角色">
                        <Tag color={getRoleColor(user.role)}>{getRoleLabel(user.role)}</Tag>
                      </Descriptions.Item>
                      <Descriptions.Item label="系统保留">
                        {user.systemReserved ? <Tag color="warning">是</Tag> : "否"}
                      </Descriptions.Item>
                      <Descriptions.Item label="在线节点">
                        {onlineNodes.length > 0 ? (
                          <Space size={4} wrap>
                            {onlineNodes.map((n) => (
                              <Tag key={n} color="success">
                                节点 {n}
                              </Tag>
                            ))}
                          </Space>
                        ) : (
                          <Typography.Text type="secondary">当前不在线</Typography.Text>
                        )}
                      </Descriptions.Item>
                      <Descriptions.Item label="来源节点">
                        <Typography.Text className="mono">{idToStr(user.originNodeId)}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="创建时间">
                        <Typography.Text className="mono">{formatTime(user.createdAt)}</Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="更新时间" span={2}>
                        <Typography.Text className="mono">{formatTime(user.updatedAt)}</Typography.Text>
                      </Descriptions.Item>
                    </Descriptions>
                  )}
                </Card>

                {user && (
                  <Card className="surface-card" title="Profile JSON">
                    <pre
                      className="mono"
                      style={{
                        margin: 0,
                        padding: 12,
                        borderRadius: 8,
                        background: "var(--bg-code)",
                        overflowX: "auto",
                        fontSize: 13,
                      }}
                    >
                      {parsedProfile.rawJson}
                    </pre>
                  </Card>
                )}
              </Space>
            ),
          },
          {
            key: "relations",
            label: user?.role === ROLES.Channel ? "频道成员（管理者 / 写入者）" : "关联关系（订阅 / 黑名单）",
            children:
              token && user ? (
                <UserRelationsPanel
                  token={token}
                  actor={currentUser}
                  targetUser={user}
                  knownUsers={allUsersQuery.data ?? []}
                />
              ) : (
                <Card className="surface-card" loading />
              ),
          },
          {
            key: "metadata",
            label: "元数据与可见性",
            children:
              token && user ? (
                <UserMetadataPanel
                  token={token}
                  owner={targetRef}
                  canWrite={metadataPerm.allowed}
                  readOnlyReason={metadataPerm.reason}
                />
              ) : (
                <Card className="surface-card" loading />
              ),
          },
        ]}
      />

      {token && (
        <UserFormModal
          open={editing}
          mode="edit"
          token={token}
          actor={currentUser}
          targetUser={user}
          onCancel={() => setEditing(false)}
          onSuccess={(updated, { passwordChanged }) => {
            setEditing(false);
            if (isSameUserRef(currentUser, updated)) {
              updateCurrentUser({
                username: updated.username,
                loginName: updated.loginName,
                role: updated.role,
              });
              if (passwordChanged) {
                refreshRealtimePassword(passwordChanged);
              }
            }
            void queryClient.invalidateQueries({ queryKey: ["user", nodeId, userId] });
            void queryClient.invalidateQueries({ queryKey: ["users"] });
          }}
        />
      )}
    </div>
  );
}
