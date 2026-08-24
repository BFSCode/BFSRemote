import type { Connection } from "./types";

/**
 * Parses a connection descriptor produced by the agent. Accepts two formats:
 *  1. JSON: { "host": string, "port": number, "token": string }  (QR code)
 *  2. URI:  bfsremote://<token>@<host>:<port>                     (copy/paste)
 *
 * Returns null when the value is not a valid connection descriptor.
 */
export const parseConnectionQr = (raw: string): Connection | null => {
  const value = raw.trim();

  // Format 2: bfsremote:// URI
  if (value.toLowerCase().startsWith("bfsremote://")) {
    return parseUri(value);
  }

  // Format 1: JSON
  try {
    const data = JSON.parse(value) as Record<string, unknown>;
    const host = readString(data, "host", "Host");
    const port = readPort(data, "port", "Port");
    const token = readString(data, "token", "Token");
    const hosts = readHosts(data, "hosts", "Hosts");

    if (host && port !== null && token) {
      return {
        host,
        port,
        token,
        hosts: hosts.filter((candidate) => candidate !== host),
      };
    }
    return null;
  } catch {
    return null;
  }
};

const readString = (
  data: Record<string, unknown>,
  ...keys: string[]
): string | null => {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }

  return null;
};

const readPort = (
  data: Record<string, unknown>,
  ...keys: string[]
): number | null => {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string") {
      const port = parseInt(value, 10);
      if (!Number.isNaN(port)) {
        return port;
      }
    }
  }

  return null;
};

const readHosts = (
  data: Record<string, unknown>,
  ...keys: string[]
): string[] => {
  for (const key of keys) {
    const value = data[key];
    if (!Array.isArray(value)) {
      continue;
    }

    return value
      .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
      .filter((item, index, items) => items.indexOf(item) === index);
  }

  return [];
};

const parseUri = (value: string): Connection | null => {
  // bfsremote://<token>@<host>:<port>
  const withoutScheme = value.slice("bfsremote://".length);
  const atIndex = withoutScheme.lastIndexOf("@");
  if (atIndex === -1) return null;

  const token = withoutScheme.slice(0, atIndex);
  const hostPort = withoutScheme.slice(atIndex + 1).replace(/\/+$/, "");
  const colonIndex = hostPort.lastIndexOf(":");
  if (colonIndex === -1) return null;

  const host = hostPort.slice(0, colonIndex);
  const port = parseInt(hostPort.slice(colonIndex + 1), 10);
  if (!host || Number.isNaN(port) || !token) return null;

  return { host, port, token };
};
