import * as Updates from "expo-updates";
import * as DocumentPicker from "expo-document-picker";
import React, { useEffect, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useConnection } from "../ConnectionContext";
import { platformLabel, savedDeviceLabel } from "../deviceLabels";
import { theme } from "../theme";

export const SettingsScreen: React.FC = () => {
  const {
    client,
    connection,
    currentDevice,
    disconnect,
    info,
    refreshInfo,
    renameSavedDevice,
  } = useConnection();
  const [dir, setDir] = useState("");
  const [nickname, setNickname] = useState("");
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [updatingHost, setUpdatingHost] = useState(false);
  const [hostUpdateStatus, setHostUpdateStatus] = useState<string | null>(null);

  useEffect(() => {
    setDir(info?.uploadDir ?? "");
  }, [info?.uploadDir]);

  useEffect(() => {
    setNickname(currentDevice?.alias ?? "");
  }, [currentDevice?.alias]);

  const save = async () => {
    if (!client || !dir.trim()) return;
    try {
      await client.setUploadDir(dir.trim());
      await refreshInfo();
      Alert.alert("Salvo", "Pasta de destino atualizada.");
    } catch (e) {
      Alert.alert(
        "Erro",
        e instanceof Error ? e.message : "Não foi possível salvar."
      );
    }
  };

  const saveNickname = async () => {
    if (!currentDevice) return;

    try {
      await renameSavedDevice(currentDevice.id, nickname);
      Alert.alert("Salvo", "Nome do dispositivo atualizado no celular.");
    } catch (e) {
      Alert.alert(
        "Erro",
        e instanceof Error ? e.message : "Não foi possível salvar o nome."
      );
    }
  };

  const updateApp = async () => {
    if (__DEV__) {
      Alert.alert(
        "Atualização indisponível",
        "Use uma build preview ou produção para receber atualizações OTA."
      );
      return;
    }

    if (!Updates.isEnabled) {
      Alert.alert(
        "Atualização indisponível",
        "Esta build não está com atualização OTA habilitada."
      );
      return;
    }

    setUpdatingApp(true);
    setUpdateStatus("Verificando atualizações...");
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setUpdateStatus("Você já está na versão mais recente.");
        Alert.alert("Sem atualização", "Este app já está atualizado.");
        return;
      }

      setUpdateStatus("Baixando atualização...");
      await Updates.fetchUpdateAsync();
      setUpdateStatus("Atualização pronta. Reiniciando o app...");
      await Updates.reloadAsync();
    } catch (e) {
      setUpdateStatus(null);
      const msg = e instanceof Error ? e.message : "Não foi possível atualizar o app.";
      // The most common failure on Android Preview builds is a runtime version
      // mismatch between the installed APK and the update bundle.  Surface a
      // clear explanation so the user knows they need a new native build.
      const isRuntimeMismatch =
        msg.includes("runtimeVersion") ||
        msg.includes("runtime version") ||
        msg.includes("incompatible");
      Alert.alert(
        "Erro ao atualizar",
        isRuntimeMismatch
          ? `Incompatibilidade de versão nativa: a atualização OTA requer uma nova build nativa (APK/AAB). Gere uma nova build preview e instale-a.\n\nDetalhe técnico: ${msg}`
          : msg
      );
    } finally {
      setUpdatingApp(false);
    }
  };

  const updateHost = async () => {
    if (!client) {
      Alert.alert("Sem conexão", "Conecte-se ao host antes de atualizar.");
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/zip",
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setUpdatingHost(true);
      setHostUpdateStatus("Enviando pacote de atualização...");

      const response = await client.uploadHostUpdate(asset.uri, asset.name ?? "update.zip");
      setHostUpdateStatus(response.message ?? "Atualização enviada! O host será reiniciado.");
      Alert.alert(
        "Atualização iniciada",
        "O host recebeu o pacote e será reiniciado em instantes. Reconecte após alguns segundos."
      );
    } catch (e) {
      setHostUpdateStatus(null);
      Alert.alert(
        "Erro ao atualizar host",
        e instanceof Error ? e.message : "Não foi possível enviar o pacote."
      );
    } finally {
      setUpdatingHost(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Conexão</Text>
        <Row
          label="Máquina"
          value={currentDevice ? savedDeviceLabel(currentDevice) : info?.name ?? "—"}
        />
        <Row label="Sistema" value={info ? platformLabel(info.platform) : "—"} />
        <Row label="Versão" value={info?.version ?? "—"} />
        <Row
          label="Endereço"
          value={connection ? `${connection.host}:${connection.port}` : "—"}
        />
        {currentDevice?.alias && <Row label="Nome original" value={currentDevice.name} />}
        <Text style={styles.help}>
          Este pareamento fica salvo no celular para você reconectar sem ler o QR novamente.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Nome no celular</Text>
        <Text style={styles.help}>
          Use um apelido para diferenciar melhor seus computadores salvos.
        </Text>
        <TextInput
          style={styles.input}
          placeholder={info?.name ?? "Mac do escritorio"}
          placeholderTextColor={theme.textDim}
          value={nickname}
          onChangeText={setNickname}
        />
        <Pressable style={styles.saveButton} onPress={saveNickname}>
          <Text style={styles.saveText}>Salvar nome</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Pasta de destino dos arquivos</Text>
        <Text style={styles.help}>
          Caminho absoluto na máquina onde os arquivos enviados serão salvos.
        </Text>
        <TextInput
          style={styles.input}
          placeholder="/Users/voce/Downloads ou C:\\Users\\voce\\Downloads"
          placeholderTextColor={theme.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          value={dir}
          onChangeText={setDir}
        />
        <Pressable style={styles.saveButton} onPress={save}>
          <Text style={styles.saveText}>Salvar pasta</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Atualização do app</Text>
        <Text style={styles.help}>
          Se o update OTA não entrou sozinho, toque aqui para o app verificar, baixar e aplicar a versão mais recente do canal atual.
        </Text>
        {updateStatus && <Text style={styles.updateStatus}>{updateStatus}</Text>}
        <Pressable
          style={[styles.saveButton, updatingApp && styles.buttonDisabled]}
          onPress={updateApp}
          disabled={updatingApp}
        >
          {updatingApp ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveText}>Atualizar app agora</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Atualizar Host (Mac/Windows)</Text>
        <Text style={styles.help}>
          Compile o host para o sistema alvo, compacte os binários em um arquivo .zip e selecione-o aqui. O app enviará o pacote via rede local e o host se reiniciará automaticamente.
        </Text>
        {hostUpdateStatus && <Text style={styles.updateStatus}>{hostUpdateStatus}</Text>}
        <Pressable
          style={[styles.hostUpdateButton, updatingHost && styles.buttonDisabled]}
          onPress={updateHost}
          disabled={updatingHost}
        >
          {updatingHost ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveText}>📦  Selecionar .zip e enviar</Text>
          )}
        </Pressable>
      </View>

      <Pressable style={styles.disconnectButton} onPress={disconnect}>
        <Text style={styles.disconnectText}>Desconectar e escolher outro</Text>
      </Pressable>
    </ScrollView>
  );
};

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Text style={styles.rowValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 16, gap: 16 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  cardTitle: { color: theme.text, fontSize: 18, fontWeight: "700" },
  help: { color: theme.textDim, fontSize: 13 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  rowLabel: { color: theme.textDim, fontSize: 14 },
  rowValue: { color: theme.text, fontSize: 14, fontWeight: "600" },
  input: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.border,
  },
  saveButton: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  hostUpdateButton: {
    backgroundColor: "#5B4FE8",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.6 },
  saveText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  updateStatus: { color: theme.accent, fontSize: 13, marginTop: 4 },
  disconnectButton: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.danger,
  },
  disconnectText: { color: theme.danger, fontSize: 16, fontWeight: "700" },
});
