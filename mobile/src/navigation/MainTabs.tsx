import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useConnection } from "../ConnectionContext";
import { platformLabel, savedDeviceLabel } from "../deviceLabels";
import { TrackpadScreen } from "../screens/TrackpadScreen";
import { ControlsScreen } from "../screens/ControlsScreen";
import { FilesScreen } from "../screens/FilesScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { theme } from "../theme";
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

type Tab = "trackpad" | "controls" | "files" | "settings";

const TABS: { key: Tab; label: string }[] = [
  { key: "trackpad", label: "Mouse" },
  { key: "controls", label: "Controles" },
  { key: "files", label: "Arquivos" },
  { key: "settings", label: "Ajustes" },
];

export const MainTabs: React.FC = () => {
  const { currentDevice, info, disconnect } = useConnection();
  const [tab, setTab] = useState<Tab>("trackpad");

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>BFS Remote</Text>
          <Text style={styles.headerSub}>
            {info
              ? `${currentDevice ? savedDeviceLabel(currentDevice) : info.name} • ${platformLabel(info.platform)}`
              : ""}
          </Text>
        </View>
        <View style={styles.headerButton}>
          <Pressable onPress={disconnect}>
            <MaterialIcons name="logout" size={24} color="white" />
          </Pressable>
        </View>
      </View>

      <View style={styles.content}>
        {tab === "trackpad" && <TrackpadScreen />}
        {tab === "controls" && <ControlsScreen />}
        {tab === "files" && <FilesScreen />}
        {tab === "settings" && <SettingsScreen />}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            style={styles.tab}
            onPress={() => setTab(t.key)}
          >
            <Text
              style={[styles.tabLabel, tab === t.key && styles.tabLabelActive]}
            >
              {t.label}
            </Text>
            {tab === t.key && <View style={styles.activeBar} />}
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    display: "flex",
    flexDirection: "row"
  },
  headerTitle: { color: theme.text, fontSize: 20, fontWeight: "800" },
  headerSub: { color: theme.textDim, fontSize: 13 },
  headerButton: { 
    display: "flex", 
    flex: 1, 
    alignItems: "flex-end", 
    justifyContent: "center", 
    backgroundColor: "#f000" 
  },
  content: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: theme.border,
    backgroundColor: theme.surface,
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: "center" },
  tabLabel: { color: theme.textDim, fontSize: 13, fontWeight: "600" },
  tabLabelActive: { color: theme.accent },
  activeBar: {
    marginTop: 4,
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.accent,
  },
});
