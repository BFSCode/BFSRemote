import { CameraView, useCameraPermissions } from "expo-camera";
import React, { useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { theme } from "../theme";

type Props = {
  onScanned: (data: string) => void;
  onCancel: () => void;
};

export const QrScannerScreen: React.FC<Props> = ({ onScanned, onCancel }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain) {
      return;
    }

    requestPermission().catch(() => {
      setError("Não foi possível pedir acesso à câmera.");
    });
  }, [permission, requestPermission]);

  const handleScan = (data: string) => {
    if (handled.current) return;
    handled.current = true;
    onScanned(data);
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>Carregando câmera…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>
          Precisamos da câmera para ler o QR code de conexão.
        </Text>
        {permission.canAskAgain ? (
          <Pressable style={styles.button} onPress={requestPermission}>
            <Text style={styles.buttonText}>Permitir câmera</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.button} onPress={() => Linking.openSettings()}>
            <Text style={styles.buttonText}>Abrir ajustes</Text>
          </Pressable>
        )}
        <Pressable style={styles.buttonAlt} onPress={onCancel}>
          <Text style={styles.buttonAltText}>Voltar</Text>
        </Pressable>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => handleScan(data)}
      />
      <View style={styles.overlay}>
        <Text style={styles.hint}>Aponte para o QR code do agente</Text>
        <View style={styles.frame} />
        {error && <Text style={styles.error}>{error}</Text>}
        <Pressable style={styles.cancelButton} onPress={onCancel}>
          <Text style={styles.cancelText}>Cancelar</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#000" },
  center: {
    flex: 1,
    backgroundColor: theme.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  message: {
    color: theme.text,
    fontSize: 16,
    textAlign: "center",
    lineHeight: 22,
  },
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },
  hint: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  frame: {
    width: 240,
    height: 240,
    borderWidth: 3,
    borderColor: theme.accent,
    borderRadius: 20,
  },
  error: { color: theme.danger, fontSize: 14 },
  button: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 28,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  buttonAlt: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  buttonAltText: { color: theme.text, fontSize: 16, fontWeight: "600" },
  cancelButton: {
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 40,
    alignItems: "center",
  },
  cancelText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
