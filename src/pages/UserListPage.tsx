import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import { Input } from "antd";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  MessageOutlined,
  PlusOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useClusterOnlinePresence } from "@/hooks/useClusterOnlinePresence";
import { deleteUser, listUsers } from "@/api/users";
import { PageHeader } from "@/components/common/PageHeader";
import { QueryStatus } from "@/components/common/QueryStatus";
import { UserFormModal } from "@/components/users/UserFormModal";
import { ROLES, REFETCH_INTERVALS } from "@/utils/constants";
import { formatTime, idToStr } from "@/utils/format";
import {
  ROLE_LABELS,
  formatUserKey,
  getCreatableRoles,
  getDeleteUserPermission,
  getEditUserPermission,
  getRoleColor,
  getRoleLabel,
  isSameUserRef,
  parseUserProfile,
} from "@/utils/users";
import type { User } from "@/types";

export function UserListPage() {
  const { token, user: currentUser, updateCurrentUser, refreshRealtimePassword } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>();
  const [nodeFilter, setNodeFilter] = useState<string>();
  const [hideSystemReserved, setHideSystemReserved] = useState(false);
  const [page, setPage] = useState(1);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token!),
    enabled: !!token,
    refetchInterval: REFETCH_INTERVALS.Users,
  });

  const { onlineNodesByUser, onlineUserCount } = useClusterOnlinePresence(!!token);

  const users = usersQuery.data ?? [];
  const creatableRoles = getCreatableRoles(currentUser?.role);

  const nodeOptions = useMemo(() => {
    const ids = Array.from(new Set(users.map((u) => idToStr(u.nodeId)))).sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true })
    );
    return ids.map((id) => ({ label: `节点 ${id}`, value: id }));
  }, [users]);

  const roleCounts = useMemo(() => {
    const counts = { user: 0, channel: 0, admin: 0 };
    for (const u of users) {
      if (u.role === ROLES.User) counts.user++;
      else if (u.role === ROLES.Channel) counts.channel++;
      else if (u.role === ROLES.Admin || u.role === ROLES.SuperAdmin) counts.admin++;
    }
    return counts;
  }, [users]);

  const term = search.trim().toLowerCase();
  const filteredUsers = users.filter((item) => {
    if (hideSystemReserved && item.systemReserved) return false;
    if (roleFilter && item.role !== roleFilter) return false;
    if (nodeFilter && idToStr(item.nodeId) !== nodeFilter) return false;
    if (!term) return true;
    const displayName = parseUserProfile(item.profileJson).displayName.toLowerCase();
    const key = formatUserKey(item).toLowerCase();
    return (
      item.username.toLowerCase().includes(term) ||
      displayName.includes(term) ||
      (item.loginName ?? "").toLowerCase().includes(term) ||
      idToStr(item.userId).includes(term) ||
      key.includes(term)
    );
  });

  const handleDelete = async (target: User) => {
    if (!token) return;
    const key = formatUserKey(target);
    setDeletingKey(key);
    try {
      await deleteUser(token, target.nodeId, target.userId);
      message.success(`已删除「${target.username}」`);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    } catch (e) {
      message.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeletingKey(null);
    }
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader
        title="用户管理"
        subtitle="管理集群内的普通用户、管理员、通知频道与系统保留账号"
        tags={
          usersQuery.isSuccess ? (
            <Space size={6} wrap>
              <Tag color="blue">{users.length} 个账号</Tag>
              <Tag>用户 {roleCounts.user}</Tag>
              <Tag color="green">频道 {roleCounts.channel}</Tag>
              <Tag color="purple">管理员 {roleCounts.admin}</Tag>
              <Tag color="success">在线 {onlineUserCount}</Tag>
            </Space>
          ) : undefined
        }
        extra={
          creatableRoles.length > 0 ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              新建用户
            </Button>
          ) : undefined
        }
      />

      <QueryStatus
        label="用户目录"
        {...usersQuery}
        hasData={usersQuery.data !== undefined}
        onRefresh={() => {
          void usersQuery.refetch();
        }}
        disabled={!token}
      />

      <Card className="surface-card">
        <div className="toolbar-row">
          <div className="toolbar-filters">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              aria-label="搜索已加载用户的用户名、显示名、登录名或 ID"
              placeholder="搜索：用户名 / 显示名 / 登录名 / ID"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              style={{ width: 280, maxWidth: "100%" }}
            />
            <Select
              allowClear
              aria-label="筛选角色"
              placeholder="全部角色"
              value={roleFilter}
              style={{ width: 150 }}
              onChange={(value) => {
                setRoleFilter(value);
                setPage(1);
              }}
              options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <Select
              allowClear
              aria-label="筛选节点"
              placeholder="全部节点"
              value={nodeFilter}
              style={{ width: 140 }}
              onChange={(value) => {
                setNodeFilter(value);
                setPage(1);
              }}
              options={nodeOptions}
            />
            <Space size={6}>
              <Switch
                size="small"
                checked={hideSystemReserved}
                onChange={(checked) => {
                  setHideSystemReserved(checked);
                  setPage(1);
                }}
              />
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                隐藏系统保留
              </Typography.Text>
            </Space>
          </div>
          <Typography.Text type="secondary">
            已加载 {users.length} 个，筛选后 {filteredUsers.length} 个
          </Typography.Text>
        </div>

        <Table<User>
          dataSource={filteredUsers}
          scroll={{ x: 1020 }}
          pagination={{
            current: page,
            onChange: setPage,
            showTotal: (total) => `共 ${total} 个账号`,
          }}
          rowKey={(record) => formatUserKey(record)}
          loading={usersQuery.isLoading}
          columns={[
            {
              title: "用户标识",
              key: "identity",
              width: 180,
              render: (_: unknown, record) => (
                <Typography.Text className="mono" copyable>
                  {formatUserKey(record)}
                </Typography.Text>
              ),
            },
            {
              title: "用户名 / 显示名称",
              key: "name",
              width: 220,
              render: (_: unknown, record) => {
                const { displayName } = parseUserProfile(record.profileJson);
                const isSelf = isSameUserRef(currentUser, record);
                return (
                  <div>
                    <Space size={6} wrap>
                      <Typography.Text strong>{displayName || record.username}</Typography.Text>
                      {isSelf && <Tag color="cyan">当前登录</Tag>}
                      {record.systemReserved && <Tag color="warning">系统保留</Tag>}
                    </Space>
                    {displayName && displayName !== record.username && (
                      <Typography.Text type="secondary" style={{ display: "block", fontSize: 12 }}>
                        @{record.username}
                      </Typography.Text>
                    )}
                  </div>
                );
              },
            },
            {
              title: "登录名",
              dataIndex: "loginName",
              width: 140,
              render: (loginName?: string) =>
                loginName ? (
                  <Typography.Text className="mono">{loginName}</Typography.Text>
                ) : (
                  <Typography.Text type="secondary">-</Typography.Text>
                ),
            },
            {
              title: "角色",
              dataIndex: "role",
              width: 120,
              render: (r: string) => <Tag color={getRoleColor(r)}>{getRoleLabel(r)}</Tag>,
            },
            {
              title: "在线状态",
              key: "online",
              width: 140,
              render: (_: unknown, record) => {
                const nodes = onlineNodesByUser.get(formatUserKey(record));
                if (!nodes || nodes.length === 0) {
                  return <Typography.Text type="secondary">离线</Typography.Text>;
                }
                return (
                  <Tooltip title={`在线节点：${nodes.join(", ")}`}>
                    <Tag color="success">在线 ({nodes.length})</Tag>
                  </Tooltip>
                );
              },
            },
            {
              title: "更新时间",
              dataIndex: "updatedAt",
              width: 170,
              render: (val: string) => (
                <Typography.Text className="mono">{formatTime(val)}</Typography.Text>
              ),
            },
            {
              title: "操作",
              key: "actions",
              width: 260,
              render: (_: unknown, record) => {
                const key = formatUserKey(record);
                const editPerm = getEditUserPermission(currentUser, record);
                const deletePerm = getDeleteUserPermission(currentUser, record);
                return (
                  <Space size={6}>
                    <Button
                      size="small"
                      icon={<EyeOutlined />}
                      onClick={() =>
                        navigate(`/admin/users/${idToStr(record.nodeId)}/${idToStr(record.userId)}`)
                      }
                    >
                      详情
                    </Button>
                    <Tooltip title={editPerm.allowed ? "编辑资料" : editPerm.reason}>
                      <Button
                        size="small"
                        icon={<EditOutlined />}
                        disabled={!editPerm.allowed}
                        onClick={() => setEditingUser(record)}
                        aria-label="编辑用户"
                      />
                    </Tooltip>
                    <Tooltip title="消息记录">
                      <Button
                        size="small"
                        icon={<MessageOutlined />}
                        onClick={() =>
                          navigate(`/admin/messages/${idToStr(record.nodeId)}/${idToStr(record.userId)}`)
                        }
                        aria-label="查看消息"
                      />
                    </Tooltip>
                    {deletePerm.allowed ? (
                      <Popconfirm
                        title={`确认删除「${record.username}」？`}
                        description="删除后该账号及其登录名绑定将被停用。"
                        onConfirm={() => void handleDelete(record)}
                      >
                        <Tooltip title="删除用户">
                          <Button
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            loading={deletingKey === key}
                            aria-label="删除用户"
                          />
                        </Tooltip>
                      </Popconfirm>
                    ) : (
                      <Tooltip title={deletePerm.reason}>
                        <Button
                          size="small"
                          danger
                          disabled
                          icon={<DeleteOutlined />}
                          aria-label="删除用户"
                        />
                      </Tooltip>
                    )}
                  </Space>
                );
              },
            },
          ]}
        />
      </Card>

      {token && (
        <UserFormModal
          open={createOpen}
          mode="create"
          token={token}
          actor={currentUser}
          onCancel={() => setCreateOpen(false)}
          onSuccess={(created) => {
            setCreateOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["users"] });
            if (created.role === ROLES.Channel) {
              navigate(`/admin/users/${idToStr(created.nodeId)}/${idToStr(created.userId)}`);
            }
          }}
        />
      )}

      {token && (
        <UserFormModal
          open={!!editingUser}
          mode="edit"
          token={token}
          actor={currentUser}
          targetUser={editingUser}
          onCancel={() => setEditingUser(null)}
          onSuccess={(updated, { passwordChanged }) => {
            setEditingUser(null);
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
            void queryClient.invalidateQueries({ queryKey: ["users"] });
            void queryClient.invalidateQueries({
              queryKey: ["user", idToStr(updated.nodeId), idToStr(updated.userId)],
            });
          }}
        />
      )}
    </div>
  );
}
