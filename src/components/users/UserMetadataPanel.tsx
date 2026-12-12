import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  Form,
  Input,
  Modal,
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
import {
  DeleteOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SystemUserMetadataKey,
  type HTTPUpsertUserMetadataRequest,
  type HTTPUserMetadata,
  type HTTPUserMetadataTypedValue,
  type UserRef,
} from "@/types";
import {
  deleteUserMetadata,
  getUserMetadata,
  scanUserMetadata,
  setVisibleToOthers,
  upsertUserMetadata,
} from "@/api/users";
import { formatTime, idToStr } from "@/utils/format";
import { base64ToBytes, bytesToBase64, decodeText, encodeText } from "@/utils/text";

export interface UserMetadataPanelProps {
  token: string;
  owner: UserRef;
  canWrite: boolean;
  readOnlyReason?: string;
  title?: string;
}

type ValueKind = "string" | "number" | "bool" | "json" | "bytes";

interface MetadataFormValues {
  key: string;
  kind: ValueKind;
  stringValue?: string;
  numberValue?: string;
  boolValue?: boolean;
  jsonValue?: string;
  bytesBase64?: string;
  expiresAt?: Dayjs | null;
}

const KEY_PATTERN = /^[a-zA-Z0-9._:-]{1,128}$/;

function formatMetadataDisplay(item: HTTPUserMetadata): { kindLabel: string; preview: string } {
  const tv = item.typedValue;
  if (tv) {
    switch (tv.kind) {
      case "bool":
        return { kindLabel: "bool", preview: tv.boolValue ? "true" : "false" };
      case "number":
        return { kindLabel: "number", preview: String(tv.numberValue) };
      case "string":
        return { kindLabel: "string", preview: tv.stringValue };
      case "json":
        return { kindLabel: "json", preview: JSON.stringify(tv.jsonValue) };
      case "bytes":
        return { kindLabel: "bytes", preview: `[base64: ${bytesToBase64(tv.bytesValue)}]` };
    }
  }
  if (!item.value || item.value.length === 0) {
    return { kindLabel: "raw", preview: "(空)" };
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(item.value);
    return { kindLabel: "raw", preview: text };
  } catch {
    return { kindLabel: "bytes", preview: `[二进制 ${item.value.length} bytes]` };
  }
}

function isNotFoundError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.message.includes("404") || err.message.toLowerCase().includes("not found");
}

function defaultFormForMetadata(item?: HTTPUserMetadata | null): MetadataFormValues {
  if (!item) {
    return {
      key: "",
      kind: "string",
      stringValue: "",
      numberValue: "0",
      boolValue: true,
      jsonValue: "{}",
      bytesBase64: "",
      expiresAt: null,
    };
  }
  const expiresAt = item.expiresAt ? dayjs(item.expiresAt) : null;
  const tv = item.typedValue;
  if (tv) {
    switch (tv.kind) {
      case "bool":
        return { key: item.key, kind: "bool", boolValue: tv.boolValue, expiresAt };
      case "number":
        return { key: item.key, kind: "number", numberValue: String(tv.numberValue), expiresAt };
      case "string":
        return { key: item.key, kind: "string", stringValue: tv.stringValue, expiresAt };
      case "json":
        return { key: item.key, kind: "json", jsonValue: JSON.stringify(tv.jsonValue, null, 2), expiresAt };
      case "bytes":
        return { key: item.key, kind: "bytes", bytesBase64: bytesToBase64(tv.bytesValue), expiresAt };
    }
  }
  return {
    key: item.key,
    kind: "string",
    stringValue: decodeText(item.value),
    expiresAt,
  };
}

