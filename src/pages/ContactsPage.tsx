import { useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Skeleton,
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
  MessageOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SettingOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { resolveDisplayName } from "@/hooks/useUserDisplayName";
import { blockUser, listBlockedUsers, listUsers, unblockUser } from "@/api/users";
import { listSubscriptions, subscribeChannel, unsubscribeChannel } from "@/api/subscriptions";
import { PageHeader } from "@/components/common/PageHeader";
import { UserBlacklistPanel } from "@/components/users/UserRelationsPanel";
import { ROLES, isAdminRole } from "@/utils/constants";
import { formatTime, idToStr } from "@/utils/format";
import { formatUserKey, getRoleColor, getRoleLabel, parseUserKeyInput } from "@/utils/users";

export function ContactsPage() {
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const submitting = useRef(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [channelLookup, setChannelLookup] = useState("");

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => listUsers(token!),
    enabled: !!token,
  });
  const subsQuery = useQuery({
    queryKey: ["subscriptions"],
    queryFn: () => listSubscriptions(token!, user!.nodeId, user!.userId),
    enabled: !!token && !!user,
  });
  const blacklistQuery = useQuery({
    queryKey: ["blacklist", user ? formatUserKey(user) : ""],
    queryFn: () => listBlockedUsers(token!, { nodeId: user!.nodeId, userId: user!.userId }),
    enabled: !!token && !!user,
  });

  const canChangeSubs = !!token && !!user && subsQuery.isSuccess && !subsQuery.isFetching;
  const subs = subsQuery.data ?? [];
  const subKeys = new Set(subs.map((s) => `${s.channel.nodeId}:${s.channel.userId}`));
  const blockedList = blacklistQuery.data ?? [];
  const blockedKeys = new Set(blockedList.map((b) => formatUserKey(b.blocked)));

  const changeSubscription = async (nodeId: string, userId: string, remove: boolean) => {
    if (!token || !user || !canChangeSubs || submitting.current) return;
    const key = `${nodeId}:${userId}`;
    if (subKeys.has(key) !== remove) return;
    submitting.current = true;
    setPendingKey(key);
    try {
      const action = remove ? unsubscribeChannel : subscribeChannel;
      await action(token, user.nodeId, user.userId, nodeId, userId);
      message.success(remove ? "已取消订阅" : "订阅成功");
    } catch (e) {
      message.error(e instanceof Error ? e.message : "订阅操作失败");
    } finally {
      try {
        await queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      } finally {
        submitting.current = false;
        setPendingKey(null);
      }
    }
  };

  const toggleBlock = async (nodeId: string, userId: string, unblock: boolean) => {
    if (!token || !user || submitting.current) return;
    const key = `block:${nodeId}:${userId}`;
    submitting.current = true;
    setPendingKey(key);
    try {
      const ownerRef = { nodeId: user.nodeId, userId: user.userId };
      const targetRef = { nodeId, userId };
      if (unblock) {
        await unblockUser(token, ownerRef, targetRef);
        message.success("已解除拉黑");
      } else {
        await blockUser(token, ownerRef, targetRef);
        message.success("已加入黑名单");
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["blacklist", formatUserKey(user)] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
      ]);
    } catch (e) {
      message.error(e instanceof Error ? e.message : "黑名单操作失败");
    } finally {
      submitting.current = false;
      setPendingKey(null);
    }
  };

  const chatButton = (record: { nodeId: string; userId: string }) => (
    <Button
      size="small"
      icon={<MessageOutlined />}
      onClick={() => navigate(`/chat/${idToStr(record.nodeId)}/${idToStr(record.userId)}`)}
    >
      聊天
    </Button>
  );

  const subscriptionButton = (record: { nodeId: string; userId: string }) => {
    const key = `${record.nodeId}:${record.userId}`;
    const known = subsQuery.isSuccess;
    const isSub = known && subKeys.has(key);
    const disabled = !canChangeSubs || pendingKey !== null;
    const button = (
      <Button
        size="small"
        danger={isSub}
        icon={isSub ? <DeleteOutlined /> : <PlusOutlined />}
        loading={pendingKey === key}
        disabled={disabled}
        onClick={isSub ? undefined : () => void changeSubscription(record.nodeId, record.userId, false)}
      >
        {!known ? "订阅状态未知" : isSub ? "取消订阅" : "订阅"}
      </Button>
    );
    return isSub ? (
      <Popconfirm
        title="确认取消订阅？"
        disabled={disabled}
        okButtonProps={{ disabled, loading: pendingKey === key }}
        onConfirm={() => changeSubscription(record.nodeId, record.userId, true)}
      >
        {button}
      </Popconfirm>
    ) : (
      button
    );
  };

  const blockButton = (record: { nodeId: string; userId: string; role: string }) => {
    if (record.role !== ROLES.User) return null;
    const key = formatUserKey(record);
    const isBlocked = blockedKeys.has(key);
    const loading = pendingKey === `block:${key}`;
    if (isBlocked) {
      return (
        <Popconfirm
          title="确认将该用户移出黑名单？"
          onConfirm={() => void toggleBlock(record.nodeId, record.userId, true)}
        >
          <Button size="small" loading={loading} disabled={pendingKey !== null && !loading}>
            解除拉黑
          </Button>
        </Popconfirm>
      );
    }
    return (
      <Popconfirm
        title="确认拉黑该用户？"
        description="拉黑后对方将无法向你发送私聊消息。"
        onConfirm={() => void toggleBlock(record.nodeId, record.userId, false)}
      >
        <Button
          size="small"
          danger
          icon={<StopOutlined />}
          loading={loading}
          disabled={pendingKey !== null && !loading}
        >
          拉黑
        </Button>
      </Popconfirm>
    );
  };

  const manageChannelButton = (record: { nodeId: string; userId: string }) => {
    const nid = idToStr(record.nodeId);
    const uid = idToStr(record.userId);
    const targetPath = isAdminRole(user?.role ?? "")
      ? `/admin/users/${nid}/${uid}`
      : `/channels/${nid}/${uid}`;
    return (
      <Tooltip title="管理频道成员、可见性与元数据">
        <Button size="small" icon={<SettingOutlined />} onClick={() => navigate(targetPath)}>
          管理
        </Button>
      </Tooltip>
    );
  };

  const users = usersQuery.data ?? [];
  const term = search.trim().toLowerCase();
  const matchesTerm = (candidate: (typeof users)[number]) => {
    if (!term) return true;
    const displayName = resolveDisplayName(candidate).toLowerCase();
    return (
      candidate.username.toLowerCase().includes(term) ||
      displayName.includes(term) ||
      formatUserKey(candidate).toLowerCase().includes(term)
    );
  };

  const chs = users.filter((u) => u.role === ROLES.Channel && matchesTerm(u));
  const reg = users.filter(
    (candidate) =>
      candidate.role !== ROLES.Channel &&
      `${candidate.nodeId}:${candidate.userId}` !== `${user?.nodeId}:${user?.userId}` &&
      matchesTerm(candidate),
  );

  const userCols = [
    {
      title: "标识",
      key: "identity",
      width: 170,
      render: (_: unknown, record: (typeof users)[number]) => (
        <Typography.Text className="mono">{formatUserKey(record)}</Typography.Text>
      ),
    },
    {
      title: "名称",
      key: "name",
      render: (_: unknown, record: (typeof users)[number]) => {
        const displayName = resolveDisplayName(record);
        return (
          <Space size={6} wrap>
            <Typography.Text strong>{displayName}</Typography.Text>
            {displayName !== record.username && (
              <Typography.Text type="secondary">(@{record.username})</Typography.Text>
            )}
            {blockedKeys.has(formatUserKey(record)) && <Tag color="error">已拉黑</Tag>}
          </Space>
        );
      },
    },
    {
      title: "角色",
      dataIndex: "role",
      width: 120,
      render: (r: string) => <Tag color={getRoleColor(r)}>{getRoleLabel(r)}</Tag>,
    },
    {
      title: "操作",
      width: 240,
      render: (_: unknown, record: (typeof users)[number]) => (
        <Space wrap>
          {chatButton(record)}
          {blockButton(record)}
        </Space>
      ),
    },
  ];

  const chCols = [
    {
      title: "频道标识",
      key: "identity",
      width: 170,
      render: (_: unknown, record: (typeof users)[number]) => (
        <Typography.Text className="mono">{formatUserKey(record)}</Typography.Text>
      ),
    },
    {
      title: "频道名称",
      key: "name",
      render: (_: unknown, record: (typeof users)[number]) => {
        const displayName = resolveDisplayName(record);
        return (
          <Space size={6} wrap>
            <Typography.Text strong>{displayName}</Typography.Text>
            {displayName !== record.username && (
              <Typography.Text type="secondary">(@{record.username})</Typography.Text>
            )}
          </Space>
        );
      },
    },
    {
      title: "操作",
      width: 280,
      render: (_: unknown, record: (typeof users)[number]) => (
        <Space wrap>
          {subscriptionButton(record)}
          {chatButton(record)}
          {manageChannelButton(record)}
        </Space>
      ),
    },
  ];

  const subCols = [
    {
      title: "节点 ID",
      dataIndex: ["channel", "nodeId"],
      render: (value: string) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
    },
    {
      title: "频道 ID",
      dataIndex: ["channel", "userId"],
      render: (value: string) => <Typography.Text className="mono">{idToStr(value)}</Typography.Text>,
    },
    {
      title: "订阅时间",
      dataIndex: "subscribedAt",
      render: (value: string) => <Typography.Text className="mono">{formatTime(value)}</Typography.Text>,
    },
    {
      title: "操作",
      width: 280,
      render: (_: unknown, record: { channel: { nodeId: string; userId: string } }) => (
        <Space wrap>
          {chatButton(record.channel)}
          {subscriptionButton(record.channel)}
          {manageChannelButton(record.channel)}
        </Space>
      ),
    },
  ];

  const feedback = (query: typeof usersQuery | typeof subsQuery, label: string) => {
    if (query.isError) {
      return (
        <Alert
          type="error"
          showIcon
          message={`${label}加载失败`}
          description={query.data ? "当前显示上次成功加载的数据。" : "暂时无法获取数据。"}
          action={
            <Button
              icon={<ReloadOutlined />}
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              重试
            </Button>
          }
        />
      );
    }
    if (query.isPending) {
      return query.fetchStatus === "fetching" ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : (
        <Alert
          type="warning"
          showIcon
          message={`${label}尚未加载，请检查登录或网络状态`}
          action={
            <Button
              disabled={!token || (label === "订阅列表" && !user)}
              onClick={() => void query.refetch()}
            >
              重试
            </Button>
          }
        />
      );
    }
    return null;
  };

  const empty = (query: typeof usersQuery | typeof subsQuery, description: string) => (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        query.isError ? "数据暂不可用" : query.isPending ? "数据尚未就绪" : description
      }
    />
  );

  const openDirectChannelManage = () => {
    const parsed = parseUserKeyInput(channelLookup);
    if (!parsed) {
      message.error("请输入有效的频道 ID，格式为 nodeId:userId（例如 1:1001）");
      return;
    }
    navigate(`/channels/${parsed.nodeId}/${parsed.userId}`);
  };

  return (
    <div style={{ minWidth: 0 }}>
      <PageHeader title="联系人" subtitle="发起即时对话、管理频道订阅、频道授权与个人黑名单" />

      <Space direction="vertical" size="middle" style={{ width: "100%", marginBottom: 16 }}>
        {feedback(usersQuery, "用户和频道列表")}
        {feedback(subsQuery, "订阅列表")}
      </Space>

      <Card className="surface-card" styles={{ body: { paddingTop: 12 } }}>
        <div className="toolbar-row">
          <div className="toolbar-filters">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="搜索联系人 / 频道：名称或 nodeId:userId"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 280, maxWidth: "100%" }}
            />
          </div>
          <Space wrap>
            <Input
              allowClear
              className="mono"
              placeholder="管理指定频道 (nodeId:userId)"
              value={channelLookup}
              onChange={(e) => setChannelLookup(e.target.value)}
              onPressEnter={openDirectChannelManage}
              style={{ width: 230 }}
            />
            <Button icon={<SettingOutlined />} onClick={openDirectChannelManage}>
              进入频道管理
            </Button>
          </Space>
        </div>

        <Tabs
          items={[
            {
              key: "users",
              label: `用户 (${reg.length})`,
              children: (
                <Table
                  dataSource={reg}
                  loading={usersQuery.isFetching}
                  scroll={{ x: 720 }}
                  locale={{ emptyText: empty(usersQuery, "暂无其他用户") }}
                  rowKey={(record) => `${record.nodeId}:${record.userId}`}
                  columns={userCols}
                />
              ),
            },
            {
              key: "channels",
              label: `频道 (${chs.length})`,
              children: (
                <Table
                  dataSource={chs}
                  loading={usersQuery.isFetching}
                  scroll={{ x: 640 }}
                  locale={{ emptyText: empty(usersQuery, "暂无频道") }}
                  rowKey={(record) => `${record.nodeId}:${record.userId}`}
                  columns={chCols}
                />
              ),
            },
            {
              key: "subscriptions",
              label: `我的订阅 (${subs.length})`,
              children: (
                <Table
                  dataSource={subs}
                  loading={subsQuery.isFetching}
                  scroll={{ x: 720 }}
                  locale={{ emptyText: empty(subsQuery, "暂无订阅") }}
                  rowKey={(record) => `${record.channel.nodeId}:${record.channel.userId}`}
                  columns={subCols}
                />
              ),
            },
            {
              key: "blacklist",
              label: `黑名单 (${blockedList.length})`,
              children:
                token && user ? (
                  <UserBlacklistPanel
                    token={token}
                    owner={{ nodeId: user.nodeId, userId: user.userId }}
                    knownUsers={users}
                    canManage
                  />
                ) : null,
            },
          ]}
        />
      </Card>
    </div>
  );
}
