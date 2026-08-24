export type Platform = "mac" | "windows" | "unknown";

export type AgentInfo = {
  name: string;
  platform: Platform;
  version: string;
  uploadDir: string;
};

export type Connection = {
  host: string;
  port: number;
  token: string;
  hosts?: string[];
};

export type SavedDevice = {
  id: string;
  name: string;
  alias?: string;
  platform: Platform;
  version: string;
  connection: Connection;
  lastConnectedAt: string;
};

export type DiscoveredAgent = {
  host: string;
  port: number;
  name: string;
  platform: Platform;
};

export type MouseButton = "left" | "right" | "middle";

export type VolumeState = {
  volume: number; // 0..100
  muted: boolean;
};

export type RemoteFile = {
  name: string;
  size: number;
  modifiedAt: string;
  isDir: boolean;
  extension: string;
};

export type FileTransferProgress = {
  totalBytes: number;
  sentBytes: number;
  fraction: number;
};

