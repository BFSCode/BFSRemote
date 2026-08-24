import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AgentClient } from "./api";
import { scanSubnet } from "./discovery";
import type { AgentInfo, Connection, SavedDevice } from "./types";

const SAVED_DEVICES_KEY = "bfsremote.saved-devices";
const LAST_DEVICE_ID_KEY = "bfsremote.last-device-id";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

const readNumber = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return undefined;
};

const normalizeSavedDevice = (value: unknown): SavedDevice | null => {
  if (!isRecord(value)) {
    return null;
  }

  const nestedConnection = isRecord(value.connection) ? value.connection : null;
  const host = readString(nestedConnection?.host ?? value.host);
  const port = readNumber(nestedConnection?.port ?? value.port);
  const token = readString(
    nestedConnection?.token ?? value.token ?? value.id ?? value.deviceId
  );

  if (!host || !port || !token) {
    return null;
  }

  const platform = readString(value.platform);
  const alias = readString(value.alias ?? value.nickname);
  const name =
    readString(value.name) ?? readString(value.deviceName) ?? readString(value.alias) ?? host;
  const version = readString(value.version) ?? "1.0.0";
  const lastConnectedAt =
    readString(value.lastConnectedAt) ?? new Date().toISOString();

  return {
    id: token,
    name,
    alias,
    platform:
      platform === "mac" || platform === "windows" || platform === "unknown"
        ? platform
        : "unknown",
    version,
    connection: {
      host,
      port,
      token,
    },
    lastConnectedAt,
  };
};

const parseSavedDevices = (rawDevices: string | null): SavedDevice[] => {
  if (!rawDevices) {
    return [];
  }

  const parsed = JSON.parse(rawDevices) as unknown;
  const candidates = Array.isArray(parsed) ? parsed : [parsed];

  return candidates
    .map(normalizeSavedDevice)
    .filter((device): device is SavedDevice => device !== null);
};

type ConnectionContextValue = {
  hydrated: boolean;
  connection: Connection | null;
  client: AgentClient | null;
  info: AgentInfo | null;
  currentDevice: SavedDevice | null;
  savedDevices: SavedDevice[];
  connecting: boolean;
  error: string | null;
  connect: (conn: Connection) => Promise<{ ok: true } | { ok: false; error: string }>;
  disconnect: () => Promise<void>;
  forgetSavedDevice: (deviceId: string) => Promise<void>;
  renameSavedDevice: (deviceId: string, alias: string) => Promise<void>;
  refreshInfo: () => Promise<void>;
};

const ConnectionContext = createContext<ConnectionContextValue | undefined>(
  undefined
);

