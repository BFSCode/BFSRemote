import type {
  AgentInfo,
  Connection,
  MouseButton,
  VolumeState,
} from "./types";
import { Platform } from "react-native";

/**
 * Lightweight typed HTTP client for talking to the desktop agent.
 * All authenticated requests send the connection token via the
 * `X-Auth-Token` header.
 */
export class AgentClient {
  private base: string;
  private token: string;

  constructor(conn: Connection) {
    this.base = `http://${conn.host}:${conn.port}`;
    this.token = conn.token;
  }

  private async request<T>(
    path: string,
    init?: RequestInit,
    timeoutMs = 8000
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.base}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Auth-Token": this.token,
          ...(init?.headers ?? {}),
        },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
      }
      const ct = res.headers.get("content-type") ?? "";
      if (ct.includes("application/json")) {
        return (await res.json()) as T;
      }
      return undefined as unknown as T;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(
          "Tempo esgotado ao conectar. Confirme que o celular e o computador estão na mesma rede e, no Windows, libere o BFS Remote no Firewall para redes privadas."
        );
      }

      if (error instanceof TypeError) {
        const androidHint =
          Platform.OS === "android"
            ? " Se você instalou um APK antigo, atualize para a build mais recente do app."
            : "";
        throw new Error(
          `Não foi possível alcançar o agente pela rede local. Verifique o IP exibido pelo agente e, no Windows, a permissão do Firewall para redes privadas.${androidHint}`
        );
      }

      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Fetch agent metadata. Doubles as a connectivity/auth check. */
  info = (timeoutMs = 8000): Promise<AgentInfo> =>
    this.request<AgentInfo>("/api/info", undefined, timeoutMs);

  // ----- Mouse -----
  mouseMove = (dx: number, dy: number): Promise<void> =>
    this.request("/api/mouse/move", {
      method: "POST",
      body: JSON.stringify({ dx, dy }),
    });

  mouseClick = (button: MouseButton, double = false): Promise<void> =>
    this.request("/api/mouse/click", {
      method: "POST",
      body: JSON.stringify({ button, double }),
    });

  mouseButton = (button: MouseButton, down: boolean): Promise<void> =>
    this.request("/api/mouse/button", {
      method: "POST",
      body: JSON.stringify({ button, down }),
    });

  mouseScroll = (dx: number, dy: number): Promise<void> =>
    this.request("/api/mouse/scroll", {
      method: "POST",
      body: JSON.stringify({ dx, dy }),
    });

  mouseWorkspaceSwitch = (dx: number, dy: number): Promise<void> =>
    this.request("/api/mouse/workspace-switch", {
      method: "POST",
      body: JSON.stringify({ dx, dy }),
    });

  // ----- Keyboard -----
  typeText = (text: string): Promise<void> =>
    this.request("/api/keyboard/type", {
      method: "POST",
      body: JSON.stringify({ text }),
    });

  keyTap = (key: string, modifiers: string[] = []): Promise<void> =>
    this.request("/api/keyboard/key", {
      method: "POST",
      body: JSON.stringify({ key, modifiers }),
    });

  // ----- Volume -----
  getVolume = (): Promise<VolumeState> =>
    this.request<VolumeState>("/api/volume");

  setVolume = (volume: number): Promise<VolumeState> =>
    this.request<VolumeState>("/api/volume", {
      method: "POST",
      body: JSON.stringify({ volume }),
    });

  toggleMute = (): Promise<VolumeState> =>
    this.request<VolumeState>("/api/volume/mute", { method: "POST" });

  // ----- Settings -----
  setUploadDir = (path: string): Promise<AgentInfo> =>
    this.request<AgentInfo>("/api/settings/upload-dir", {
      method: "POST",
      body: JSON.stringify({ path }),
    });

  // ----- Host update -----
  /**
   * Send a zip file containing new host binaries to the connected host.
   * The host will extract the zip, then gracefully restart itself.
   * Use a long timeout since the zip may be large.
   */
  uploadHostUpdate = (zipUri: string, fileName: string): Promise<{ message: string }> => {
    const formData = new FormData();
    formData.append("file", { uri: zipUri, name: fileName, type: "application/zip" } as unknown as Blob);
    return this.request<{ message: string }>("/api/host/update", {
      method: "POST",
      body: formData,
      headers: { "X-Auth-Token": this.token },
    }, 120_000);
  };

  // ----- File Management -----
  listFiles = (timeoutMs = 10_000): Promise<import("./types").RemoteFile[]> =>
    this.request<import("./types").RemoteFile[]>("/api/files/list", { method: "GET" }, timeoutMs);

  getFileDownloadUrl = (fileName: string): string =>
    `${this.base}/api/files/download?name=${encodeURIComponent(fileName)}`;

  deleteFile = (fileName: string): Promise<{ message: string; name: string }> =>
    this.request<{ message: string; name: string }>(
      `/api/files/delete?name=${encodeURIComponent(fileName)}`,
      { method: "DELETE" }
    );

  // ----- Mesh Peers Sync -----
  syncPeers = (peers: import("./types").SavedDevice[]): Promise<{ peers: any[] }> => {
    const mapped = peers.map((p) => ({
      id: p.id,
      name: p.name,
      platform: p.platform,
      host: p.connection.host,
      port: p.connection.port,
      token: p.connection.token,
    }));
    return this.request<{ peers: any[] }>("/api/peers/sync", {
      method: "POST",
      body: JSON.stringify(mapped),
    });
  };
}
