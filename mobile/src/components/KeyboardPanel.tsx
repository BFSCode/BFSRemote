/**
 * KeyboardPanel
 * A full hardware-style keyboard that sends keystrokes in real time to the
 * connected desktop agent.  Every key press triggers the corresponding API
 * call immediately – no "send" button required.
 *
 * Layout:
 *   Row 0  – Function / special row:  Esc  F1-F4  Tab  ⌫  ↵
 *   Row 1  – Numbers: 1 2 3 4 5 6 7 8 9 0
 *   Row 2  – QWERTY top
 *   Row 3  – ASDF mid
 *   Row 4  – ZXCV bottom
 *   Row 5  – Modifier row: Ctrl  Alt  ⌘/Win  Space  ⌥/Opt
 *   Row 6  – Shortcut row: Copy  Paste  ◀ ▲ ▼ ▶
 */
import React, { useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AgentClient } from "../api";
import { theme } from "../theme";

type Props = { client: AgentClient | null };

// ──────────────────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────────────────
type KeyDef = {
  label: string;
  /** secondary label (shown smaller below the main label) */
  sub?: string;
  key?: string;
  /** virtual key name used by the backend KeyTap endpoint */
  modifiers?: string[];
  /** how much horizontal space this key takes (default 1) */
  flex?: number;
  /** true for "action" style keys (Enter, Backspace, etc.) */
  accent?: boolean;
  /** true for modifier toggle keys */
  modifier?: boolean;
  onPress?: () => void;
};

