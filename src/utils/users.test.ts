import { describe, expect, it } from "vitest";
import { ROLES } from "./constants";
import { decodeText, encodeText } from "./text";
import {
  buildExtraProfileJsonText,
  buildProfileBytes,
  canManageChannelMembers,
  canManageUserMetadata,
  canManageUserRelations,
  getCreatableRoles,
  getDeleteUserPermission,
  getEditUserPermission,
  getRoleLabel,
  isLoginRole,
  parseUserKeyInput,
  parseUserProfile,
} from "./users";

const superAdmin = { nodeId: "1", userId: "1", username: "root", loginName: "root", role: ROLES.SuperAdmin };
const admin = { nodeId: "1", userId: "10", username: "ops", loginName: "ops", role: ROLES.Admin };
const regularUser = { nodeId: "1", userId: "20", username: "alice", loginName: "alice", role: ROLES.User };

describe("user role and permission rules", () => {
  it("resolves all backend roles", () => {
    expect(getRoleLabel(ROLES.SuperAdmin)).toBe("超级管理员");
    expect(getRoleLabel(ROLES.Admin)).toBe("管理员");
    expect(getRoleLabel(ROLES.User)).toBe("用户");
    expect(getRoleLabel(ROLES.Channel)).toBe("频道");
    expect(getRoleLabel(ROLES.Broadcast)).toBe("系统广播");
    expect(getRoleLabel(ROLES.Node)).toBe("节点入口");
    expect(isLoginRole(ROLES.User)).toBe(true);
    expect(isLoginRole(ROLES.Channel)).toBe(false);
    expect(isLoginRole(ROLES.Broadcast)).toBe(false);
    expect(isLoginRole(ROLES.Node)).toBe(false);
  });

  it("restricts creatable roles by actor role", () => {
    expect(getCreatableRoles(ROLES.SuperAdmin)).toEqual([ROLES.User, ROLES.Channel, ROLES.Admin]);
    expect(getCreatableRoles(ROLES.Admin)).toEqual([ROLES.User, ROLES.Channel]);
    expect(getCreatableRoles(ROLES.User)).toEqual([]);
  });

  it("enforces edit permissions matching backend permission.go", () => {
    const reservedTarget = { nodeId: "1", userId: "1", role: ROLES.SuperAdmin, systemReserved: true };
    const adminTarget = { nodeId: "1", userId: "11", role: ROLES.Admin, systemReserved: false };
    const userTarget = { nodeId: "1", userId: "21", role: ROLES.User, systemReserved: false };
    const channelTarget = { nodeId: "1", userId: "31", role: ROLES.Channel, systemReserved: false };

    expect(getEditUserPermission(superAdmin, reservedTarget).allowed).toBe(false);
    expect(getEditUserPermission(superAdmin, adminTarget)).toMatchObject({
      allowed: true,
      canEditPassword: true,
      canEditRole: true,
      canEditLoginName: true,
    });
    expect(getEditUserPermission(admin, adminTarget).allowed).toBe(false);
    expect(getEditUserPermission(admin, userTarget)).toMatchObject({
      allowed: true,
      allowedRoles: [ROLES.User, ROLES.Channel],
    });
    expect(getEditUserPermission(regularUser, userTarget).allowed).toBe(false);
    expect(getEditUserPermission(regularUser, channelTarget, { isChannelManager: false }).allowed).toBe(false);
    expect(getEditUserPermission(regularUser, channelTarget, { isChannelManager: true })).toMatchObject({
      allowed: true,
      canEditUsername: true,
      canEditProfile: true,
      canEditPassword: false,
      canEditRole: false,
      canEditLoginName: false,
    });
  });

  it("enforces delete permissions including self-protection and reserved protection", () => {
    const reservedTarget = { nodeId: "1", userId: "2", role: ROLES.Broadcast, systemReserved: true };
    const adminTarget = { nodeId: "1", userId: "11", role: ROLES.Admin, systemReserved: false };
    const userTarget = { nodeId: "1", userId: "21", role: ROLES.User, systemReserved: false };
    const channelTarget = { nodeId: "1", userId: "31", role: ROLES.Channel, systemReserved: false };

    expect(getDeleteUserPermission(superAdmin, reservedTarget).allowed).toBe(false);
    expect(getDeleteUserPermission(admin, { ...admin, systemReserved: false }).allowed).toBe(false);
    expect(getDeleteUserPermission(admin, adminTarget).allowed).toBe(false);
    expect(getDeleteUserPermission(superAdmin, adminTarget).allowed).toBe(true);
    expect(getDeleteUserPermission(admin, userTarget).allowed).toBe(true);
    expect(getDeleteUserPermission(regularUser, channelTarget, { isChannelManager: true }).allowed).toBe(true);
    expect(getDeleteUserPermission(regularUser, channelTarget, { isChannelManager: false }).allowed).toBe(false);
  });

  it("checks metadata, relation and channel member permissions", () => {
    const reservedSelf = { nodeId: "1", userId: "1", role: ROLES.SuperAdmin, systemReserved: true };
    const reservedBroadcast = { nodeId: "1", userId: "2", role: ROLES.Broadcast, systemReserved: true };
    const channel = { nodeId: "1", userId: "31", role: ROLES.Channel, systemReserved: false };

    expect(canManageUserMetadata(superAdmin, reservedSelf).allowed).toBe(true);
    expect(canManageUserMetadata(superAdmin, reservedBroadcast).allowed).toBe(false);
    expect(canManageUserMetadata(regularUser, channel, { isChannelManager: true }).allowed).toBe(true);
    expect(canManageUserMetadata(regularUser, channel, { isChannelManager: false }).allowed).toBe(false);

    expect(canManageUserRelations(admin, regularUser).allowed).toBe(true);
    expect(canManageUserRelations(regularUser, channel).allowed).toBe(false);

    expect(canManageChannelMembers(regularUser, channel, { isChannelManager: true }).allowed).toBe(true);
    expect(canManageChannelMembers(regularUser, channel, { isChannelManager: false }).allowed).toBe(false);
  });
});

describe("profile and key helpers", () => {
  it("parses and builds profile json with display_name", () => {
    const bytes = buildProfileBytes("Alice Display", '{"department":"ops","displayName":"old"}');
    const parsed = parseUserProfile(bytes);
    expect(parsed.valid).toBe(true);
    expect(parsed.displayName).toBe("Alice Display");
    expect(parsed.data).toEqual({ department: "ops", display_name: "Alice Display" });
    expect(JSON.parse(buildExtraProfileJsonText(bytes))).toEqual({ department: "ops" });

    const cleared = buildProfileBytes("", '{"department":"ops"}');
    expect(decodeText(cleared)).toBe('{"department":"ops"}');
  });

  it("rejects non-object extra profile json", () => {
    expect(() => buildProfileBytes("Alice", "[1, 2]")).toThrow();
    expect(() => buildProfileBytes("Alice", "{invalid")).toThrow();
    expect(parseUserProfile(encodeText("[1,2]")).valid).toBe(false);
  });

  it("parses nodeId:userId input strictly", () => {
    expect(parseUserKeyInput(" 54062570162229324:9223372036854775807 ")).toEqual({
      nodeId: "54062570162229324",
      userId: "9223372036854775807",
    });
    expect(parseUserKeyInput("0:1")).toBeNull();
    expect(parseUserKeyInput("abc:123")).toBeNull();
  });
});
