import * as DocumentPicker from "expo-document-picker";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useConnection } from "../ConnectionContext";
import { platformLabel, savedDeviceLabel } from "../deviceLabels";
import { downloadFileFromHost, relayFileBetweenHosts, uploadFile } from "../upload";
import type { Connection, RemoteFile, SavedDevice } from "../types";
import { theme } from "../theme";

type SourceType = "local" | "connected_host" | string; // 'local' | 'connected_host' | deviceId
type TargetType = "local" | "connected_host" | string; // 'local' | 'connected_host' | deviceId

type SelectedLocalFile = {
  uri: string;
  name: string;
  size?: number;
};

type TransferJob = {
  id: string;
  name: string;
  fromName: string;
  toName: string;
  progress: number;
  status: "pending" | "transferring" | "done" | "error";
  errorMessage?: string;
};

export const FilesScreen: React.FC = () => {
  const { client, connection, currentDevice, info, savedDevices } = useConnection();

  // Selected source and target
  const [source, setSource] = useState<SourceType>("local");
  const [target, setTarget] = useState<TargetType>("connected_host");

  // Remote files on currently selected host
  const [remoteFiles, setRemoteFiles] = useState<RemoteFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRemoteFileNames, setSelectedRemoteFileNames] = useState<Set<string>>(new Set());

  // Local files selected for upload
  const [localFiles, setLocalFiles] = useState<SelectedLocalFile[]>([]);

  // Transfer queue
  const [transfers, setTransfers] = useState<TransferJob[]>([]);
  const [isTransferring, setIsTransferring] = useState(false);

  // Available devices list (Local Mobile + Connected Host + Other Saved Hosts)
  const connectedHostDevice: SavedDevice | null = currentDevice ?? (connection && info ? {
    id: connection.token,
    name: info.name,
    platform: info.platform,
    version: info.version,
    connection,
    lastConnectedAt: new Date().toISOString(),
  } : null);

  const loadRemoteFiles = useCallback(async () => {
    if (!client) return;
    setLoadingFiles(true);
    try {
      const list = await client.listFiles();
      setRemoteFiles(list.filter((f) => !f.isDir));
    } catch (e) {
      Alert.alert(
        "Erro ao listar arquivos",
        e instanceof Error ? e.message : "Não foi possível carregar os arquivos da máquina."
      );
    } finally {
      setLoadingFiles(false);
    }
  }, [client]);

  useEffect(() => {
    if (source === "connected_host" && client) {
      loadRemoteFiles();
    }
  }, [source, client, loadRemoteFiles]);

  const formatBytes = (bytes: number): string => {
    if (bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const getFileIcon = (ext: string): keyof typeof MaterialIcons.glyphMap => {
    const cleanExt = ext.toLowerCase().replace(".", "");
    switch (cleanExt) {
      case "pdf":
        return "picture-as-pdf";
      case "jpg":
      case "jpeg":
      case "png":
      case "gif":
      case "webp":
        return "image";
      case "mp4":
      case "mov":
      case "mkv":
      case "avi":
        return "video-file";
      case "mp3":
      case "wav":
      case "aac":
        return "audio-file";
      case "zip":
      case "rar":
      case "7z":
      case "tar":
      case "gz":
        return "folder-zip";
      case "doc":
      case "docx":
      case "txt":
      case "md":
      case "pages":
        return "description";
      case "xls":
      case "xlsx":
      case "numbers":
        return "table-chart";
      default:
        return "insert-drive-file";
    }
  };

  // Pick local files from mobile
  const pickLocalFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;

      const newFiles: SelectedLocalFile[] = res.assets.map((a) => ({
        uri: a.uri,
        name: a.name,
        size: a.size ?? undefined,
      }));
      setLocalFiles((prev) => [...prev, ...newFiles]);
    } catch (e) {
      Alert.alert("Erro", "Não foi possível selecionar os arquivos.");
    }
  };

  // Toggle remote file selection
  const toggleRemoteFile = (name: string) => {
    setSelectedRemoteFileNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const selectAllRemoteFiles = () => {
    if (selectedRemoteFileNames.size === filteredRemoteFiles.length) {
      setSelectedRemoteFileNames(new Set());
    } else {
      setSelectedRemoteFileNames(new Set(filteredRemoteFiles.map((f) => f.name)));
    }
  };

  const deleteRemoteFile = (name: string) => {
    if (!client) return;
    Alert.alert("Excluir arquivo", `Deseja excluir "${name}" do computador?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await client.deleteFile(name);
            setRemoteFiles((prev) => prev.filter((f) => f.name !== name));
            setSelectedRemoteFileNames((prev) => {
              const next = new Set(prev);
              next.delete(name);
              return next;
            });
          } catch (e) {
            Alert.alert("Erro", e instanceof Error ? e.message : "Falha ao excluir.");
          }
        },
      },
    ]);
  };

  const getTargetConnection = (targetKey: TargetType): Connection | null => {
    if (targetKey === "connected_host") return connection;
    const device = savedDevices.find((d) => d.id === targetKey);
    return device ? device.connection : null;
  };

  const getDeviceDisplayName = (deviceKey: string): string => {
    if (deviceKey === "local") return "📱 Celular";
    if (deviceKey === "connected_host") {
      return connectedHostDevice ? `${connectedHostDevice.platform === "mac" ? "💻" : "🖥️"} ${savedDeviceLabel(connectedHostDevice)}` : "Computador Atual";
    }
    const dev = savedDevices.find((d) => d.id === deviceKey);
    return dev ? `${dev.platform === "mac" ? "💻" : "🖥️"} ${savedDeviceLabel(dev)}` : "Dispositivo";
  };

  // Execute Transfers
  const executeTransfer = async () => {
    if (isTransferring) return;

    if (source === target) {
      Alert.alert("Aviso", "A origem e o destino devem ser dispositivos diferentes.");
      return;
    }

    const fromName = getDeviceDisplayName(source);
    const toName = getDeviceDisplayName(target);

    // Case 1: Local Mobile -> Host
    if (source === "local") {
      if (localFiles.length === 0) {
        Alert.alert("Nenhum arquivo", "Escolha arquivos do celular para transferir.");
        return;
      }

      const targetConn = getTargetConnection(target);
      if (!targetConn) {
        Alert.alert("Erro", "Dispositivo de destino inválido ou desconectado.");
        return;
      }

      setIsTransferring(true);
      for (const file of localFiles) {
        const jobId = `${file.uri}_${Date.now()}`;
        setTransfers((prev) => [
          { id: jobId, name: file.name, fromName, toName, progress: 0, status: "transferring" },
          ...prev,
        ]);

        try {
          await uploadFile(targetConn, file.uri, file.name, (p) => {
            setTransfers((prev) =>
              prev.map((t) => (t.id === jobId ? { ...t, progress: p.fraction } : t))
            );
          });
          setTransfers((prev) =>
            prev.map((t) => (t.id === jobId ? { ...t, progress: 1, status: "done" } : t))
          );
        } catch (e) {
          setTransfers((prev) =>
            prev.map((t) =>
              t.id === jobId
                ? { ...t, status: "error", errorMessage: e instanceof Error ? e.message : "Erro" }
                : t
            )
          );
        }
      }
      setLocalFiles([]);
      setIsTransferring(false);
      Alert.alert("Concluído", "Transferências do celular finalizadas com sucesso!");
      return;
    }

    // Case 2: Host -> Local Mobile OR Host -> Another Host
    if (selectedRemoteFileNames.size === 0) {
      Alert.alert("Nenhum arquivo selecionado", "Marque os arquivos na lista que deseja transferir.");
      return;
    }

    const sourceConn = connection;
    if (!sourceConn) {
      Alert.alert("Sem conexão", "Conecte-se ao computador de origem primeiro.");
      return;
    }

    const filesToTransfer = remoteFiles.filter((f) => selectedRemoteFileNames.has(f.name));
    setIsTransferring(true);

    for (const file of filesToTransfer) {
      const jobId = `${file.name}_${Date.now()}`;
      setTransfers((prev) => [
        { id: jobId, name: file.name, fromName, toName, progress: 0, status: "transferring" },
        ...prev,
      ]);

      try {
        if (target === "local") {
          // Download from host to mobile
          await downloadFileFromHost(sourceConn, file.name, (p) => {
            setTransfers((prev) =>
              prev.map((t) => (t.id === jobId ? { ...t, progress: p.fraction } : t))
            );
          });
          setTransfers((prev) =>
            prev.map((t) => (t.id === jobId ? { ...t, progress: 1, status: "done" } : t))
          );
        } else {
          // Relay from Source Host to Target Host
          const targetConn = getTargetConnection(target);
          if (!targetConn) {
            throw new Error("Dispositivo de destino indisponível.");
          }
          await relayFileBetweenHosts(sourceConn, targetConn, file.name, (p) => {
            setTransfers((prev) =>
              prev.map((t) => (t.id === jobId ? { ...t, progress: p.fraction } : t))
            );
          });
          setTransfers((prev) =>
            prev.map((t) => (t.id === jobId ? { ...t, progress: 1, status: "done" } : t))
          );
        }
      } catch (e) {
        setTransfers((prev) =>
          prev.map((t) =>
            t.id === jobId
              ? { ...t, status: "error", errorMessage: e instanceof Error ? e.message : "Erro" }
              : t
          )
        );
      }
    }

    setSelectedRemoteFileNames(new Set());
    setIsTransferring(false);
    Alert.alert("Concluído", "Transferência entre dispositivos finalizada!");
  };

  const filteredRemoteFiles = remoteFiles.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <View style={styles.container}>
      {/* Route Selector Header */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Central de Transferência</Text>
        
        {/* Source Row */}
        <View style={styles.routeRow}>
          <Text style={styles.routeLabel}>Origem:</Text>
          <View style={styles.chipGroup}>
            <Pressable
              style={[styles.chip, source === "local" && styles.chipActive]}
              onPress={() => {
                setSource("local");
                if (target === "local") setTarget("connected_host");
              }}
            >
              <Text style={[styles.chipText, source === "local" && styles.chipTextActive]}>
                📱 Celular
              </Text>
            </Pressable>

            {connectedHostDevice && (
              <Pressable
                style={[styles.chip, source === "connected_host" && styles.chipActive]}
                onPress={() => {
                  setSource("connected_host");
                  if (target === "connected_host") setTarget("local");
                }}
              >
                <Text style={[styles.chipText, source === "connected_host" && styles.chipTextActive]}>
                  {connectedHostDevice.platform === "mac" ? "💻" : "🖥️"} {savedDeviceLabel(connectedHostDevice)}
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Target Row */}
        <View style={styles.routeRow}>
          <Text style={styles.routeLabel}>Destino:</Text>
          <View style={styles.chipGroup}>
            <Pressable
              style={[styles.chip, target === "local" && styles.chipActive]}
              onPress={() => setTarget("local")}
            >
              <Text style={[styles.chipText, target === "local" && styles.chipTextActive]}>
                📱 Celular
              </Text>
            </Pressable>

            {connectedHostDevice && (
              <Pressable
                style={[styles.chip, target === "connected_host" && styles.chipActive]}
                onPress={() => setTarget("connected_host")}
              >
                <Text style={[styles.chipText, target === "connected_host" && styles.chipTextActive]}>
                  {connectedHostDevice.platform === "mac" ? "💻" : "🖥️"} {savedDeviceLabel(connectedHostDevice)}
                </Text>
              </Pressable>
            )}

            {savedDevices
              .filter((d) => d.id !== connectedHostDevice?.id)
              .map((d) => (
                <Pressable
                  key={d.id}
                  style={[styles.chip, target === d.id && styles.chipActive]}
                  onPress={() => setTarget(d.id)}
                >
                  <Text style={[styles.chipText, target === d.id && styles.chipTextActive]}>
                    {d.platform === "mac" ? "💻" : "🖥️"} {savedDeviceLabel(d)}
                  </Text>
                </Pressable>
              ))}
          </View>
        </View>

        {/* Destination Path Preview */}
        {target !== "local" && (
          <View style={styles.destPreview}>
            <MaterialIcons name="folder" size={16} color={theme.textDim} />
            <Text style={styles.destPreviewText} numberOfLines={1}>
              {info?.uploadDir ?? "Pasta de Downloads do computador"}
            </Text>
          </View>
        )}
      </View>

      {/* Main Content Area */}
      {source === "local" ? (
        // Mobile Local Files Mode
        <View style={styles.contentFlex}>
          <View style={styles.actionBar}>
            <Pressable style={styles.actionButton} onPress={pickLocalFiles}>
              <MaterialIcons name="add" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Escolher arquivos do celular</Text>
            </Pressable>

            <Pressable
              style={[styles.transferButton, (localFiles.length === 0 || isTransferring) && styles.disabled]}
              disabled={localFiles.length === 0 || isTransferring}
              onPress={executeTransfer}
            >
              {isTransferring ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <MaterialIcons name="send" size={18} color="#fff" />
                  <Text style={styles.transferButtonText}>
                    Enviar ({localFiles.length})
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          <FlatList
            data={localFiles}
            keyExtractor={(it, index) => `${it.uri}_${index}`}
            contentContainerStyle={styles.listContainer}
            renderItem={({ item }) => (
              <View style={styles.fileItem}>
                <MaterialIcons name="insert-drive-file" size={26} color={theme.accent} />
                <View style={styles.fileInfo}>
                  <Text style={styles.fileName} numberOfLines={1}>{item.name}</Text>
                  {item.size ? (
                    <Text style={styles.fileMeta}>{formatBytes(item.size)}</Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => setLocalFiles((prev) => prev.filter((f) => f.uri !== item.uri))}
                >
                  <MaterialIcons name="close" size={20} color={theme.textDim} />
                </Pressable>
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <MaterialIcons name="cloud-upload" size={48} color={theme.border} />
                <Text style={styles.emptyText}>Nenhum arquivo local selecionado.</Text>
                <Text style={styles.emptySub}>Toque acima para escolher fotos, vídeos ou documentos.</Text>
              </View>
            }
          />
        </View>
      ) : (
        // Remote Host Files Mode
        <View style={styles.contentFlex}>
          <View style={styles.searchBarRow}>
            <View style={styles.searchInputWrapper}>
              <MaterialIcons name="search" size={20} color={theme.textDim} />
              <TextInput
                style={styles.searchInput}
                placeholder="Buscar arquivos no computador..."
                placeholderTextColor={theme.textDim}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery("")}>
                  <MaterialIcons name="cancel" size={18} color={theme.textDim} />
                </Pressable>
              )}
            </View>

            <Pressable style={styles.iconButton} onPress={loadRemoteFiles}>
              <MaterialIcons name="refresh" size={22} color={theme.text} />
            </Pressable>
          </View>

          <View style={styles.actionBar}>
            <Pressable style={styles.secondaryButton} onPress={selectAllRemoteFiles}>
              <Text style={styles.secondaryButtonText}>
                {selectedRemoteFileNames.size === filteredRemoteFiles.length && filteredRemoteFiles.length > 0
                  ? "Desmarcar todos"
                  : "Selecionar todos"}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.transferButton, (selectedRemoteFileNames.size === 0 || isTransferring) && styles.disabled]}
              disabled={selectedRemoteFileNames.size === 0 || isTransferring}
              onPress={executeTransfer}
            >
              {isTransferring ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <MaterialIcons name="swap-horiz" size={20} color="#fff" />
                  <Text style={styles.transferButtonText}>
                    Transferir ({selectedRemoteFileNames.size})
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          {loadingFiles ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={styles.emptyText}>Carregando arquivos do computador...</Text>
            </View>
          ) : (
            <FlatList
              data={filteredRemoteFiles}
              keyExtractor={(it) => it.name}
              contentContainerStyle={styles.listContainer}
              renderItem={({ item }) => {
                const isSelected = selectedRemoteFileNames.has(item.name);
                return (
                  <Pressable
                    style={[styles.fileItem, isSelected && styles.fileItemSelected]}
                    onPress={() => toggleRemoteFile(item.name)}
                  >
                    <MaterialIcons
                      name={isSelected ? "check-box" : "check-box-outline-blank"}
                      size={22}
                      color={isSelected ? theme.accent : theme.textDim}
                    />
                    <MaterialIcons
                      name={getFileIcon(item.extension)}
                      size={26}
                      color={isSelected ? theme.accent : theme.textDim}
                    />
                    <View style={styles.fileInfo}>
                      <Text style={[styles.fileName, isSelected && styles.fileNameSelected]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.fileMeta}>{formatBytes(item.size)}</Text>
                    </View>
                    <Pressable
                      style={styles.deleteButton}
                      onPress={(e) => {
                        e.stopPropagation();
                        deleteRemoteFile(item.name);
                      }}
                    >
                      <MaterialIcons name="delete-outline" size={20} color={theme.danger} />
                    </Pressable>
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <MaterialIcons name="folder-open" size={48} color={theme.border} />
                  <Text style={styles.emptyText}>Nenhum arquivo encontrado.</Text>
                  <Text style={styles.emptySub}>A pasta de destino do computador está vazia.</Text>
                </View>
              }
            />
          )}
        </View>
      )}

      {/* Active & Recent Transfers Panel */}
      {transfers.length > 0 && (
        <View style={styles.transfersCard}>
          <View style={styles.transfersHeader}>
            <Text style={styles.transfersTitle}>Fila de Transferências</Text>
            <Pressable onPress={() => setTransfers([])}>
              <Text style={styles.clearText}>Limpar</Text>
            </Pressable>
          </View>
          <FlatList
            data={transfers.slice(0, 3)}
            keyExtractor={(it) => it.id}
            renderItem={({ item }) => (
              <View style={styles.transferItem}>
                <View style={styles.transferInfoRow}>
                  <Text style={styles.transferName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.transferRoute}>{item.fromName} ➔ {item.toName}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(item.progress * 100)}%` },
                      item.status === "error" && { backgroundColor: theme.danger },
                      item.status === "done" && { backgroundColor: theme.success },
                    ]}
                  />
                </View>
                <View style={styles.transferStatusRow}>
                  <Text style={styles.transferStatusText}>
                    {item.status === "transferring"
                      ? `Transferindo... ${Math.round(item.progress * 100)}%`
                      : item.status === "done"
                      ? "Concluído ✅"
                      : item.status === "error"
                      ? `Falha: ${item.errorMessage ?? "Erro"}`
                      : "Aguardando"}
                  </Text>
                </View>
              </View>
            )}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg, padding: 16, gap: 12 },
  contentFlex: { flex: 1, gap: 10 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: "700" },
  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  routeLabel: { color: theme.textDim, fontSize: 13, width: 60, fontWeight: "600" },
  chipGroup: { flexDirection: "row", flexWrap: "wrap", gap: 6, flex: 1 },
  chip: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: theme.border,
  },
  chipActive: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  chipText: { color: theme.text, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  destPreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  destPreviewText: { color: theme.textDim, fontSize: 12, flex: 1 },
  actionBar: { flexDirection: "row", gap: 10 },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: theme.accentDim,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actionButtonText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  secondaryButton: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  secondaryButtonText: { color: theme.text, fontSize: 13, fontWeight: "600" },
  transferButton: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  transferButtonText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  searchBarRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  searchInputWrapper: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: theme.border,
    height: 42,
  },
  searchInput: { flex: 1, color: theme.text, fontSize: 14 },
  iconButton: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  listContainer: { gap: 8, paddingBottom: 8 },
  fileItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  fileItemSelected: {
    backgroundColor: theme.surfaceAlt,
    borderColor: theme.accent,
  },
  fileInfo: { flex: 1, gap: 2 },
  fileName: { color: theme.text, fontSize: 14, fontWeight: "600" },
  fileNameSelected: { color: theme.accent },
  fileMeta: { color: theme.textDim, fontSize: 12 },
  deleteButton: { padding: 4 },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    gap: 8,
  },
  emptyText: { color: theme.text, fontSize: 15, fontWeight: "600" },
  emptySub: { color: theme.textDim, fontSize: 13, textAlign: "center" },
  transfersCard: {
    backgroundColor: theme.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
    maxHeight: 180,
  },
  transfersHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  transfersTitle: { color: theme.text, fontSize: 13, fontWeight: "700" },
  clearText: { color: theme.textDim, fontSize: 12 },
  transferItem: { gap: 4, paddingVertical: 4 },
  transferInfoRow: { flexDirection: "row", justifyContent: "space-between" },
  transferName: { color: theme.text, fontSize: 12, fontWeight: "600", flex: 1 },
  transferRoute: { color: theme.textDim, fontSize: 11 },
  progressTrack: {
    height: 4,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: { height: 4, backgroundColor: theme.accent },
  transferStatusRow: { flexDirection: "row", justifyContent: "flex-end" },
  transferStatusText: { color: theme.textDim, fontSize: 11 },
});