// ──────────────────────────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────────────────────────
export const KeyboardPanel: React.FC<Props> = ({ client }) => {
  const [shift, setShift] = useState(false);
  // Active modifier keys (toggleable)
  const [ctrlOn, setCtrlOn] = useState(false);
  const [altOn, setAltOn] = useState(false);
  const [cmdOn, setCmdOn] = useState(false);

  // Build modifier list from active toggles
  const buildModifiers = (extra: string[] = []): string[] => {
    const mods: string[] = [...extra];
    if (ctrlOn) mods.push("ctrl");
    if (altOn) mods.push("alt");
    if (cmdOn) mods.push(Platform.OS === "ios" ? "cmd" : "ctrl");
    return mods;
  };

  const tap = (key: string, extraMods: string[] = []) => {
    const mods = buildModifiers(extraMods);
    client?.keyTap(key, mods).catch(() => {});
    // Auto-release one-shot modifiers after any key press
    if (ctrlOn) setCtrlOn(false);
    if (altOn) setAltOn(false);
    if (cmdOn) setCmdOn(false);
    if (shift) setShift(false);
  };

  const typeChar = (char: string) => {
    // For regular character input we use typeText which sends the Unicode char
    // directly, honoring shift via the character itself.
    client?.typeText(shift ? char.toUpperCase() : char).catch(() => {});
    if (shift) setShift(false);
  };

  // ── Row definitions ─────────────────────────────────────────────────────────
  const specialRow: KeyDef[] = [
    { label: "Esc", key: "escape", accent: true },
    { label: "Tab", key: "tab" },
    { label: "F1", key: "f1" },
    { label: "F2", key: "f2" },
    { label: "F3", key: "f3" },
    { label: "F4", key: "f4" },
    { label: "⌫", key: "backspace", accent: true },
    { label: "↵", key: "enter", accent: true },
  ];

  const numberRow = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  const qwertyRow = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"];
  const asdfRow   = ["a", "s", "d", "f", "g", "h", "j", "k", "l"];
  const zxcvRow   = ["z", "x", "c", "v", "b", "n", "m"];

  const modifierRow: KeyDef[] = [
    {
      label: "Ctrl",
      modifier: true,
      accent: ctrlOn,
      onPress: () => setCtrlOn((v) => !v),
    },
    {
      label: "Alt",
      modifier: true,
      accent: altOn,
      onPress: () => setAltOn((v) => !v),
    },
    {
      label: Platform.OS === "ios" ? "⌘ Cmd" : "⊞ Win",
      modifier: true,
      accent: cmdOn,
      onPress: () => setCmdOn((v) => !v),
    },
    {
      label: "Espaço",
      key: "space",
      flex: 2,
    },
    {
      label: Platform.OS === "ios" ? "⌥ Opt" : "AltGr",
      modifier: true,
      onPress: () => tap("alt"),
    },
    {
      label: shift ? "⇧ ON" : "⇧ Shift",
      modifier: true,
      accent: shift,
      onPress: () => setShift((v) => !v),
    },
  ];

  const shortcutRow: KeyDef[] = [
    {
      label: "Copy",
      sub: Platform.OS === "ios" ? "⌘C" : "^C",
      onPress: () => {
        const mod = Platform.OS === "ios" ? "cmd" : "ctrl";
        client?.keyTap("c", [mod]).catch(() => {});
      },
    },
    {
      label: "Paste",
      sub: Platform.OS === "ios" ? "⌘V" : "^V",
      onPress: () => {
        const mod = Platform.OS === "ios" ? "cmd" : "ctrl";
        client?.keyTap("v", [mod]).catch(() => {});
      },
    },
    {
      label: "Cut",
      sub: Platform.OS === "ios" ? "⌘X" : "^X",
      onPress: () => {
        const mod = Platform.OS === "ios" ? "cmd" : "ctrl";
        client?.keyTap("x", [mod]).catch(() => {});
      },
    },
    {
      label: "Undo",
      sub: Platform.OS === "ios" ? "⌘Z" : "^Z",
      onPress: () => {
        const mod = Platform.OS === "ios" ? "cmd" : "ctrl";
        client?.keyTap("z", [mod]).catch(() => {});
      },
    },
    { label: "◀", key: "left" },
    { label: "▲", key: "up" },
    { label: "▼", key: "down" },
    { label: "▶", key: "right" },
  ];

  // ── Render helpers ───────────────────────────────────────────────────────────
  const renderKey = (kd: KeyDef, index: number) => {
    const handlePress = kd.onPress
      ? kd.onPress
      : kd.key
      ? () => tap(kd.key!, kd.modifiers)
      : undefined;

    return (
      <Pressable
        key={index}
        style={({ pressed }) => [
          styles.key,
          kd.flex ? { flex: kd.flex } : {},
          kd.accent && styles.keyAccent,
          kd.modifier && styles.keyModifier,
          pressed && styles.keyPressed,
        ]}
        onPress={handlePress}
      >
        <Text
          style={[
            styles.keyLabel,
            kd.accent && styles.keyLabelAccent,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {kd.label}
        </Text>
        {kd.sub && (
          <Text style={styles.keySub} numberOfLines={1}>
            {kd.sub}
          </Text>
        )}
      </Pressable>
    );
  };

  const renderCharRow = (chars: string[]) => (
    <View style={styles.keyRow}>
      {chars.map((c, i) => (
        <Pressable
          key={i}
          style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
          onPress={() => typeChar(c)}
        >
          <Text style={styles.keyLabel} numberOfLines={1} adjustsFontSizeToFit>
            {shift ? c.toUpperCase() : c}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const renderKeyRow = (keys: KeyDef[]) => (
    <View style={styles.keyRow}>
      {keys.map((kd, i) => renderKey(kd, i))}
    </View>
  );

  // ── Active modifier indicator ────────────────────────────────────────────────
  const activeModifiers = [
    ctrlOn && "Ctrl",
    altOn && "Alt",
    cmdOn && (Platform.OS === "ios" ? "⌘" : "⊞"),
    shift && "⇧",
  ]
    .filter(Boolean)
    .join(" + ");

  return (
    <View style={styles.container}>
      {activeModifiers !== "" && (
        <View style={styles.modBadge}>
          <Text style={styles.modBadgeText}>Modificadores ativos: {activeModifiers}</Text>
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
      >
        {/* Special / function row */}
        {renderKeyRow(specialRow)}

        {/* Number row */}
        {renderCharRow(numberRow)}

        {/* QWERTY rows */}
        {renderCharRow(qwertyRow)}
        {renderCharRow(asdfRow)}
        {renderCharRow(zxcvRow)}

        {/* Modifier row */}
        {renderKeyRow(modifierRow)}

        {/* Shortcut row */}
        {renderKeyRow(shortcutRow)}
      </ScrollView>
    </View>
  );
};

// ──────────────────────────────────────────────────────────────────────────────
// Styles
// ──────────────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    paddingVertical: 10,
    paddingHorizontal: 6,
    gap: 4,
    maxHeight: 340,
  },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: 4 },
  keyRow: {
    flexDirection: "row",
    gap: 4,
  },
  key: {
    flex: 1,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.border,
    minHeight: 40,
  },
  keyAccent: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  keyModifier: {
    backgroundColor: theme.accentDim,
    borderColor: theme.border,
  },
  keyPressed: {
    opacity: 0.55,
    transform: [{ scale: 0.94 }],
  },
  keyLabel: {
    color: theme.text,
    fontSize: 13,
    fontWeight: "600",
  },
  keyLabelAccent: {
    color: "#fff",
  },
  keySub: {
    color: theme.textDim,
    fontSize: 9,
    marginTop: 1,
  },
  modBadge: {
    backgroundColor: theme.accentDim,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "center",
  },
  modBadgeText: {
    color: theme.accent,
    fontSize: 12,
    fontWeight: "700",
  },
});