export function UserMetadataPanel({
  token,
  owner,
  canWrite,
  readOnlyReason,
  title = "用户元数据与可见性",
}: UserMetadataPanelProps) {
  const queryClient = useQueryClient();
  const [prefixInput, setPrefixInput] = useState("");
  const [activePrefix, setActivePrefix] = useState("");
  const [afterCursor, setAfterCursor] = useState("");
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<HTTPUserMetadata | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const pendingRef = useRef(false);
  const [form] = Form.useForm<MetadataFormValues>();
  const selectedKind = Form.useWatch("kind", form) ?? "string";
  const watchedKey = Form.useWatch("key", form) ?? "";
  const isSystemVisibleKey = (editingItem?.key ?? watchedKey.trim()) === SystemUserMetadataKey.VisibleToOthers;

  const ownerKey = `${idToStr(owner.nodeId)}:${idToStr(owner.userId)}`;

  const visibleQuery = useQuery({
    queryKey: ["userVisibility", ownerKey],
    queryFn: async () => {
      try {
        const meta = await getUserMetadata(token, owner, SystemUserMetadataKey.VisibleToOthers);
        if (meta.typedValue?.kind === "bool") {
          return { explicit: true, visible: meta.typedValue.boolValue };
        }
        const raw = decodeText(meta.value).trim();
        if (raw === "false") return { explicit: true, visible: false };
        if (raw === "true") return { explicit: true, visible: true };
        return { explicit: true, visible: true };
      } catch (e) {
        if (isNotFoundError(e)) {
          return { explicit: false, visible: true };
        }
        throw e;
      }
    },
    enabled: !!token && !!owner.nodeId && !!owner.userId,
    retry: false,
  });

  const scanQuery = useQuery({
    queryKey: ["userMetadata", ownerKey, activePrefix, afterCursor],
    queryFn: () =>
      scanUserMetadata(token, owner, {
        prefix: activePrefix || undefined,
        after: afterCursor || undefined,
        limit: 50,
      }),
    enabled: !!token && !!owner.nodeId && !!owner.userId,
  });

  const invalidateMetadata = () => {
    void queryClient.invalidateQueries({ queryKey: ["userMetadata", ownerKey] });
    void queryClient.invalidateQueries({ queryKey: ["userVisibility", ownerKey] });
  };

  const handleToggleVisible = async (nextVisible: boolean) => {
    if (!canWrite || togglingVisibility) return;
    setTogglingVisibility(true);
    try {
      await setVisibleToOthers(token, owner, nextVisible);
      message.success(nextVisible ? "已设为对其他普通用户可见" : "已设为对其他普通用户隐藏");
      invalidateMetadata();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "更新可见性失败");
    } finally {
      setTogglingVisibility(false);
    }
  };

  const openCreateModal = () => {
    setEditingItem(null);
    form.setFieldsValue(defaultFormForMetadata(null));
    setModalOpen(true);
  };

  const openEditModal = (item: HTTPUserMetadata) => {
    setEditingItem(item);
    form.setFieldsValue(defaultFormForMetadata(item));
    setModalOpen(true);
  };

  const handleSave = async (values: MetadataFormValues) => {
    if (!canWrite || pendingRef.current) return;
    const key = editingItem ? editingItem.key : values.key.trim();
    if (!KEY_PATTERN.test(key)) {
      message.error("键名仅支持字母、数字及 . _ : - ，长度 1-128");
      return;
    }

    let request: HTTPUpsertUserMetadataRequest;
    const expiresAt =
      key === SystemUserMetadataKey.VisibleToOthers || !values.expiresAt
        ? undefined
        : values.expiresAt.toISOString();

    try {
      if (key === SystemUserMetadataKey.VisibleToOthers) {
        request = {
          typedValue: { kind: "bool", boolValue: Boolean(values.boolValue) },
        };
      } else {
        let typedValue: HTTPUserMetadataTypedValue;
        switch (values.kind) {
          case "bool":
            typedValue = { kind: "bool", boolValue: Boolean(values.boolValue) };
            break;
          case "number": {
            const numText = (values.numberValue ?? "").trim();
            if (!/^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/.test(numText)) {
              throw new Error("请输入合法的 JSON 数字");
            }
            typedValue = { kind: "number", numberValue: numText };
            break;
          }
          case "json": {
            const parsed: unknown = JSON.parse(values.jsonValue ?? "null");
            typedValue = { kind: "json", jsonValue: parsed };
            break;
          }
          case "bytes": {
            const rawB64 = (values.bytesBase64 ?? "").trim();
            const bytesValue = rawB64 ? base64ToBytes(rawB64) : encodeText("");
            typedValue = { kind: "bytes", bytesValue };
            break;
          }
          case "string":
          default:
            typedValue = { kind: "string", stringValue: values.stringValue ?? "" };
            break;
        }
        request = { typedValue, ...(expiresAt ? { expiresAt } : {}) };
      }
    } catch (e) {
      message.error(e instanceof Error ? e.message : "元数据值格式无效");
      return;
    }

    pendingRef.current = true;
    setSaving(true);
    try {
      await upsertUserMetadata(token, owner, key, request);
      message.success(editingItem ? "元数据已更新" : "元数据已保存");
      setModalOpen(false);
      invalidateMetadata();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "保存元数据失败");
    } finally {
      pendingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (key: string) => {
    if (!canWrite) return;
    try {
      await deleteUserMetadata(token, owner, key);
      message.success(`已删除元数据 ${key}`);
      invalidateMetadata();
    } catch (e) {
      message.error(e instanceof Error ? e.message : "删除元数据失败");
    }
  };

  const items = useMemo(() => scanQuery.data?.items ?? [], [scanQuery.data]);
  const nextAfter = scanQuery.data?.nextAfter ?? "";

  const applyPrefixSearch = () => {
    const trimmed = prefixInput.trim();
    if (trimmed !== "" && !KEY_PATTERN.test(trimmed)) {
      message.error("前缀仅支持字母、数字及 . _ : -");
      return;
    }
    setAfterCursor("");
    setCursorHistory([]);
    setActivePrefix(trimmed);
  };

  return (
    <Card
      className="surface-card"
      title={title}
      extra={
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            loading={scanQuery.isFetching || visibleQuery.isFetching}
            onClick={() => {
              void scanQuery.refetch();
              void visibleQuery.refetch();
            }}
          >
            刷新
          </Button>
          {canWrite && (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>
              新增元数据
            </Button>
          )}
        </Space>
      }
    >
      {!canWrite && readOnlyReason && (
        <Alert type="info" showIcon message={readOnlyReason} style={{ marginBottom: 16 }} />
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          padding: "12px 14px",
          borderRadius: 10,
          border: "1px solid var(--border-color)",
          background: "var(--bg-subtle)",
          marginBottom: 16,
        }}
      >
        <div style={{ minWidth: 220 }}>
          <Space size={8} align="center" wrap>
            {visibleQuery.data?.visible !== false ? <EyeOutlined /> : <EyeInvisibleOutlined />}
            <Typography.Text strong>通讯录可见性 (system.visible_to_others)</Typography.Text>
            {visibleQuery.isSuccess && (
              <Tag color={visibleQuery.data.visible ? "success" : "warning"}>
                {visibleQuery.data.explicit
                  ? visibleQuery.data.visible
                    ? "显式公开"
                    : "已对普通用户隐藏"
                  : "默认可见"}
              </Tag>
            )}
          </Space>
          <Typography.Text type="secondary" style={{ display: "block", fontSize: 12, marginTop: 4 }}>
            关闭后普通用户在联系人/用户列表中看不到该账号，但已知 ID 仍可直接发送消息；管理员不受此限制。
          </Typography.Text>
        </div>
        <Switch
          checked={visibleQuery.data?.visible ?? true}
          loading={togglingVisibility || visibleQuery.isLoading}
          disabled={!canWrite || visibleQuery.isError}
          checkedChildren="可见"
          unCheckedChildren="隐藏"
          onChange={(checked) => void handleToggleVisible(checked)}
        />
      </div>

      {scanQuery.isError && (
        <Alert
          type="error"
          showIcon
          message="元数据列表加载失败"
          description={scanQuery.error instanceof Error ? scanQuery.error.message : "请稍后重试"}
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="toolbar-row">
        <div className="toolbar-filters">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="按 key 前缀筛选（如 system.）"
            value={prefixInput}
            onChange={(e) => {
              setPrefixInput(e.target.value);
              if (e.target.value === "") {
                setAfterCursor("");
                setCursorHistory([]);
                setActivePrefix("");
              }
            }}
            onPressEnter={applyPrefixSearch}
            style={{ width: 260, maxWidth: "100%" }}
          />
          <Button onClick={applyPrefixSearch}>筛选</Button>
        </div>
        <Space size={8}>
          {cursorHistory.length > 0 && (
            <Button
              size="small"
              onClick={() => {
                const prev = cursorHistory[cursorHistory.length - 1] ?? "";
                setCursorHistory((h) => h.slice(0, -1));
                setAfterCursor(prev);
              }}
            >
              上一页
            </Button>
          )}
          {nextAfter && (
            <Button
              size="small"
              onClick={() => {
                setCursorHistory((h) => [...h, afterCursor]);
                setAfterCursor(nextAfter);
              }}
            >
              下一页
            </Button>
          )}
        </Space>
      </div>

      <Table<HTTPUserMetadata>
        dataSource={items}
        rowKey="key"
        loading={scanQuery.isLoading}
        pagination={false}
        scroll={{ x: 760 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无元数据条目" /> }}
        columns={[
          {
            title: "键 (Key)",
            dataIndex: "key",
            width: 240,
            render: (key: string) => (
              <Space size={6} wrap>
                <Typography.Text className="mono" strong>
                  {key}
                </Typography.Text>
                {key === SystemUserMetadataKey.VisibleToOthers && <Tag color="purple">系统键</Tag>}
                {key === "conversations" && <Tag color="geekblue">会话列表</Tag>}
              </Space>
            ),
          },
          {
            title: "类型",
            key: "kind",
            width: 90,
            render: (_: unknown, record) => {
              const { kindLabel } = formatMetadataDisplay(record);
              return <Tag>{kindLabel}</Tag>;
            },
          },
          {
            title: "值",
            key: "value",
            render: (_: unknown, record) => {
              const { preview } = formatMetadataDisplay(record);
              return (
                <Typography.Paragraph
                  className="mono"
                  ellipsis={{ rows: 2, expandable: true, symbol: "展开" }}
                  style={{ margin: 0, overflowWrap: "anywhere" }}
                >
                  {preview}
                </Typography.Paragraph>
              );
            },
          },
          {
            title: "过期时间",
            dataIndex: "expiresAt",
            width: 170,
            render: (expiresAt: string) =>
              expiresAt ? (
                <Typography.Text className="mono">{expiresAt}</Typography.Text>
              ) : (
                <Typography.Text type="secondary">永不过期</Typography.Text>
              ),
          },
          {
            title: "更新时间",
            dataIndex: "updatedAt",
            width: 170,
            render: (updatedAt: string) => (
              <Typography.Text className="mono">{formatTime(updatedAt)}</Typography.Text>
            ),
          },
          ...(canWrite
            ? [
                {
                  title: "操作",
                  key: "actions",
                  width: 140,
                  render: (_: unknown, record: HTTPUserMetadata) => (
                    <Space size={6}>
                      <Button
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => openEditModal(record)}
                      >
                        编辑
                      </Button>
                      <Popconfirm
                        title={`确认删除元数据「${record.key}」？`}
                        description={
                          record.key === "conversations"
                            ? "该键用于保存网页端最近聊天会话列表，删除后将清空会话索引。"
                            : undefined
                        }
                        onConfirm={() => void handleDelete(record.key)}
                      >
                        <Tooltip title="删除">
                          <Button size="small" danger icon={<DeleteOutlined />} aria-label="删除元数据" />
                        </Tooltip>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Modal
        title={editingItem ? `编辑元数据：${editingItem.key}` : "新增元数据"}
        open={modalOpen}
        onCancel={() => {
          if (!saving) setModalOpen(false);
        }}
        onOk={() => form.submit()}
        confirmLoading={saving}
        closable={!saving}
        maskClosable={!saving}
        keyboard={!saving}
        cancelButtonProps={{ disabled: saving }}
        destroyOnClose
      >
        <Form<MetadataFormValues> form={form} layout="vertical" onFinish={handleSave} disabled={saving}>
          <Form.Item
            name="key"
            label="键名"
            rules={[
              { required: true, message: "请输入键名" },
              {
                pattern: KEY_PATTERN,
                message: "仅允许字母、数字及 . _ : - ，最多 128 个字符",
              },
            ]}
          >
            <Input
              disabled={saving || !!editingItem}
              className="mono"
              placeholder="例如：profile.title 或 system.visible_to_others"
              onChange={(e) => {
                if (e.target.value.trim() === SystemUserMetadataKey.VisibleToOthers) {
                  form.setFieldsValue({ kind: "bool", expiresAt: null });
                }
              }}
            />
          </Form.Item>

          <Form.Item name="kind" label="数据类型">
            <Select
              disabled={saving || isSystemVisibleKey}
              options={[
                { label: "字符串 (string)", value: "string" },
                { label: "数字 (number)", value: "number" },
                { label: "布尔值 (bool)", value: "bool" },
                { label: "JSON (json)", value: "json" },
                { label: "二进制 Base64 (bytes)", value: "bytes" },
              ]}
            />
          </Form.Item>

          {(selectedKind === "bool" || isSystemVisibleKey) && (
            <Form.Item name="boolValue" label="布尔值" valuePropName="checked">
              <Switch checkedChildren="true" unCheckedChildren="false" />
            </Form.Item>
          )}

          {!isSystemVisibleKey && selectedKind === "string" && (
            <Form.Item name="stringValue" label="字符串值">
              <Input.TextArea rows={3} placeholder="任意 UTF-8 文本" />
            </Form.Item>
          )}

          {!isSystemVisibleKey && selectedKind === "number" && (
            <Form.Item
              name="numberValue"
              label="数值"
              rules={[{ required: true, message: "请输入数值" }]}
            >
              <Input className="mono" placeholder="例如：42 或 3.14" />
            </Form.Item>
          )}

          {!isSystemVisibleKey && selectedKind === "json" && (
            <Form.Item
              name="jsonValue"
              label="JSON 值"
              rules={[
                {
                  validator: (_, val?: string) => {
                    try {
                      JSON.parse(val ?? "null");
                      return Promise.resolve();
                    } catch {
                      return Promise.reject(new Error("请输入合法的 JSON 值"));
                    }
                  },
                },
              ]}
            >
              <Input.TextArea rows={4} className="mono" placeholder='{"enabled": true}' />
            </Form.Item>
          )}

          {!isSystemVisibleKey && selectedKind === "bytes" && (
            <Form.Item
              name="bytesBase64"
              label="Base64 字节数据"
              rules={[
                {
                  validator: (_, val?: string) => {
                    const trimmed = (val ?? "").trim();
                    if (!trimmed) return Promise.resolve();
                    try {
                      base64ToBytes(trimmed);
                      return Promise.resolve();
                    } catch {
                      return Promise.reject(new Error("Base64 编码无效"));
                    }
                  },
                },
              ]}
            >
              <Input.TextArea rows={3} className="mono" placeholder="留空表示空字节数组" />
            </Form.Item>
          )}

          {!isSystemVisibleKey && (
            <Form.Item
              name="expiresAt"
              label="过期时间（可选）"
              extra="留空表示永不过期；系统保留键不支持设置 TTL"
            >
              <DatePicker showTime style={{ width: "100%" }} placeholder="选择过期时间" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </Card>
  );
}
