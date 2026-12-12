import type { AuthUser, User, UserRef } from "@/types";
import { ROLES, isAdminRole } from "@/utils/constants";
import { idToStr } from "@/utils/format";
import { decodeText, jsonToBytes } from "@/utils/text";

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "超级管理员",
  admin: "管理员",
  user: "用户",
  channel: "频道",
  broadcast: "系统广播",
  node: "节点入口",
};

export const ROLE_SHORT_LABELS: Record<string, string> = {
  super_admin: "超管",
  admin: "管理员",
  user: "用户",
  channel: "频道",
  broadcast: "广播",
  node: "节点",
};

export const ROLE_COLORS: Record<string, string> = {
  super_admin: "purple",
  admin: "red",
  user: "blue",
  channel: "green",
  broadcast: "gold",
  node: "default",
};

export function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? (role ? `未知角色（${role}）` : "未知角色");
}

export function getRoleColor(role: string): string {
  return ROLE_COLORS[role] ?? "default";
}

export function isSuperAdminRole(role: string): boolean {
  return role === ROLES.SuperAdmin;
}

export function isPrivilegedRole(role: string): boolean {
  return role === ROLES.Admin || role === ROLES.SuperAdmin;
}

export function isLoginRole(role: string): boolean {
  return role !== ROLES.Channel && role !== ROLES.Broadcast && role !== ROLES.Node;
}

export function isSameUserRef(
  a: Pick<UserRef, "nodeId" | "userId"> | null | undefined,
  b: Pick<UserRef, "nodeId" | "userId"> | null | undefined
): boolean {
  if (!a || !b) return false;
  return idToStr(a.nodeId) === idToStr(b.nodeId) && idToStr(a.userId) === idToStr(b.userId);
}

export function formatUserKey(ref: Pick<UserRef, "nodeId" | "userId">): string {
  return `${idToStr(ref.nodeId)}:${idToStr(ref.userId)}`;
}

export function parseUserKeyInput(raw: string): UserRef | null {
  const trimmed = raw.trim();
  const match = /^([1-9]\d*):([1-9]\d*)$/.exec(trimmed);
  if (!match) return null;
  return { nodeId: match[1], userId: match[2] };
}

export function getCreatableRoles(actorRole: string | undefined): string[] {
  if (!actorRole) return [];
  if (isSuperAdminRole(actorRole)) {
    return [ROLES.User, ROLES.Channel, ROLES.Admin];
  }
  if (isAdminRole(actorRole)) {
    return [ROLES.User, ROLES.Channel];
  }
  return [];
}

export interface EditUserPermission {
  allowed: boolean;
  reason?: string;
  canEditUsername: boolean;
  canEditPassword: boolean;
  canEditRole: boolean;
  canEditLoginName: boolean;
  canEditProfile: boolean;
  allowedRoles: string[];
}

export function getEditUserPermission(
  actor: Pick<AuthUser, "nodeId" | "userId" | "role"> | null | undefined,
  target: Pick<User, "nodeId" | "userId" | "role" | "systemReserved"> | null | undefined,
  options?: { isChannelManager?: boolean }
): EditUserPermission {
  const denied = (reason: string): EditUserPermission => ({
    allowed: false,
    reason,
    canEditUsername: false,
    canEditPassword: false,
    canEditRole: false,
    canEditLoginName: false,
    canEditProfile: false,
    allowedRoles: [],
  });

  if (!actor || !target) {
    return denied("用户信息尚未就绪");
  }
  if (target.systemReserved) {
    return denied("系统保留账号受系统保护，不可编辑");
  }
  if (isSuperAdminRole(actor.role)) {
    const canLogin = isLoginRole(target.role);
    return {
      allowed: true,
      canEditUsername: true,
      canEditPassword: canLogin,
      canEditRole: true,
      canEditLoginName: canLogin,
      canEditProfile: true,
      allowedRoles: [ROLES.User, ROLES.Channel, ROLES.Admin],
    };
  }
  if (isAdminRole(actor.role)) {
    if (isPrivilegedRole(target.role)) {
      return denied("普通管理员无权修改管理员或超级管理员账号");
    }
    const canLogin = isLoginRole(target.role);
    return {
      allowed: true,
      canEditUsername: true,
      canEditPassword: canLogin,
      canEditRole: true,
      canEditLoginName: canLogin,
      canEditProfile: true,
      allowedRoles: [ROLES.User, ROLES.Channel],
    };
  }
  if (target.role === ROLES.Channel && options?.isChannelManager) {
    return {
      allowed: true,
      canEditUsername: true,
      canEditPassword: false,
      canEditRole: false,
      canEditLoginName: false,
      canEditProfile: true,
      allowedRoles: [],
    };
  }
  return denied("当前账号无权编辑此用户");
}

export interface ActionPermission {
  allowed: boolean;
  reason?: string;
}

