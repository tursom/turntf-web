import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  StopOutlined,
  TeamOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AttachmentType,
  type Attachment,
  type AuthUser,
  type BlacklistEntry,
  type Subscription,
  type User,
  type UserRef,
} from "@/types";
import {
  blockUser,
  deleteUserAttachment,
  listBlockedUsers,
  listUserAttachments,
  unblockUser,
  upsertUserAttachment,
} from "@/api/users";
import { listSubscriptions, subscribeChannel, unsubscribeChannel } from "@/api/subscriptions";
import { resolveDisplayName } from "@/hooks/useUserDisplayName";
import { ROLES } from "@/utils/constants";
import { formatTime, idToStr } from "@/utils/format";
import {
  canManageChannelMembers,
  canManageUserRelations,
  formatUserKey,
  getRoleColor,
  getRoleLabel,
  isLoginRole,
  isSameUserRef,
  parseUserKeyInput,
} from "@/utils/users";

function UserTargetSelector({
  candidates,
  placeholder,
  disabled,
  loading,
  buttonLabel,
  buttonDanger = false,
  onSubmit,
}: {
  candidates: User[];
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  buttonLabel: string;
  buttonDanger?: boolean;
  onSubmit: (target: UserRef) => Promise<void>;
}) {
  const [selectedKey, setSelectedKey] = useState<string | undefined>();
  const [manualInput, setManualInput] = useState("");
  const pendingRef = useRef(false);

  const options = useMemo(
    () =>
      candidates.map((u) => {
        const key = formatUserKey(u);
        const display = resolveDisplayName(u);
        const label = display !== u.username ? `${display} (@${u.username})` : u.username;
        return {
          value: key,
          label: `${label} [${key}]`,
        };
      }),
    [candidates]
  );

  const handleConfirm = async () => {
    if (disabled || pendingRef.current) return;
    const raw = manualInput.trim() || selectedKey || "";
    const parsed = parseUserKeyInput(raw);
    if (!parsed) {
      message.error("请选择目标或输入有效的 nodeId:userId（例如 1:1001）");
      return;
    }
    pendingRef.current = true;
    try {
      await onSubmit(parsed);
      setSelectedKey(undefined);
      setManualInput("");
    } finally {
      pendingRef.current = false;
    }
  };

  return (
    <Space wrap style={{ marginBottom: 14, width: "100%" }}>
      {options.length > 0 && (
        <Select
          showSearch
          allowClear
          disabled={disabled || loading}
          value={selectedKey}
          onChange={(val) => {
            setSelectedKey(val);
            if (val) setManualInput("");
          }}
          placeholder={placeholder}
          optionFilterProp="label"
          style={{ width: 280, maxWidth: "100%" }}
          options={options}
        />
      )}
      <Input
        allowClear
        disabled={disabled || loading}
        value={manualInput}
        onChange={(e) => {
          setManualInput(e.target.value);
          if (e.target.value) setSelectedKey(undefined);
        }}
        onPressEnter={() => void handleConfirm()}
        placeholder="或手动输入 nodeId:userId"
        className="mono"
        style={{ width: 200 }}
      />
      <Button
        type={buttonDanger ? "default" : "primary"}
        danger={buttonDanger}
        icon={buttonDanger ? <StopOutlined /> : <PlusOutlined />}
        disabled={disabled}
        loading={loading}
        onClick={() => void handleConfirm()}
      >
        {buttonLabel}
      </Button>
    </Space>
  );
}

function renderResolvedUser(ref: UserRef, userMap: Map<string, User>) {
  const key = formatUserKey(ref);
  const matched = userMap.get(key);
  if (!matched) {
    return <Typography.Text className="mono">{key}</Typography.Text>;
  }
  const display = resolveDisplayName(matched);
  return (
    <Space size={6} wrap>
      <Typography.Text strong>{display}</Typography.Text>
      {display !== matched.username && (
        <Typography.Text type="secondary">({matched.username})</Typography.Text>
      )}
      <Tag color={getRoleColor(matched.role)}>{getRoleLabel(matched.role)}</Tag>
      <Typography.Text type="secondary" className="mono" style={{ fontSize: 12 }}>
        {key}
      </Typography.Text>
    </Space>
  );
}

