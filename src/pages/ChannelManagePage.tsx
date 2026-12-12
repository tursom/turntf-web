import { useMemo, useState } from "react";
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
  ReloadOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { deleteUser, getUser, listUserAttachments, listUsers } from "@/api/users";
import { PageHeader } from "@/components/common/PageHeader";
import { UserFormModal } from "@/components/users/UserFormModal";
import { UserMetadataPanel } from "@/components/users/UserMetadataPanel";
import { UserRelationsPanel } from "@/components/users/UserRelationsPanel";
import { AttachmentType, type User } from "@/types";
import { ROLES, isAdminRole } from "@/utils/constants";
import { formatTime, idToStr } from "@/utils/format";
import { encodeText } from "@/utils/text";
import {
  canManageUserMetadata,
  formatUserKey,
  getDeleteUserPermission,
  getEditUserPermission,
  isSameUserRef,
  parseUserProfile,
} from "@/utils/users";

export function ChannelManagePage() {
  const { nodeId, userId } = useParams<{ nodeId: string; userId: string }>();
  const { token, user: currentUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const channelRef = useMemo(
    () => ({ nodeId: idToStr(nodeId ?? ""), userId: idToStr(userId ?? "") }),
    [nodeId, userId]
  );
  const channelKey = formatUserKey(channelRef);
  const actorIsAdmin = isAdminRole(currentUser?.role ?? "");

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token!),
    enabled: !!token,
  });

  const adminChannelQuery = useQuery({
    queryKey: ["user", channelRef.nodeId, channelRef.userId],
    queryFn: () => getUser(token!, channelRef.nodeId, channelRef.userId),
    enabled: !!token && actorIsAdmin && !!nodeId && !!userId,
  });

  const managersQuery = useQuery({
    queryKey: ["attachments", channelKey, AttachmentType.ChannelManager],
    queryFn: () => listUserAttachments(token!, channelRef, AttachmentType.ChannelManager),
    enabled: !!token && !!nodeId && !!userId,
    retry: false,
  });

  if (!nodeId || !userId) return null;

  const isChannelManager = Boolean(
    managersQuery.data?.some((item) => isSameUserRef(item.subject, currentUser))
  );

  const listedChannel = usersQuery.data?.find((u) => isSameUserRef(u, channelRef));
  const resolvedChannel: User | undefined =
    adminChannelQuery.data ??
    listedChannel ??
    (managersQuery.isSuccess
      ? {
          nodeId: channelRef.nodeId,
          userId: channelRef.userId,
          username: `频道 ${channelKey}`,
          loginName: "",
          role: ROLES.Channel,
          profileJson: encodeText("{}"),
          systemReserved: false,
          createdAt: "",
          updatedAt: "",
          originNodeId: channelRef.nodeId,
        }
      : undefined);

  const isNotChannel = resolvedChannel && resolvedChannel.role !== ROLES.Channel;
  const parsedProfile = parseUserProfile(resolvedChannel?.profileJson);
  const editPerm = getEditUserPermission(currentUser, resolvedChannel, { isChannelManager });
  const deletePerm = getDeleteUserPermission(currentUser, resolvedChannel, { isChannelManager });
  const metadataPerm = canManageUserMetadata(currentUser, resolvedChannel, { isChannelManager });

  const handleDelete = async () => {
    if (!token || !resolvedChannel) return;
    setDeleting(true);
    try {
      await deleteUser(token, resolvedChannel.nodeId, resolvedChannel.userId);
      message.success(`已删除频道「${resolvedChannel.username}」`);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      navigate("/contacts", { replace: true });
    } catch (e) {
      message.error(e instanceof Error ? e.message : "删除频道失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title={`频道管理：${parsedProfile.displayName || resolvedChannel?.username || channelKey}`}
        subtitle={`频道标识 ${channelKey}`}
        backLabel="返回联系人"
        onBack={() => navigate("/contacts")}
        tags={
          <Space size={6} wrap>
            <Tag color="green">频道</Tag>
            {isChannelManager && <Tag color="blue">我是频道管理者</Tag>}
          </Space>
        }
        extra={
          <Space wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={managersQuery.isFetching || usersQuery.isFetching}
              onClick={() => {
                void managersQuery.refetch();
                void usersQuery.refetch();
                if (actorIsAdmin) void adminChannelQuery.refetch();
              }}
            >
              刷新
            </Button>
            <Button
              icon={<CommentOutlined />}
              onClick={() => navigate(`/chat/${channelRef.nodeId}/${channelRef.userId}`)}
            >
              进入频道聊天
            </Button>
            <Tooltip title={editPerm.allowed ? "编辑频道资料" : editPerm.reason}>
              <Button
                type="primary"
                icon={<EditOutlined />}
                disabled={!resolvedChannel || !!isNotChannel || !editPerm.allowed}
                onClick={() => setEditing(true)}
              >
                编辑资料
              </Button>
            </Tooltip>
            {deletePerm.allowed && !isNotChannel && (
              <Popconfirm
                title={`确认删除频道「${resolvedChannel?.username}」？`}
                description="删除后该频道将无法继续订阅或发送消息。"
                onConfirm={() => void handleDelete()}
              >
                <Button danger icon={<DeleteOutlined />} loading={deleting}>
                  删除频道
                </Button>
              </Popconfirm>
            )}
          </Space>
        }
      />

      {managersQuery.isError && !actorIsAdmin && (
        <Alert
          type="error"
          showIcon
          message="无权管理该频道"
          description="仅系统管理员或该频道的管理者（channel_manager）可查看和配置频道权限与元数据。"
          style={{ marginBottom: 16 }}
        />
      )}

      {isNotChannel && (
        <Alert
          type="warning"
          showIcon
          message="该目标不是频道账号，无法在此页面按频道管理。"
          style={{ marginBottom: 16 }}
        />
      )}

      {resolvedChannel && !isNotChannel && (
        <Tabs
          items={[
            {
              key: "members",
              label: "频道成员（管理者 / 写入者）",
              children: token ? (
                <UserRelationsPanel
                  token={token}
                  actor={currentUser}
                  targetUser={resolvedChannel}
                  knownUsers={usersQuery.data ?? []}
                  isChannelManager={isChannelManager}
                />
              ) : null,
            },
            {
              key: "metadata",
              label: "可见性与频道元数据",
              children: token ? (
                <UserMetadataPanel
                  token={token}
                  owner={channelRef}
                  canWrite={metadataPerm.allowed}
                  readOnlyReason={metadataPerm.reason}
                  title="频道可见性与元数据"
                />
              ) : null,
            },
            {
              key: "overview",
              label: "频道资料",
              children: (
                <Card className="surface-card" title="基本信息">
                  <Descriptions column={{ xs: 1, sm: 2 }} bordered>
                    <Descriptions.Item label="节点 ID">
                      <Typography.Text className="mono">{resolvedChannel.nodeId}</Typography.Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="频道 ID">
                      <Typography.Text className="mono">{resolvedChannel.userId}</Typography.Text>
                    </Descriptions.Item>
                    <Descriptions.Item label="频道名称">{resolvedChannel.username}</Descriptions.Item>
                    <Descriptions.Item label="显示名称">
                      {parsedProfile.displayName || <Typography.Text type="secondary">-</Typography.Text>}
                    </Descriptions.Item>
                    {resolvedChannel.createdAt && (
                      <Descriptions.Item label="创建时间">
                        <Typography.Text className="mono">{formatTime(resolvedChannel.createdAt)}</Typography.Text>
                      </Descriptions.Item>
                    )}
                    {resolvedChannel.updatedAt && (
                      <Descriptions.Item label="更新时间">
                        <Typography.Text className="mono">{formatTime(resolvedChannel.updatedAt)}</Typography.Text>
                      </Descriptions.Item>
                    )}
                  </Descriptions>
                </Card>
              ),
            },
          ]}
        />
      )}

      {token && resolvedChannel && (
        <UserFormModal
          open={editing}
          mode="edit"
          token={token}
          actor={currentUser}
          targetUser={resolvedChannel}
          isChannelManager={isChannelManager}
          onCancel={() => setEditing(false)}
          onSuccess={() => {
            setEditing(false);
            void queryClient.invalidateQueries({ queryKey: ["users"] });
            void queryClient.invalidateQueries({
              queryKey: ["user", channelRef.nodeId, channelRef.userId],
            });
          }}
        />
      )}
    </div>
  );
}