export const ConnectionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [hydrated, setHydrated] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [info, setInfo] = useState<AgentInfo | null>(null);
  const [savedDevices, setSavedDevices] = useState<SavedDevice[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedDevicesRef = useRef<SavedDevice[]>([]);

  const client = useMemo(
    () => (connection ? new AgentClient(connection) : null),
    [connection]
  );

  const currentDevice = useMemo(
    () =>
      connection
        ? savedDevices.find((device) => device.id === connection.token) ?? null
        : null,
    [connection, savedDevices]
  );

  const persistSavedDevices = async (devices: SavedDevice[]): Promise<void> => {
    savedDevicesRef.current = devices;
    setSavedDevices(devices);
    await AsyncStorage.setItem(SAVED_DEVICES_KEY, JSON.stringify(devices));
  };

  const buildSavedDevice = (
    conn: Connection,
    agentInfo: AgentInfo,
    previous?: SavedDevice
  ): SavedDevice => ({
    id: conn.token,
    name: agentInfo.name,
    alias: previous?.alias,
    platform: agentInfo.platform,
    version: agentInfo.version,
    connection: conn,
    lastConnectedAt: new Date().toISOString(),
  });

  const subnetBaseFromHost = (host: string): string | null => {
    const parts = host.split(".");
    if (
      parts.length !== 4 ||
      parts.some((part) => {
        const value = Number(part);
        return !/^\d+$/.test(part) || value < 0 || value > 255;
      })
    ) {
      return null;
    }

    return parts.slice(0, 3).join(".");
  };

  const resolveConnection = async (
    conn: Connection
  ): Promise<{ connection: Connection; agentInfo: AgentInfo }> => {
    const candidateHosts = [conn.host, ...(conn.hosts ?? [])].filter(
      (host, index, hosts) => host.trim().length > 0 && hosts.indexOf(host) === index
    );

    for (const host of candidateHosts) {
      const candidate = { ...conn, host };
      try {
        const agentInfo = await new AgentClient(candidate).info(2000);
        return { connection: candidate, agentInfo };
      } catch {
        // Try the next advertised host before probing the subnet.
      }
    }

    const subnetBases = candidateHosts
      .map(subnetBaseFromHost)
      .filter((base, index, bases): base is string => !!base && bases.indexOf(base) === index);

    let lastError: unknown = null;

    for (const subnetBase of subnetBases) {
      const discoveredAgents = await scanSubnet(subnetBase, conn.port, undefined, 350);
      for (const agent of discoveredAgents) {
        const candidate = { ...conn, host: agent.host };
        try {
          const agentInfo = await new AgentClient(candidate).info(1500);
          return { connection: candidate, agentInfo };
        } catch (error) {
          lastError = error;
          // Keep searching until we find the device that accepts this token.
        }
      }
    }

    try {
      const agentInfo = await new AgentClient(conn).info(2000);
      return { connection: conn, agentInfo };
    } catch (directError) {
      throw lastError ?? directError;
    }
  };

  // Restore saved devices on startup. Device selection happens in the UI.
  useEffect(() => {
    (async () => {
      try {
        const rawDevices = await AsyncStorage.getItem(SAVED_DEVICES_KEY);
        const parsed = parseSavedDevices(rawDevices);
        savedDevicesRef.current = parsed;
        setSavedDevices(parsed);
      } catch {
        // ignore restore failures
      } finally {
        setHydrated(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (
    conn: Connection
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    setConnecting(true);
    setError(null);
    try {
      const resolved = await resolveConnection(conn);
      const previousDevice = savedDevicesRef.current.find(
        (device) => device.id === resolved.connection.token
      );
      const savedDevice = buildSavedDevice(
        resolved.connection,
        resolved.agentInfo,
        previousDevice
      );
      const nextDevices = [
        savedDevice,
        ...savedDevicesRef.current.filter(
          (device) => device.id !== savedDevice.id
        ),
      ];

      setConnection(resolved.connection);
      setInfo(resolved.agentInfo);
      await persistSavedDevices(nextDevices);
      await AsyncStorage.setItem(LAST_DEVICE_ID_KEY, savedDevice.id);

      // Sincroniza a malha de dispositivos com o host conectado
      new AgentClient(resolved.connection).syncPeers(nextDevices).catch(() => {});

      return { ok: true };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha ao conectar";
      setError(message);
      setConnection(null);
      setInfo(null);
      return { ok: false, error: message };
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async (): Promise<void> => {
    setConnection(null);
    setInfo(null);
    setError(null);
    await AsyncStorage.removeItem(LAST_DEVICE_ID_KEY);
  };

  const forgetSavedDevice = async (deviceId: string): Promise<void> => {
    const nextDevices = savedDevicesRef.current.filter(
      (device) => device.id !== deviceId
    );
    await persistSavedDevices(nextDevices);

    if (connection?.token === deviceId) {
      setConnection(null);
      setInfo(null);
      setError(null);
    }

    const lastDeviceId = await AsyncStorage.getItem(LAST_DEVICE_ID_KEY);
    if (lastDeviceId === deviceId) {
      await AsyncStorage.removeItem(LAST_DEVICE_ID_KEY);
    }
  };

  const renameSavedDevice = async (
    deviceId: string,
    alias: string
  ): Promise<void> => {
    const nextDevices = savedDevicesRef.current.map((device) =>
      device.id === deviceId
        ? { ...device, alias: alias.trim() || undefined }
        : device
    );
    await persistSavedDevices(nextDevices);
  };

  const refreshInfo = async (): Promise<void> => {
    if (!client) return;
    try {
      setInfo(await client.info());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao atualizar info");
    }
  };

  const value: ConnectionContextValue = {
    hydrated,
    connection,
    client,
    info,
    currentDevice,
    savedDevices,
    connecting,
    error,
    connect,
    disconnect,
    forgetSavedDevice,
    renameSavedDevice,
    refreshInfo,
  };

  return (
    <ConnectionContext.Provider value={value}>
      {children}
    </ConnectionContext.Provider>
  );
};

export const useConnection = (): ConnectionContextValue => {
  const ctx = useContext(ConnectionContext);
  if (!ctx) {
    throw new Error("useConnection deve ser usado dentro de ConnectionProvider");
  }
  return ctx;
};