export interface UserBlacklistPanelProps {
  token: string;
  owner: UserRef;
  knownUsers?: User[];
  canManage: boolean;
  readOnlyReason?: string;
  title?: string;
}

export function UserBlacklistPanel({
  token,
  owner,
  knownUsers = [],
  canManage,
  readOnlyReason,
  title = "用户黑名单",
}: UserBlacklistPanelProps) {
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const ownerKey = formatUserKey(owner);

  const blacklistQuery = useQuery({
    queryKey: ["blacklist", ownerKey],
    queryFn: () => listBlockedUsers(token, owner),
    enabled: !!token && !!owner.nodeId && !!owner.userId,
  });

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of knownUsers) {
      map.set(formatUserKey(u), u);
    }
    return map;
  }, [knownUsers]);

  const entries = blacklistQuery.data ?? [];
  const blockedKeys = new Set(entries.map((entry) => formatUserKey(entry.blocked)));
  const blockableCandidates = knownUsers.filter(
    (u) =>
      u.role === ROLES.User &&
      !isSameUserRef(u, owner) &&
      !blockedKeys.has(formatUserKey(u))
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["blacklist", ownerKey] });
    void queryClient.invalidateQueries({ queryKey: ["users"] });
  };

  const handleBlock = async (target: UserRef) => {
    if (isSameUserRef(target, owner)) {
      message.error("不能将自己加入黑名单");
      return;
    }
    setSubmitting(true);
    try {
      await blockUser(token, owner, target);
      message.success("已加入黑名单");
      invalidate();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "拉黑操作失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnblock = async (target: UserRef) => {
    setSubmitting(true);
    try {
      await unblockUser(token, owner, target);
      message.success("已移出黑名单");
      invalidate();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "解除拉黑失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card
      className="surface-card"
      title={
        <Space size={8}>
          <span>{title}</span>
          {blacklistQuery.isSuccess && <Tag>{entries.length} 人</Tag>}
        </Space>
      }
      extra={
        <Button
          icon={<ReloadOutlined />}
          loading={blacklistQuery.isFetching}
          onClick={() => void blacklistQuery.refetch()}
        >
          刷新
        </Button>
      }
    >
      {!canManage && readOnlyReason && (
        <Alert type="info" showIcon message={readOnlyReason} style={{ marginBottom: 14 }} />
      )}
      {canManage && (
        <>
          <Typography.Text type="secondary" style={{ display: "block", marginBottom: 10, fontSize: 12 }}>
            加入黑名单后，对方无法向该用户发送私聊消息；系统规则仅允许拉黑普通用户（user 角色）。
          </Typography.Text>
          <UserTargetSelector
            candidates={blockableCandidates}
            placeholder="选择要拉黑的普通用户"
            loading={submitting}
            buttonLabel="加入黑名单"
            buttonDanger
            onSubmit={handleBlock}
          />
        </>
      )}

      {blacklistQuery.isError && (
        <Alert
          type="error"
          showIcon
          message="黑名单加载失败"
          description={blacklistQuery.error instanceof Error ? blacklistQuery.error.message : "请稍后重试"}
          style={{ marginBottom: 14 }}
        />
      )}

      <Table<BlacklistEntry>
        dataSource={entries}
        loading={blacklistQuery.isLoading}
        rowKey={(record) => formatUserKey(record.blocked)}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        scroll={{ x: 560 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="黑名单为空" /> }}
        columns={[
          {
            title: "被屏蔽用户",
            key: "blocked",
            render: (_: unknown, record) => renderResolvedUser(record.blocked, userMap),
          },
          {
            title: "拉黑时间",
            dataIndex: "blockedAt",
            width: 190,
            render: (val: string) => <Typography.Text className="mono">{formatTime(val)}</Typography.Text>,
          },
          ...(canManage
            ? [
                {
                  title: "操作",
                  key: "actions",
                  width: 120,
                  render: (_: unknown, record: BlacklistEntry) => (
                    <Popconfirm
                      title="确认将该用户移出黑名单？"
                      onConfirm={() => void handleUnblock(record.blocked)}
                    >
                      <Button size="small" icon={<DeleteOutlined />} loading={submitting}>
                        解除拉黑
                      </Button>
                    </Popconfirm>
                  ),
                },
              ]
            : []),
        ]}
      />
    </Card>
  );
}

export interface UserRelationsPanelProps {
  token: string;
  actor: AuthUser | null;
  targetUser: User;
  knownUsers?: User[];
  isChannelManager?: boolean;
}

export function UserRelationsPanel({
  token,
  actor,
  targetUser,
  knownUsers = [],
  isChannelManager = false,
}: UserRelationsPanelProps) {
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);

  const ownerRef: UserRef = {
    nodeId: idToStr(targetUser.nodeId),
    userId: idToStr(targetUser.userId),
  };
  const ownerKey = formatUserKey(ownerRef);
  const isChannel = targetUser.role === ROLES.Channel;
  const canLogin = isLoginRole(targetUser.role);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of knownUsers) {
      map.set(formatUserKey(u), u);
    }
    return map;
  }, [knownUsers]);

  const channelPerm = canManageChannelMembers(actor, targetUser, { isChannelManager });
  const relationPerm = canManageUserRelations(actor, targetUser);

  const managersQuery = useQuery({
    queryKey: ["attachments", ownerKey, AttachmentType.ChannelManager],
    queryFn: () => listUserAttachments(token, ownerRef, AttachmentType.ChannelManager),
    enabled: !!token && isChannel,
  });

  const writersQuery = useQuery({
    queryKey: ["attachments", ownerKey, AttachmentType.ChannelWriter],
    queryFn: () => listUserAttachments(token, ownerRef, AttachmentType.ChannelWriter),
    enabled: !!token && isChannel,
  });

  const subsQuery = useQuery({
    queryKey: ["subscriptions", ownerKey],
    queryFn: () => listSubscriptions(token, ownerRef.nodeId, ownerRef.userId),
    enabled: !!token && canLogin,
  });

  const invalidateChannelAttachments = () => {
    void queryClient.invalidateQueries({ queryKey: ["attachments", ownerKey] });
    void queryClient.invalidateQueries({ queryKey: ["users"] });
  };

  const invalidateSubscriptions = () => {
    void queryClient.invalidateQueries({ queryKey: ["subscriptions", ownerKey] });
    if (isSameUserRef(actor, ownerRef)) {
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    }
  };

  const handleUpsertChannelRole = async (
    type: typeof AttachmentType.ChannelManager | typeof AttachmentType.ChannelWriter,
    subject: UserRef
  ) => {
    setSubmitting(true);
    try {
      await upsertUserAttachment(token, ownerRef, subject, type);
      message.success(
        type === AttachmentType.ChannelManager ? "已添加频道管理者" : "已添加频道写入者"
      );
      invalidateChannelAttachments();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "添加频道成员失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveChannelRole = async (
    type: typeof AttachmentType.ChannelManager | typeof AttachmentType.ChannelWriter,
    subject: UserRef
  ) => {
    setSubmitting(true);
    try {
      await deleteUserAttachment(token, ownerRef, subject, type);
      message.success(
        type === AttachmentType.ChannelManager ? "已移除频道管理者" : "已移除频道写入者"
      );
      invalidateChannelAttachments();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "移除频道成员失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubscribe = async (channel: UserRef) => {
    setSubmitting(true);
    try {
      await subscribeChannel(token, ownerRef.nodeId, ownerRef.userId, channel.nodeId, channel.userId);
      message.success("已添加频道订阅");
      invalidateSubscriptions();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "订阅失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsubscribe = async (channel: UserRef) => {
    setSubmitting(true);
    try {
      await unsubscribeChannel(token, ownerRef.nodeId, ownerRef.userId, channel.nodeId, channel.userId);
      message.success("已取消频道订阅");
      invalidateSubscriptions();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "取消订阅失败");
    } finally {
      setSubmitting(false);
    }
  };

  if (isChannel) {
    const managers = managersQuery.data ?? [];
    const writers = writersQuery.data ?? [];
    const managerKeys = new Set(managers.map((m) => formatUserKey(m.subject)));
    const writerKeys = new Set(writers.map((w) => formatUserKey(w.subject)));
    const loginCandidates = knownUsers.filter((u) => isLoginRole(u.role));

    return (
      <Card className="surface-card" title={<Space size={8}><TeamOutlined /><span>频道权限成员</span></Space>}>
        {!channelPerm.allowed && channelPerm.reason && (
          <Alert type="info" showIcon message={channelPerm.reason} style={{ marginBottom: 14 }} />
        )}
        <Tabs
          items={[
            {
              key: "managers",
              label: `频道管理者 (${managers.length})`,
              children: (
                <div>
                  {channelPerm.allowed && (
                    <>
                      <Typography.Text type="secondary" style={{ display: "block", marginBottom: 10, fontSize: 12 }}>
                        频道管理者可修改频道资料、元数据、授权成员以及删除频道；系统要求至少保留 1 名管理者。
                      </Typography.Text>
                      <UserTargetSelector
                        candidates={loginCandidates.filter((u) => !managerKeys.has(formatUserKey(u)))}
                        placeholder="选择要设为频道管理者的用户"
                        loading={submitting}
                        buttonLabel="添加管理者"
                        onSubmit={(subject) =>
                          handleUpsertChannelRole(AttachmentType.ChannelManager, subject)
                        }
                      />
                    </>
                  )}
                  {managersQuery.isError && (
                    <Alert
                      type="error"
                      showIcon
                      message="管理者列表加载失败"
                      description={managersQuery.error instanceof Error ? managersQuery.error.message : "请稍后重试"}
                      style={{ marginBottom: 12 }}
                    />
                  )}
                  <Table<Attachment>
                    dataSource={managers}
                    loading={managersQuery.isLoading}
                    rowKey={(record) => formatUserKey(record.subject)}
                    pagination={{ pageSize: 10, hideOnSinglePage: true }}
                    scroll={{ x: 560 }}
                    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无频道管理者" /> }}
                    columns={[
                      {
                        title: "成员",
                        key: "subject",
                        render: (_: unknown, record) => renderResolvedUser(record.subject, userMap),
                      },
                      {
                        title: "授权时间",
                        dataIndex: "attachedAt",
                        width: 190,
                        render: (val: string) => (
                          <Typography.Text className="mono">{formatTime(val)}</Typography.Text>
                        ),
                      },
                      ...(channelPerm.allowed
                        ? [
                            {
                              title: "操作",
                              key: "actions",
                              width: 120,
                              render: (_: unknown, record: Attachment) => {
                                const isLast = managers.length <= 1;
                                return isLast ? (
                                  <Tooltip title="系统规定至少保留一名频道管理者">
                                    <Button size="small" danger disabled icon={<DeleteOutlined />}>
                                      移除
                                    </Button>
                                  </Tooltip>
                                ) : (
                                  <Popconfirm
                                    title="确认移除该频道管理者？"
                                    onConfirm={() =>
                                      void handleRemoveChannelRole(
                                        AttachmentType.ChannelManager,
                                        record.subject
                                      )
                                    }
                                  >
                                    <Button
                                      size="small"
                                      danger
                                      icon={<DeleteOutlined />}
                                      loading={submitting}
                                    >
                                      移除
                                    </Button>
                                  </Popconfirm>
                                );
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
              ),
            },
            {
              key: "writers",
              label: `频道写入者 (${writers.length})`,
              children: (
                <div>
                  {channelPerm.allowed && (
                    <>
                      <Typography.Text type="secondary" style={{ display: "block", marginBottom: 10, fontSize: 12 }}>
                        普通用户需要被授予「频道写入者」权限，才可向此频道发送消息。
                      </Typography.Text>
                      <UserTargetSelector
                        candidates={loginCandidates.filter((u) => !writerKeys.has(formatUserKey(u)))}
                        placeholder="选择要授予写入权限的用户"
                        loading={submitting}
                        buttonLabel="添加写入者"
                        onSubmit={(subject) =>
                          handleUpsertChannelRole(AttachmentType.ChannelWriter, subject)
                        }
                      />
                    </>
                  )}
                  {writersQuery.isError && (
                    <Alert
                      type="error"
                      showIcon
                      message="写入者列表加载失败"
                      description={writersQuery.error instanceof Error ? writersQuery.error.message : "请稍后重试"}
                      style={{ marginBottom: 12 }}
                    />
                  )}
                  <Table<Attachment>
                    dataSource={writers}
                    loading={writersQuery.isLoading}
                    rowKey={(record) => formatUserKey(record.subject)}
                    pagination={{ pageSize: 10, hideOnSinglePage: true }}
                    scroll={{ x: 560 }}
                    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无频道写入者" /> }}
                    columns={[
                      {
                        title: "成员",
                        key: "subject",
                        render: (_: unknown, record) => renderResolvedUser(record.subject, userMap),
                      },
                      {
                        title: "授权时间",
                        dataIndex: "attachedAt",
                        width: 190,
                        render: (val: string) => (
                          <Typography.Text className="mono">{formatTime(val)}</Typography.Text>
                        ),
                      },
                      ...(channelPerm.allowed
                        ? [
                            {
                              title: "操作",
                              key: "actions",
                              width: 120,
                              render: (_: unknown, record: Attachment) => (
                                <Popconfirm
                                  title="确认移除该频道写入者？"
                                  onConfirm={() =>
                                    void handleRemoveChannelRole(
                                      AttachmentType.ChannelWriter,
                                      record.subject
                                    )
                                  }
                                >
                                  <Button
                                    size="small"
                                    danger
                                    icon={<DeleteOutlined />}
                                    loading={submitting}
                                  >
                                    移除
                                  </Button>
                                </Popconfirm>
                              ),
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>
    );
  }

  if (!canLogin) {
    return (
      <Card className="surface-card" title="关联关系">
        <Alert
          type="info"
          showIcon
          message={`${getRoleLabel(targetUser.role)}账号属于非登录系统角色，不支持频道订阅或个人黑名单`}
        />
      </Card>
    );
  }

  const subs = subsQuery.data ?? [];
  const subKeys = new Set(subs.map((s) => formatUserKey(s.channel)));
  const channelCandidates = knownUsers.filter(
    (u) => u.role === ROLES.Channel && !subKeys.has(formatUserKey(u))
  );

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Card
        className="surface-card"
        title={
          <Space size={8}>
            <UserAddOutlined />
            <span>频道订阅</span>
            {subsQuery.isSuccess && <Tag color="blue">{subs.length} 个</Tag>}
          </Space>
        }
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={subsQuery.isFetching}
            onClick={() => void subsQuery.refetch()}
          >
            刷新
          </Button>
        }
      >
        {relationPerm.allowed && (
          <UserTargetSelector
            candidates={channelCandidates}
            placeholder="选择要订阅的频道"
            loading={submitting}
            buttonLabel="添加订阅"
            onSubmit={handleSubscribe}
          />
        )}
        {subsQuery.isError && (
          <Alert
            type="error"
            showIcon
            message="订阅列表加载失败"
            description={subsQuery.error instanceof Error ? subsQuery.error.message : "请稍后重试"}
            style={{ marginBottom: 12 }}
          />
        )}
        <Table<Subscription>
          dataSource={subs}
          loading={subsQuery.isLoading}
          rowKey={(record) => formatUserKey(record.channel)}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          scroll={{ x: 560 }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无频道订阅" /> }}
          columns={[
            {
              title: "已订阅频道",
              key: "channel",
              render: (_: unknown, record) => renderResolvedUser(record.channel, userMap),
            },
            {
              title: "订阅时间",
              dataIndex: "subscribedAt",
              width: 190,
              render: (val: string) => (
                <Typography.Text className="mono">{formatTime(val)}</Typography.Text>
              ),
            },
            ...(relationPerm.allowed
              ? [
                  {
                    title: "操作",
                    key: "actions",
                    width: 120,
                    render: (_: unknown, record: Subscription) => (
                      <Popconfirm
                        title="确认取消该频道订阅？"
                        onConfirm={() => void handleUnsubscribe(record.channel)}
                      >
                        <Button size="small" danger icon={<DeleteOutlined />} loading={submitting}>
                          取消订阅
                        </Button>
                      </Popconfirm>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>

      <UserBlacklistPanel
        token={token}
        owner={ownerRef}
        knownUsers={knownUsers}
        canManage={relationPerm.allowed}
        readOnlyReason={relationPerm.reason}
      />
    </Space>
  );
}
