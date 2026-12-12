export {
  AttachmentType,
  SystemUserMetadataKey,
} from "@tursom/turntf-web-sdk";

export type {
  Attachment,
  BlacklistEntry,
  ClusterNode,
  Event,
  HTTPUpsertUserMetadataRequest,
  HTTPUserMetadata,
  HTTPUserMetadataScanResult,
  HTTPUserMetadataTypedValue,
  ListUsersRequest,
  LoggedInUser,
  Message,
  OperationsStatus,
  ScanUserMetadataRequest,
  Subscription,
  User,
  UserRef,
} from "@tursom/turntf-web-sdk";

export interface AuthUser {
  nodeId: string;
  userId: string;
  username: string;
  loginName: string;
  role: string;
}

export interface LoginResult {
  token: string;
  user: AuthUser;
}

export interface HealthStatus {
  status: string;
}
