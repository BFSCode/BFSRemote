import * as Updates from "expo-updates";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useConnection } from "../ConnectionContext";
import { platformLabel, savedDeviceLabel } from "../deviceLabels";
import { scanSubnet } from "../discovery";
import { parseConnectionQr } from "../qr";
import { QrScannerScreen } from "./QrScannerScreen";
import type { DiscoveredAgent, SavedDevice } from "../types";
import { theme } from "../theme";

const DEFAULT_PORT = "8787";
type ConnectScreenMode = "devices" | "methods" | "string" | "manual" | "discover";
type ConnectionMethod = "string" | "manual" | "discover";

export const ConnectScreen: React.FC = () => {
  const { connect, connecting, error, forgetSavedDevice, savedDevices } =
    useConnection();
  const hasSavedDevices = savedDevices.length > 0;
  const [host, setHost] = useState("");
  const [port, setPort] = useState(DEFAULT_PORT);
  const [token, setToken] = useState("");
  const [subnet, setSubnet] = useState("");
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<DiscoveredAgent[]>([]);
  const [showScanner, setShowScanner] = useState(false);
  const [connStr, setConnStr] = useState("");
  const [updatingApp, setUpdatingApp] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [screen, setScreen] = useState<ConnectScreenMode>(
    hasSavedDevices ? "devices" : "methods"
  );

  useEffect(() => {
    if (!hasSavedDevices && screen === "devices") {
      setScreen("methods");
    }
  }, [hasSavedDevices, screen]);

  const handleConnect = async () => {
    const portNum = parseInt(port, 10);
    if (!host || Number.isNaN(portNum)) {
      Alert.alert("Dados inválidos", "Informe host e porta válidos.");
      return;
    }
    const result = await connect({ host: host.trim(), port: portNum, token });
    if (!result.ok) {
      Alert.alert("Erro", result.error);
    }
  };

  const handleSavedDeviceConnect = async (device: SavedDevice) => {
    const result = await connect(device.connection);
    if (!result.ok) {
      Alert.alert("Erro", result.error);
    }
  };

  const handleConnString = async () => {
    const parsed = parseConnectionQr(connStr);
    if (!parsed) {
      Alert.alert(
        "Connection string inválida",
        "Cole a string mostrada pelo agente (bfsremote://...)."
      );
      return;
    }
    setHost(parsed.host);
    setPort(String(parsed.port));
    setToken(parsed.token);
    const result = await connect(parsed);
    if (!result.ok) {
      Alert.alert("Erro", result.error);
    }
  };

  const handleQrScanned = async (data: string) => {
    setShowScanner(false);
    const parsed = parseConnectionQr(data);
    if (!parsed) {
      Alert.alert("QR inválido", "Este QR code não é de conexão do BFS Remote.");
      return;
    }
    setHost(parsed.host);
    setPort(String(parsed.port));
    setToken(parsed.token);
    const result = await connect(parsed);
    if (!result.ok) {
      Alert.alert("Erro", result.error);
    }
  };

  const subnetBaseFromHost = (value: string): string | null => {
    const parts = value.trim().split(".");
    if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) {
      return null;
    }

    return parts.slice(0, 3).join(".");
  };

  const handleScan = async () => {
    const base = (subnet.trim() || subnetBaseFromHost(host) || "").replace(
      /\.$/,
      ""
    );
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(base)) {
      Alert.alert(
        "Sub-rede inválida",
        "Use o formato 192.168.0 (sem o último número)."
      );
      return;
    }
    setScanning(true);
    setFound([]);
    try {
      const portNum = parseInt(port, 10) || 8787;
      await scanSubnet(base, portNum, (agent) =>
        setFound((prev) => [...prev, agent])
      );
    } finally {
      setScanning(false);
    }
  };

  const openMethods = () => {
    setScreen("methods");
  };

  const openMethod = (method: ConnectionMethod) => {
    setScreen(method);
  };

  const backToMethods = () => {
    setScreen("methods");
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
      Alert.alert(
        "Erro",
        e instanceof Error ? e.message : "Não foi possível atualizar o app."
      );
    } finally {
      setUpdatingApp(false);
    }
  };

  const renderMethodsIntro = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Como deseja conectar?</Text>
      <Text style={styles.label}>
        Use QR code no primeiro pareamento ou escolha uma opção abaixo para colar a string, informar os dados manualmente ou descobrir o IP da máquina.
      </Text>
    </View>
  );

  const renderConnectionStringCard = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Connection string</Text>
      <Text style={styles.label}>
        Cole a string mostrada pelo agente. Esse caminho é ótimo para emulador e também funciona no app instalado.
      </Text>
      <TextInput
        style={styles.input}
        placeholder="bfsremote://token@192.168.0.10:8787"
        placeholderTextColor={theme.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        value={connStr}
        onChangeText={setConnStr}
      />
      <Pressable
        style={[styles.button, connecting && styles.buttonDisabled]}
        disabled={connecting}
        onPress={handleConnString}
      >
        {connecting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Conectar pela string</Text>
        )}
      </Pressable>
    </View>
  );

  const renderManualCard = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Input manual</Text>
      <Text style={styles.label}>Host (IP)</Text>
      <TextInput
        style={styles.input}
        placeholder="192.168.0.10"
        placeholderTextColor={theme.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        value={host}
        onChangeText={setHost}
      />

      <Text style={styles.label}>Porta</Text>
      <TextInput
        style={styles.input}
        placeholder={DEFAULT_PORT}
        placeholderTextColor={theme.textDim}
        keyboardType="number-pad"
        value={port}
        onChangeText={setPort}
      />

      <Text style={styles.label}>Token</Text>
      <TextInput
        style={styles.input}
        placeholder="token do agente"
        placeholderTextColor={theme.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        value={token}
        onChangeText={setToken}
      />

      <Pressable
        style={[styles.button, connecting && styles.buttonDisabled]}
        disabled={connecting}
        onPress={handleConnect}
      >
        {connecting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Conectar</Text>
        )}
      </Pressable>
    </View>
  );

  const renderDiscoverCard = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Descobrir IP</Text>
      <Text style={styles.label}>
        Informe a sub-rede ou deixe vazio para usar a mesma faixa do IP já preenchido. Ao tocar em um resultado, eu preencho os campos do input manual.
      </Text>

      <Text style={styles.label}>Sub-rede</Text>
      <TextInput
        style={styles.input}
        placeholder="192.168.0"
        placeholderTextColor={theme.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        value={subnet}
        onChangeText={setSubnet}
      />

      <Text style={styles.label}>Porta</Text>
      <TextInput
        style={styles.input}
        placeholder={DEFAULT_PORT}
        placeholderTextColor={theme.textDim}
        keyboardType="number-pad"
        value={port}
        onChangeText={setPort}
      />

      <Pressable
        style={[styles.buttonAlt, scanning && styles.buttonDisabled]}
        disabled={scanning}
        onPress={handleScan}
      >
        {scanning ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          <Text style={styles.buttonAltText}>Escanear rede</Text>
        )}
      </Pressable>

      {found.map((agent) => (
        <Pressable
          key={`${agent.host}:${agent.port}`}
          style={styles.foundItem}
          onPress={() => {
            setHost(agent.host);
            setPort(String(agent.port));
            setScreen("manual");
          }}
        >
          <Text style={styles.foundName}>
            {agent.name} ({platformLabel(agent.platform)})
          </Text>
          <Text style={styles.foundHost}>
            {agent.host}:{agent.port}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const renderSavedDevices = () => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Escolha o dispositivo</Text>
      <Text style={styles.label}>
        Os dispositivos pareados ficam salvos aqui. Toque em um deles para escolher qual computador você quer controlar agora.
      </Text>

      {savedDevices.map((device) => (
        <View key={device.id} style={styles.savedItem}>
          <View style={styles.savedItemBody}>
            <Text style={styles.foundName}>
              {savedDeviceLabel(device)} ({platformLabel(device.platform)})
            </Text>
            <Text style={styles.foundHost}>
              {device.connection.host}:{device.connection.port}
            </Text>
            {device.alias && (
              <Text style={styles.savedMachineName}>{device.name}</Text>
            )}
          </View>

          <View style={styles.savedActions}>
            <Pressable
              style={styles.savedConnectButton}
              onPress={() => handleSavedDeviceConnect(device)}
            >
              <Text style={styles.savedConnectText}>Controlar</Text>
            </Pressable>
            <Pressable
              style={styles.savedForgetButton}
              onPress={() => forgetSavedDevice(device.id)}
            >
              <Text style={styles.savedForgetText}>Esquecer</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <View style={styles.updateSection}>
        <Text style={styles.updateTitle}>Atualização do app</Text>
        <Text style={styles.label}>
          Se o OTA ainda não entrou sozinho, toque aqui para buscar e aplicar a versão mais recente do canal atual.
        </Text>
        {updateStatus && <Text style={styles.updateStatus}>{updateStatus}</Text>}
        <Pressable
          style={[styles.savedUpdateButton, updatingApp && styles.buttonDisabled]}
          onPress={updateApp}
          disabled={updatingApp}
        >
          {updatingApp ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.savedUpdateText}>Atualizar app agora</Text>
          )}
        </Pressable>
      </View>
    </View>
  );

  const renderMethodsGrid = () => {
    const actions = [
      {
        key: "qr",
        title: "QR code",
        subtitle: "Abrir câmera",
        icon: "qr-code-outline" as const,
        onPress: () => setShowScanner(true),
      },
      {
        key: "string",
        title: "String",
        subtitle: "Colar bfsremote://",
        icon: "link-outline" as const,
        onPress: () => openMethod("string"),
      },
      {
        key: "manual",
        title: "Input manual",
        subtitle: "IP, porta e token",
        icon: "keypad-outline" as const,
        onPress: () => openMethod("manual"),
      },
      {
        key: "discover",
        title: "Descobrir IP",
        subtitle: "Escanear rede",
        icon: "search-outline" as const,
        onPress: () => openMethod("discover"),
      },
    ];

    return (
      <View style={styles.grid}>
        {actions.map((action) => {
          return (
            <Pressable
              key={action.key}
              style={styles.gridButton}
              onPress={action.onPress}
            >
              <View style={styles.gridIconWrap}>
                <Ionicons
                  name={action.icon}
                  size={26}
                  color={theme.accent}
                />
              </View>
              <Text style={styles.gridButtonTitle}>{action.title}</Text>
              <Text style={styles.gridButtonSubtitle}>{action.subtitle}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  };

  const renderMethodScreen = () => {
    if (screen === "string") {
      return renderConnectionStringCard();
    }

    if (screen === "manual") {
      return renderManualCard();
    }

    if (screen === "discover") {
      return renderDiscoverCard();
    }

    return renderMethodsIntro();
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.hero}>
            <Text style={styles.title}>BFS Remote</Text>
            <Text style={styles.subtitle}>
              {hasSavedDevices && screen === "devices"
                ? "Escolha qual dispositivo você quer controlar."
                : "Conecte-se ao seu Mac ou Windows pela rede local."}
            </Text>
          </View>

          {error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {screen === "devices" && hasSavedDevices ? (
            <>
              {renderSavedDevices()}

              <Pressable style={styles.launchPadButton} onPress={openMethods}>
                <View style={styles.launchPadIconWrap}>
                  <Ionicons name="apps-outline" size={22} color="#fff" />
                </View>
                <View style={styles.launchPadTextWrap}>
                  <Text style={styles.launchPadTitle}>Conectar outro dispositivo</Text>
                  <Text style={styles.launchPadSubtitle}>
                    Abrir a grade com QR code, string, input manual e descobrir IP.
                  </Text>
                </View>
              </Pressable>
            </>
          ) : (
            <>
              {(hasSavedDevices || screen !== "methods") && (
                <Pressable
                  style={styles.backButton}
                  onPress={screen === "methods" && hasSavedDevices ? () => setScreen("devices") : backToMethods}
                >
                  <Ionicons name="arrow-back-outline" size={18} color={theme.text} />
                  <Text style={styles.backButtonText}>
                    {screen === "methods" && hasSavedDevices
                      ? "Voltar aos dispositivos"
                      : "Voltar para os métodos"}
                  </Text>
                </Pressable>
              )}

              {screen === "methods" ? renderMethodsGrid() : renderMethodScreen()}
              {screen === "methods" && renderMethodsIntro()}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        visible={showScanner}
        onRequestClose={() => setShowScanner(false)}
      >
        <QrScannerScreen
          onScanned={handleQrScanned}
          onCancel={() => setShowScanner(false)}
        />
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  flex: { flex: 1, backgroundColor: theme.bg },
  container: { padding: 20, paddingTop: 20, gap: 16 },
  hero: { gap: 8 },
  title: { color: theme.text, fontSize: 32, fontWeight: "800" },
  subtitle: { color: theme.textDim, fontSize: 15, lineHeight: 22 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 8,
  },
  errorBanner: {
    backgroundColor: "rgba(255, 93, 93, 0.12)",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 93, 93, 0.35)",
  },
  errorBannerText: {
    color: theme.danger,
    fontSize: 14,
    lineHeight: 20,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 4,
  },
  label: { color: theme.textDim, fontSize: 13, marginTop: 4 },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  backButtonText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: "600",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  gridButton: {
    width: "48%",
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 10,
  },
  gridIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  gridButtonTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: "700",
  },
  gridButtonSubtitle: {
    color: theme.textDim,
    fontSize: 13,
    lineHeight: 18,
  },
  input: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.text,
    fontSize: 16,
    borderWidth: 1,
    borderColor: theme.border,
  },
  button: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 12,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  buttonAlt: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: theme.accentDim,
  },
  buttonAltText: { color: theme.accent, fontSize: 16, fontWeight: "700" },
  foundItem: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: theme.border,
  },
  savedItem: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 12,
  },
  savedItemBody: {
    gap: 4,
  },
  savedMachineName: {
    color: theme.textDim,
    fontSize: 12,
  },
  updateSection: {
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    gap: 8,
  },
  updateTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: "700",
  },
  launchPadButton: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  launchPadIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  launchPadTextWrap: {
    flex: 1,
    gap: 4,
  },
  launchPadTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: "700",
  },
  launchPadSubtitle: {
    color: theme.textDim,
    fontSize: 13,
    lineHeight: 18,
  },
  savedActions: {
    flexDirection: "row",
    gap: 10,
  },
  savedConnectButton: {
    flex: 1,
    backgroundColor: theme.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  savedConnectText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  savedForgetButton: {
    flex: 1,
    backgroundColor: theme.surface,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  savedForgetText: { color: theme.text, fontSize: 14, fontWeight: "700" },
  savedUpdateButton: {
    backgroundColor: theme.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  savedUpdateText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  updateStatus: { color: theme.accent, fontSize: 13 },
  foundName: { color: theme.text, fontSize: 15, fontWeight: "600" },
  foundHost: { color: theme.textDim, fontSize: 13 },
});
