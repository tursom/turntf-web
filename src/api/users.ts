import {
  hashedPassword,
  parseJson,
  SystemUserMetadataKey,
  type Attachment,
  type AttachmentType,
  type BlacklistEntry,
  type HTTPUpsertUserMetadataRequest,
  type HTTPUserMetadata,
  type HTTPUserMetadataScanResult,
  type ListUsersRequest,
  type ScanUserMetadataRequest,
  type User,
  type UserRef,
} from "@tursom/turntf-web-sdk";
import { jsonToBytes } from "@/utils/text";
import { getApiUrl, getHTTPClient } from "./client";
import { wrappedFetch } from "./fetchWrapper";

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

export async function listUsers(token: string, filter?: ListUsersRequest): Promise<User[]> {
  const params = new URLSearchParams();
  const name = filter?.name?.trim();
  if (name) {
    params.set("name", name);
  }
  if (filter?.uid && (filter.uid.nodeId !== "0" || filter.uid.userId !== "0")) {
    params.set("uid", `${filter.uid.nodeId}:${filter.uid.userId}`);
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  const resp = await wrappedFetch(`${getApiUrl()}/users${suffix}`, { headers: authHeaders(token) });
  if (!resp.ok) throw new Error(await resp.text());
  const data = parseJson(await resp.text()) as Record<string, unknown>[] | { items?: Record<string, unknown>[] };
  const items = Array.isArray(data) ? data : (data.items ?? []);
  return items.map(mapUserFromHttp);
}

export async function getUser(token: string, nodeId: string, userId: string): Promise<User> {
  return getHTTPClient().getUser(token, { nodeId, userId });
}

export interface CreateUserInput {
  username: string;
  password?: string;
  role: string;
  loginName?: string;
  profileJson?: Uint8Array;
}

export async function createUser(token: string, req: CreateUserInput): Promise<User> {
  return getHTTPClient().createUser(token, {
    username: req.username,
    password: req.password ? hashedPassword(req.password) : undefined,
    role: req.role,
    loginName: req.loginName,
    profileJson: req.profileJson,
  });
}

export interface UpdateUserInput {
  username?: string;
  password?: string;
  role?: string;
  loginName?: string;
  profileJson?: Uint8Array;
}

export async function updateUser(
  token: string,
  nodeId: string,
  userId: string,
  req: UpdateUserInput
): Promise<User> {
  return getHTTPClient().updateUser(token, { nodeId, userId }, {
    username: req.username,
    password: req.password == null ? undefined : hashedPassword(req.password),
    role: req.role,
    loginName: req.loginName,
    profileJson: req.profileJson,
  });
}

export async function deleteUser(
  token: string,
  nodeId: string,
  userId: string
): Promise<void> {
  await getHTTPClient().deleteUser(token, { nodeId, userId });
}

export async function listUserAttachments(
  token: string,
  owner: UserRef,
  attachmentType?: AttachmentType
): Promise<Attachment[]> {
  return getHTTPClient().listAttachments(token, owner, attachmentType);
}

export async function upsertUserAttachment(
  token: string,
  owner: UserRef,
  subject: UserRef,
  attachmentType: AttachmentType,
  configJson?: Uint8Array
): Promise<Attachment> {
  return getHTTPClient().upsertAttachment(token, owner, subject, attachmentType, configJson);
}

export async function deleteUserAttachment(
  token: string,
  owner: UserRef,
  subject: UserRef,
  attachmentType: AttachmentType
): Promise<Attachment> {
  return getHTTPClient().deleteAttachment(token, owner, subject, attachmentType);
}

export async function listBlockedUsers(token: string, owner: UserRef): Promise<BlacklistEntry[]> {
  return getHTTPClient().listBlockedUsers(token, owner);
}

export async function blockUser(token: string, owner: UserRef, blocked: UserRef): Promise<BlacklistEntry> {
  return getHTTPClient().blockUser(token, owner, blocked);
}

export async function unblockUser(token: string, owner: UserRef, blocked: UserRef): Promise<BlacklistEntry> {
  return getHTTPClient().unblockUser(token, owner, blocked);
}

export async function scanUserMetadata(
  token: string,
  owner: UserRef,
  request: ScanUserMetadataRequest = {}
): Promise<HTTPUserMetadataScanResult> {
  return getHTTPClient().scanUserMetadata(token, owner, request);
}

export async function getUserMetadata(
  token: string,
  owner: UserRef,
  key: string
): Promise<HTTPUserMetadata> {
  return getHTTPClient().getUserMetadata(token, owner, key);
}

export async function upsertUserMetadata(
  token: string,
  owner: UserRef,
  key: string,
  request: HTTPUpsertUserMetadataRequest
): Promise<HTTPUserMetadata> {
  return getHTTPClient().upsertUserMetadata(token, owner, key, request);
}

export async function deleteUserMetadata(
  token: string,
  owner: UserRef,
  key: string
): Promise<HTTPUserMetadata> {
  return getHTTPClient().deleteUserMetadata(token, owner, key);
}

export async function setVisibleToOthers(
  token: string,
  owner: UserRef,
  visible: boolean
): Promise<HTTPUserMetadata> {
  return upsertUserMetadata(token, owner, SystemUserMetadataKey.VisibleToOthers, {
    typedValue: { kind: "bool", boolValue: visible },
  });
}

function mapUserFromHttp(value: Record<string, unknown>): User {
  const profile = value.profile ?? value.profile_json ?? {};
  return {
    nodeId: String(value.node_id ?? ""),
    userId: String(value.user_id ?? ""),
    username: String(value.username ?? ""),
    loginName: String(value.login_name ?? ""),
    role: String(value.role ?? ""),
    profileJson: jsonToBytes(profile),
    systemReserved: Boolean(value.system_reserved),
    createdAt: String(value.created_at ?? ""),
    updatedAt: String(value.updated_at ?? ""),
    originNodeId: String(value.origin_node_id ?? ""),
  };
}
