import React, { useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useConnection } from "../ConnectionContext";
import type { VolumeState } from "../types";
import { theme } from "../theme";

const VOLUME_STEP = 5;

export const ControlsScreen: React.FC = () => {
  const { client } = useConnection();
  const [vol, setVol] = useState<VolumeState | null>(null);
  const [text, setText] = useState("");

  const load = async () => {
    if (!client) return;
    try {
      setVol(await client.getVolume());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const changeVolume = async (delta: number) => {
    if (!client || !vol) return;
    const next = Math.max(0, Math.min(100, vol.volume + delta));
    try {
      setVol(await client.setVolume(next));
    } catch {
      // ignore
    }
  };

  const mute = async () => {
    if (!client) return;
    try {
      setVol(await client.toggleMute());
    } catch {
      // ignore
    }
  };

  const sendText = async () => {
    if (!client || !text) return;
    try {
      await client.typeText(text);
      setText("");
    } catch {
      // ignore
    }
  };

  const tapKey = (key: string, modifiers: string[] = []) => {
    client?.keyTap(key, modifiers).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Volume</Text>
        <Text style={styles.volValue}>
          {vol ? `${vol.muted ? "Mudo" : `${vol.volume}%`}` : "—"}
        </Text>
        <View style={styles.row}>
          <Pressable
            style={styles.volButton}
            onPress={() => changeVolume(-VOLUME_STEP)}
          >
            <Text style={styles.volButtonText}>−</Text>
          </Pressable>
          <Pressable style={styles.muteButton} onPress={mute}>
            <Text style={styles.muteText}>{vol?.muted ? "Ativar" : "Mudo"}</Text>
          </Pressable>
          <Pressable
            style={styles.volButton}
            onPress={() => changeVolume(VOLUME_STEP)}
          >
            <Text style={styles.volButtonText}>+</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Teclado</Text>
        <TextInput
          style={styles.input}
          placeholder="Digite e envie para a máquina"
          placeholderTextColor={theme.textDim}
          value={text}
          onChangeText={setText}
          onSubmitEditing={sendText}
          returnKeyType="send"
        />
        <Pressable style={styles.sendButton} onPress={sendText}>
          <Text style={styles.sendText}>Enviar texto</Text>
        </Pressable>

        <View style={styles.keyRow}>
          <KeyButton label="Enter" onPress={() => tapKey("enter")} />
          <KeyButton label="Apagar" onPress={() => tapKey("backspace")} />
          <KeyButton label="Tab" onPress={() => tapKey("tab")} />
          <KeyButton label="Esc" onPress={() => tapKey("escape")} />
        </View>
        <View style={styles.keyRow}>
          <KeyButton label="◀" onPress={() => tapKey("left")} />
          <KeyButton label="▲" onPress={() => tapKey("up")} />
          <KeyButton label="▼" onPress={() => tapKey("down")} />
          <KeyButton label="▶" onPress={() => tapKey("right")} />
        </View>
      </View>
    </View>
  );
};

const KeyButton: React.FC<{ label: string; onPress: () => void }> = ({
  label,
  onPress,
}) => (
  <Pressable style={styles.keyButton} onPress={onPress}>
    <Text style={styles.keyText} numberOfLines={1} adjustsFontSizeToFit>
      {label}
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg, padding: 16, gap: 16 },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 12,
  },
  cardTitle: { color: theme.text, fontSize: 18, fontWeight: "700" },
  volValue: {
    color: theme.accent,
    fontSize: 36,
    fontWeight: "800",
    textAlign: "center",
  },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  volButton: {
    flex: 1,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  volButtonText: { color: theme.text, fontSize: 28, fontWeight: "800" },
  muteButton: {
    flex: 1,
    backgroundColor: theme.accentDim,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: "center",
  },
  muteText: { color: theme.text, fontSize: 16, fontWeight: "700" },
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
  sendButton: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  sendText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  keyRow: { flexDirection: "row", gap: 8 },
  keyButton: {
    flex: 1,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.border,
  },
  keyText: { color: theme.text, fontSize: 15, fontWeight: "600" },
});