export function getDeleteUserPermission(
  actor: Pick<AuthUser, "nodeId" | "userId" | "role"> | null | undefined,
  target: Pick<User, "nodeId" | "userId" | "role" | "systemReserved"> | null | undefined,
  options?: { isChannelManager?: boolean }
): ActionPermission {
  if (!actor || !target) {
    return { allowed: false, reason: "用户信息尚未就绪" };
  }
  if (target.systemReserved) {
    return { allowed: false, reason: "系统保留账号受保护，不可删除" };
  }
  if (isSameUserRef(actor, target)) {
    return { allowed: false, reason: "不能删除当前正在登录的账号" };
  }
  if (isSuperAdminRole(actor.role)) {
    return { allowed: true };
  }
  if (isAdminRole(actor.role)) {
    if (isPrivilegedRole(target.role)) {
      return { allowed: false, reason: "普通管理员无权删除管理员或超级管理员" };
    }
    return { allowed: true };
  }
  if (target.role === ROLES.Channel && options?.isChannelManager) {
    return { allowed: true };
  }
  return { allowed: false, reason: "当前账号无权删除此用户" };
}

export function canManageUserMetadata(
  actor: Pick<AuthUser, "nodeId" | "userId" | "role"> | null | undefined,
  owner: Pick<User, "nodeId" | "userId" | "role" | "systemReserved"> | null | undefined,
  options?: { isChannelManager?: boolean }
): ActionPermission {
  if (!actor || !owner) {
    return { allowed: false, reason: "用户信息尚未就绪" };
  }
  if (isSameUserRef(actor, owner)) {
    return { allowed: true };
  }
  if (owner.systemReserved) {
    return { allowed: false, reason: "系统保留账号的元数据仅限该账号自身管理" };
  }
  if (isAdminRole(actor.role)) {
    return { allowed: true };
  }
  if (owner.role === ROLES.Channel && options?.isChannelManager) {
    return { allowed: true };
  }
  return { allowed: false, reason: "无权管理该用户的元数据" };
}

export function canManageUserRelations(
  actor: Pick<AuthUser, "nodeId" | "userId" | "role"> | null | undefined,
  owner: Pick<User, "nodeId" | "userId" | "role"> | null | undefined
): ActionPermission {
  if (!actor || !owner) {
    return { allowed: false, reason: "用户信息尚未就绪" };
  }
  if (!isLoginRole(owner.role)) {
    return { allowed: false, reason: "非登录账号不支持订阅或黑名单关系" };
  }
  if (isSameUserRef(actor, owner) || isAdminRole(actor.role)) {
    return { allowed: true };
  }
  return { allowed: false, reason: "仅本人或管理员可管理订阅与黑名单" };
}

export function canManageChannelMembers(
  actor: Pick<AuthUser, "nodeId" | "userId" | "role"> | null | undefined,
  channel: Pick<User, "role"> | null | undefined,
  options?: { isChannelManager?: boolean }
): ActionPermission {
  if (!actor || !channel) {
    return { allowed: false, reason: "频道信息尚未就绪" };
  }
  if (channel.role !== ROLES.Channel) {
    return { allowed: false, reason: "仅频道账号支持管理者与写入者配置" };
  }
  if (isAdminRole(actor.role) || options?.isChannelManager) {
    return { allowed: true };
  }
  return { allowed: false, reason: "仅系统管理员或频道管理者可配置频道成员" };
}

export interface ParsedUserProfile {
  data: Record<string, unknown>;
  displayName: string;
  rawJson: string;
  valid: boolean;
}

export function parseUserProfile(profileJson: Uint8Array | undefined): ParsedUserProfile {
  if (!profileJson || profileJson.length === 0) {
    return { data: {}, displayName: "", rawJson: "{}", valid: true };
  }
  const text = decodeText(profileJson).trim();
  if (!text) {
    return { data: {}, displayName: "", rawJson: "{}", valid: true };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { data: {}, displayName: "", rawJson: text, valid: false };
    }
    const record = parsed as Record<string, unknown>;
    const rawDisplay = record.display_name ?? record.displayName;
    const displayName = typeof rawDisplay === "string" ? rawDisplay.trim() : "";
    return {
      data: record,
      displayName,
      rawJson: JSON.stringify(record, null, 2),
      valid: true,
    };
  } catch {
    return { data: {}, displayName: "", rawJson: text, valid: false };
  }
}

export function buildProfileBytes(
  displayName: string | undefined,
  extraProfileJsonText?: string
): Uint8Array {
  let base: Record<string, unknown> = {};
  const raw = extraProfileJsonText?.trim() ?? "";
  if (raw !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("扩展资料必须是合法的 JSON 对象");
    }
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("扩展资料必须是 JSON 对象（例如 {\"bio\": \"...\"}）");
    }
    base = { ...(parsed as Record<string, unknown>) };
  }

  const trimmedDisplay = displayName?.trim() ?? "";
  if (trimmedDisplay !== "") {
    base.display_name = trimmedDisplay;
    if ("displayName" in base) {
      delete base.displayName;
    }
  } else {
    delete base.display_name;
    delete base.displayName;
  }
  return jsonToBytes(base);
}

export function buildExtraProfileJsonText(profileJson: Uint8Array | undefined): string {
  const parsed = parseUserProfile(profileJson);
  if (!parsed.valid) {
    return parsed.rawJson;
  }
  const rest = { ...parsed.data };
  delete rest.display_name;
  delete rest.displayName;
  return Object.keys(rest).length === 0 ? "{}" : JSON.stringify(rest, null, 2);
}
