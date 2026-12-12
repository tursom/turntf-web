import { afterEach, describe, expect, it, vi } from "vitest";
import { AttachmentType, SystemUserMetadataKey } from "@/types";
import {
  blockUser,
  createUser,
  getUser,
  listBlockedUsers,
  listUserAttachments,
  listUsers,
  scanUserMetadata,
  setVisibleToOthers,
  updateUser,
} from "./users";
import { decodeText, encodeText } from "@/utils/text";

const nodeId = "54062570162229324";
const userId = "9223372036854775807";
const rawUser = `{"node_id":${nodeId},"user_id":${userId},"origin_node_id":${userId},"username":"Test","login_name":"tester","role":"admin","system_reserved":false,"created_at":"created","updated_at":"updated","profile":{"contact":{"nodeId":${nodeId},"userId":${userId}},"enabled":true,"count":3}}`;

function mockResponse(body: string, status = 200) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(body, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("user list HTTP precision", () => {
  it.each([`[${rawUser}]`, `{"items":[${rawUser}]}`])(
    "uses exact list identifiers in the real SDK detail GET",
    async (body) => {
      const fetchMock = mockResponse(body);
      fetchMock.mockResolvedValueOnce(new Response(rawUser));
      const [listed] = await listUsers("test-token");
      const detail = await getUser("test-token", listed.nodeId, listed.userId);
      expect(String(fetchMock.mock.calls[1][0])).toContain(`/nodes/${nodeId}/users/${userId}`);
      expect(detail.nodeId).toBe(nodeId);
      expect(detail.userId).toBe(userId);
      expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
        Authorization: "Bearer test-token",
        "Content-Type": "application/json",
      });
    }
  );

  it("preserves shared contact/display-name caller IDs, fields and nested profile references", async () => {
    mockResponse(`[${rawUser}]`);
    const [user] = await listUsers("test-token");
    expect(user).toMatchObject({
      nodeId, userId, originNodeId: userId, username: "Test", loginName: "tester",
      role: "admin", systemReserved: false, createdAt: "created", updatedAt: "updated",
    });
    expect(JSON.parse(decodeText(user.profileJson))).toEqual({
      contact: { nodeId, userId }, enabled: true, count: 3,
    });
  });

  it("retains string IDs, safe numeric IDs, profile_json and field defaults", async () => {
    mockResponse(`[{"node_id":"${nodeId}","user_id":"${userId}","role":"channel","system_reserved":true,"profile_json":{"name":"profile"}},{"node_id":1,"user_id":2}]`);
    const users = await listUsers("test-token");
    expect(users[0]).toMatchObject({ nodeId, userId, role: "channel", systemReserved: true });
    expect(decodeText(users[0].profileJson)).toBe('{"name":"profile"}');
    expect(users[1]).toEqual({
      nodeId: "1", userId: "2", username: "", loginName: "", role: "",
      systemReserved: false, createdAt: "", updatedAt: "", originNodeId: "",
      profileJson: new TextEncoder().encode("{}"),
    });
  });

  it.each(["[]", "{}", '{"items":null}', '{"items":[]}', "42", '"text"']) (
    "retains empty results for %s", async (body) => {
      mockResponse(body);
      await expect(listUsers("test-token")).resolves.toEqual([]);
    }
  );

  it.each(["null", '{"items":{}}', '{"items":"invalid"}', '{"items":false}']) (
    "does not accept invalid list structures: %s", async (body) => {
      mockResponse(body);
      await expect(listUsers("test-token")).rejects.toThrow();
    }
  );

  it("preserves HTTP error text before JSON parsing", async () => {
    mockResponse("permission denied", 403);
    await expect(listUsers("test-token")).rejects.toThrow("permission denied");
  });

  it("rejects malformed JSON", async () => {
    mockResponse("{broken");
    await expect(listUsers("test-token")).rejects.toThrow();
  });

  it("supports name and uid filters on listUsers", async () => {
    const fetchMock = mockResponse(`[${rawUser}]`);
    await listUsers("test-token", { name: "Alice", uid: { nodeId, userId } });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/users?");
    expect(url).toContain("name=Alice");
    expect(url).toContain(`uid=${encodeURIComponent(`${nodeId}:${userId}`)}`);
  });
});

