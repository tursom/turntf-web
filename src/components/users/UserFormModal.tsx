import { useEffect, useRef, useState } from "react";
import { Alert, Form, Input, Modal, Select, Typography, message } from "antd";
import type { AuthUser, User } from "@/types";
import { createUser, updateUser, type UpdateUserInput } from "@/api/users";
import { ROLES } from "@/utils/constants";
import {
  ROLE_LABELS,
  buildExtraProfileJsonText,
  buildProfileBytes,
  getCreatableRoles,
  getEditUserPermission,
  isLoginRole,
  isSameUserRef,
  parseUserProfile,
} from "@/utils/users";
import { decodeText } from "@/utils/text";

export interface UserFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  token: string;
  actor: AuthUser | null;
  targetUser?: User | null;
  isChannelManager?: boolean;
  onCancel: () => void;
  onSuccess: (user: User, context: { passwordChanged?: string }) => void;
}

interface FormValues {
  username: string;
  displayName?: string;
  loginName?: string;
  password?: string;
  role: string;
  extraProfile?: string;
}

export function UserFormModal({
  open,
  mode,
  token,
  actor,
  targetUser,
  isChannelManager = false,
  onCancel,
  onSuccess,
}: UserFormModalProps) {
  const [form] = Form.useForm<FormValues>();
  const [submitting, setSubmitting] = useState(false);
  const pendingRef = useRef(false);
  const selectedRole = Form.useWatch("role", form) ?? targetUser?.role ?? ROLES.User;

  const isEdit = mode === "edit";
  const editPerm = isEdit ? getEditUserPermission(actor, targetUser, { isChannelManager }) : null;
  const creatableRoles = getCreatableRoles(actor?.role);
  const roleOptions = (isEdit ? editPerm?.allowedRoles ?? [] : creatableRoles).map((value) => ({
    value,
    label: `${ROLE_LABELS[value] ?? value} (${value})`,
  }));

  const targetIsChannel = selectedRole === ROLES.Channel;
  const switchingChannelToLogin =
    isEdit && targetUser?.role === ROLES.Channel && isLoginRole(selectedRole);
  const passwordEnabled = isEdit
    ? Boolean(editPerm?.canEditPassword || switchingChannelToLogin) && !targetIsChannel
    : !targetIsChannel;
  const loginNameEnabled = isEdit
    ? Boolean(editPerm?.canEditLoginName || switchingChannelToLogin) && !targetIsChannel
    : !targetIsChannel;

  useEffect(() => {
    if (!open) return;
    if (isEdit && targetUser) {
      const parsed = parseUserProfile(targetUser.profileJson);
      form.setFieldsValue({
        username: targetUser.username,
        displayName: parsed.displayName,
        loginName: targetUser.loginName,
        password: "",
        role: targetUser.role,
        extraProfile: buildExtraProfileJsonText(targetUser.profileJson),
      });
    } else {
      const defaultRole = creatableRoles.includes(ROLES.User) ? ROLES.User : (creatableRoles[0] ?? ROLES.User);
      form.setFieldsValue({
        username: "",
        displayName: "",
        loginName: "",
        password: "",
        role: defaultRole,
        extraProfile: "{}",
      });
    }
  }, [open, isEdit, targetUser, form]);

  const handleFinish = async (values: FormValues) => {
    if (!token || pendingRef.current) return;

    let profileBytes: Uint8Array;
    try {
      profileBytes = buildProfileBytes(values.displayName, values.extraProfile);
    } catch (e) {
      message.error(e instanceof Error ? e.message : "扩展资料 JSON 格式无效");
      return;
    }

    pendingRef.current = true;
    setSubmitting(true);
    try {
      if (!isEdit) {
        const trimmedLoginName = values.loginName?.trim();
        const created = await createUser(token, {
          username: values.username.trim(),
          role: values.role,
          password: targetIsChannel ? undefined : values.password,
          loginName: !targetIsChannel && trimmedLoginName ? trimmedLoginName : undefined,
          profileJson: profileBytes,
        });
        message.success(values.role === ROLES.Channel ? "频道创建成功" : "用户创建成功");
        onSuccess(created, {});
        return;
      }

      if (!targetUser || !editPerm?.allowed) {
        message.error(editPerm?.reason ?? "当前无权编辑此用户");
        return;
      }

      const patch: UpdateUserInput = {};
      const nextUsername = values.username.trim();
      if (editPerm.canEditUsername && nextUsername !== targetUser.username) {
        patch.username = nextUsername;
      }

      if (editPerm.canEditRole && values.role && values.role !== targetUser.role) {
        patch.role = values.role;
      }

      const nextPassword = values.password ?? "";
      if (passwordEnabled && nextPassword !== "") {
        patch.password = nextPassword;
      }

      if (loginNameEnabled) {
        const nextLoginName = values.loginName?.trim() ?? "";
        if (nextLoginName !== (targetUser.loginName ?? "")) {
          patch.loginName = nextLoginName;
        }
      }

      const currentProfileText = decodeText(targetUser.profileJson ?? new Uint8Array());
      const nextProfileText = decodeText(profileBytes);
      let normalizedCurrent = "{}";
      try {
        normalizedCurrent = JSON.stringify(currentProfileText.trim() ? JSON.parse(currentProfileText) : {});
      } catch {
        normalizedCurrent = currentProfileText;
      }
      if (editPerm.canEditProfile && nextProfileText !== normalizedCurrent) {
        patch.profileJson = profileBytes;
      }

      if (Object.keys(patch).length === 0) {
        message.info("未检测到字段变更");
        onCancel();
        return;
      }

      const updated = await updateUser(token, targetUser.nodeId, targetUser.userId, patch);
      message.success("用户信息已更新");
      onSuccess(updated, {
        passwordChanged:
          patch.password && isSameUserRef(actor, targetUser) ? patch.password : undefined,
      });
    } catch (e) {
      message.error(e instanceof Error ? e.message : isEdit ? "更新失败" : "创建失败");
    } finally {
      pendingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `编辑${targetUser?.role === ROLES.Channel ? "频道" : "用户"}` : "新建用户 / 频道"}
      open={open}
      onCancel={() => {
        if (!submitting) onCancel();
      }}
      onOk={() => form.submit()}
      confirmLoading={submitting}
      closable={!submitting}
      maskClosable={!submitting}
      keyboard={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      destroyOnClose
      width={540}
    >
      {isEdit && editPerm && !editPerm.allowed && (
        <Alert type="warning" showIcon message={editPerm.reason} style={{ marginBottom: 16 }} />
      )}
      {switchingChannelToLogin && (
        <Alert
          type="info"
          showIcon
          message="正在将频道切换为可登录角色，请为其设置初始密码"
          style={{ marginBottom: 16 }}
        />
      )}
      {isEdit && isChannelManager && targetUser?.role === ROLES.Channel && editPerm?.allowed && !editPerm.canEditRole && (
        <Alert
          type="info"
          showIcon
          message="作为频道管理者，你可以修改频道名称与资料；密码、角色与登录名仅系统管理员可配置"
          style={{ marginBottom: 16 }}
        />
      )}

      <Form<FormValues> form={form} layout="vertical" onFinish={handleFinish} disabled={submitting}>
        <Form.Item
          name="username"
          label={targetIsChannel ? "频道名称" : "用户名"}
          rules={[
            { required: true, message: targetIsChannel ? "请输入频道名称" : "请输入用户名" },
            { whitespace: true, message: "不能仅为空白字符" },
          ]}
        >
          <Input placeholder={targetIsChannel ? "例如：ops-alerts" : "例如：alice"} />
        </Form.Item>

        <Form.Item
          name="displayName"
          label="显示名称 (profile.display_name)"
          extra="用于聊天窗口、联系人列表与搜索展示，留空则显示用户名"
        >
          <Input placeholder="可选的展示昵称或频道标题" />
        </Form.Item>

        {(!isEdit || editPerm?.canEditRole) && (
          <Form.Item
            name="role"
            label="角色"
            rules={[{ required: true, message: "请选择角色" }]}
          >
            <Select
              options={roleOptions}
              onChange={(nextRole) => {
                if (nextRole === ROLES.Channel) {
                  form.setFieldsValue({ password: "", loginName: "" });
                }
              }}
            />
          </Form.Item>
        )}

        {(!isEdit || editPerm?.canEditLoginName || switchingChannelToLogin) && (
          <Form.Item
            name="loginName"
            label="登录名"
            extra={
              targetIsChannel
                ? "频道账号不可登录，已禁用登录名"
                : isEdit
                  ? "用于登录名登录，清空并保存可解绑当前登录名"
                  : "可选，留空则仅可通过节点 ID + 用户 ID 登录"
            }
          >
            <Input
              disabled={submitting || !loginNameEnabled}
              allowClear
              placeholder={targetIsChannel ? "频道无需登录名" : "例如：alice.ops"}
            />
          </Form.Item>
        )}

        {(!isEdit || editPerm?.canEditPassword || switchingChannelToLogin) && (
          <Form.Item
            name="password"
            label={isEdit && !switchingChannelToLogin ? "重置密码" : "密码"}
            rules={
              !passwordEnabled
                ? []
                : !isEdit || switchingChannelToLogin
                  ? [
                      { required: true, message: "请输入密码" },
                      { min: 4, message: "密码至少 4 位" },
                    ]
                  : [
                      {
                        validator: (_, value?: string) =>
                          !value || value.length >= 4
                            ? Promise.resolve()
                            : Promise.reject(new Error("密码至少 4 位")),
                      },
                    ]
            }
          >
            <Input.Password
              autoComplete="new-password"
              disabled={submitting || !passwordEnabled}
              placeholder={
                targetIsChannel
                  ? "频道无需密码"
                  : isEdit && !switchingChannelToLogin
                    ? "留空则保持原密码不变"
                    : "至少 4 位密码"
              }
            />
          </Form.Item>
        )}

        <Form.Item
          name="extraProfile"
          label={
            <span>
              扩展资料 JSON <Typography.Text type="secondary">（不含 display_name，自动合并）</Typography.Text>
            </span>
          }
          rules={[
            {
              validator: (_, value?: string) => {
                const raw = value?.trim() ?? "";
                if (!raw) return Promise.resolve();
                try {
                  const parsed: unknown = JSON.parse(raw);
                  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
                    return Promise.reject(new Error("必须是 JSON 对象，例如 {}"));
                  }
                  return Promise.resolve();
                } catch {
                  return Promise.reject(new Error("JSON 语法无效"));
                }
              },
            },
          ]}
        >
          <Input.TextArea
            rows={3}
            className="mono"
            placeholder='{"department": "ops"}'
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
