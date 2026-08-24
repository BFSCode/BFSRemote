import * as LegacyFileSystem from "expo-file-system/legacy";
import type { Connection } from "./types";

export type UploadProgress = {
  totalBytes: number;
  sentBytes: number;
  fraction: number;
};

/**
 * Uploads a single local file to the agent using a multipart request.
 * Reports progress through the optional callback.
 */
export const uploadFile = (
  conn: Connection,
  fileUri: string,
  fileName: string,
  onProgress?: (p: UploadProgress) => void
): Promise<LegacyFileSystem.FileSystemUploadResult | undefined | null> => {
  const url = `http://${conn.host}:${conn.port}/api/files/upload`;

  const task = LegacyFileSystem.createUploadTask(
    url,
    fileUri,
    {
      httpMethod: "POST",
      uploadType: LegacyFileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      parameters: { fileName },
      headers: { "X-Auth-Token": conn.token },
    },
    (data) => {
      if (!onProgress) return;
      const total = data.totalBytesExpectedToSend || 1;
      const sent = data.totalBytesSent;
      onProgress({
        totalBytes: total,
        sentBytes: sent,
        fraction: Math.min(1, sent / total),
      });
    }
  );

  return task.uploadAsync();
};

/**
 * Downloads a file from a host to the local mobile cache.
 */
export const downloadFileFromHost = async (
  conn: Connection,
  fileName: string,
  onProgress?: (p: UploadProgress) => void
): Promise<string> => {
  const downloadUrl = `http://${conn.host}:${conn.port}/api/files/download?name=${encodeURIComponent(fileName)}`;
  const localDest = `${LegacyFileSystem.cacheDirectory}${Date.now()}_${fileName}`;

  const downloadResumable = LegacyFileSystem.createDownloadResumable(
    downloadUrl,
    localDest,
    {
      headers: { "X-Auth-Token": conn.token },
    },
    (data) => {
      if (!onProgress) return;
      const total = data.totalBytesExpectedToWrite || 1;
      const written = data.totalBytesWritten;
      onProgress({
        totalBytes: total,
        sentBytes: written,
        fraction: Math.min(1, written / total),
      });
    }
  );

  const result = await downloadResumable.downloadAsync();
  if (!result || !result.uri) {
    throw new Error("Falha no download do arquivo da máquina de origem");
  }
  return result.uri;
};

/**
 * Relays a file from Source Host to Target Host via mobile cache.
 * 0.0 .. 0.5 = downloading from source host
 * 0.5 .. 1.0 = uploading to target host
 */
export const relayFileBetweenHosts = async (
  sourceConn: Connection,
  targetConn: Connection,
  fileName: string,
  onProgress?: (p: UploadProgress) => void
): Promise<void> => {
  let tempUri: string | null = null;
  try {
    tempUri = await downloadFileFromHost(sourceConn, fileName, (dp) => {
      if (onProgress) {
        onProgress({
          totalBytes: dp.totalBytes * 2,
          sentBytes: dp.sentBytes,
          fraction: dp.fraction * 0.5,
        });
      }
    });

    await uploadFile(targetConn, tempUri, fileName, (up) => {
      if (onProgress) {
        onProgress({
          totalBytes: up.totalBytes * 2,
          sentBytes: up.totalBytes + up.sentBytes,
          fraction: 0.5 + up.fraction * 0.5,
        });
      }
    });
  } finally {
    if (tempUri) {
      LegacyFileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
    }
  }
};