describe("user profile, attachments, blacklist and metadata API", () => {
  it("sends profileJson in createUser and updateUser including loginName clearing", async () => {
    const fetchMock = mockResponse(rawUser, 201);
    fetchMock.mockResolvedValueOnce(new Response(rawUser, { status: 200 }));

    await createUser("test-token", {
      username: "alice",
      password: "secret",
      role: "user",
      loginName: "alice.login",
      profileJson: encodeText('{"display_name":"Alice"}'),
    });
    const createBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(createBody).toMatchObject({
      username: "alice",
      password: "secret",
      role: "user",
      login_name: "alice.login",
      profile: { display_name: "Alice" },
    });

    await updateUser("test-token", nodeId, userId, {
      loginName: "",
      profileJson: encodeText('{"display_name":"Alice 2"}'),
    });
    const updateBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(updateBody).toEqual({
      login_name: "",
      profile: { display_name: "Alice 2" },
    });
  });

  it("lists attachments and manages blacklist and metadata", async () => {
    const fetchMock = mockResponse(
      JSON.stringify({
        items: [
          {
            owner: { node_id: nodeId, user_id: userId },
            subject: { node_id: "1", user_id: "1001" },
            attachment_type: "channel_manager",
            config_json: {},
            attached_at: "1000-0",
            origin_node_id: "1",
          },
        ],
        count: 1,
      })
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          owner: { node_id: nodeId, user_id: userId },
          subject: { node_id: "1", user_id: "1002" },
          attachment_type: "user_blacklist",
          config_json: {},
          attached_at: "1001-0",
          origin_node_id: "1",
        }),
        { status: 201 }
      )
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              owner: { node_id: nodeId, user_id: userId },
              subject: { node_id: "1", user_id: "1002" },
              attachment_type: "user_blacklist",
              config_json: {},
              attached_at: "1001-0",
              origin_node_id: "1",
            },
          ],
          count: 1,
        })
      )
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          owner: { node_id: nodeId, user_id: userId },
          key: SystemUserMetadataKey.VisibleToOthers,
          value: "ZmFsc2U=",
          typed_value: { kind: "bool", bool_value: false },
          updated_at: "1002-0",
          origin_node_id: "1",
        }),
        { status: 200 }
      )
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              owner: { node_id: nodeId, user_id: userId },
              key: SystemUserMetadataKey.VisibleToOthers,
              value: "ZmFsc2U=",
              typed_value: { kind: "bool", bool_value: false },
              updated_at: "1002-0",
              origin_node_id: "1",
            },
          ],
          count: 1,
          next_after: "",
        })
      )
    );

    const managers = await listUserAttachments(
      "test-token",
      { nodeId, userId },
      AttachmentType.ChannelManager
    );
    expect(managers).toHaveLength(1);
    expect(managers[0].attachmentType).toBe(AttachmentType.ChannelManager);

    const blocked = await blockUser("test-token", { nodeId, userId }, { nodeId: "1", userId: "1002" });
    expect(blocked.blocked).toEqual({ nodeId: "1", userId: "1002" });

    const blacklist = await listBlockedUsers("test-token", { nodeId, userId });
    expect(blacklist).toHaveLength(1);

    const vis = await setVisibleToOthers("test-token", { nodeId, userId }, false);
    expect(vis.typedValue).toEqual({ kind: "bool", boolValue: false });

    const scanned = await scanUserMetadata("test-token", { nodeId, userId }, { prefix: "system." });
    expect(scanned.items[0].key).toBe(SystemUserMetadataKey.VisibleToOthers);
  });
});
