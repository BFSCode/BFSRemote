import React from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ConnectionProvider, useConnection } from "./src/ConnectionContext";
import { ConnectScreen } from "./src/screens/ConnectScreen";
import { MainTabs } from "./src/navigation/MainTabs";
import { theme } from "./src/theme";

const Root: React.FC = () => {
  const { connection, hydrated, info } = useConnection();

  if (!hydrated) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={theme.accent} size="large" />
        <Text style={styles.loadingText}>Carregando dispositivos...</Text>
      </View>
    );
  }

  const connected = connection !== null && info !== null;
  return connected ? <MainTabs /> : <ConnectScreen />;
};

export default function App() {
  return (
    <SafeAreaProvider>
      <ConnectionProvider>
        <StatusBar style="light" />
        <Root />
      </ConnectionProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: theme.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  loadingText: {
    color: theme.textDim,
    fontSize: 15,
  },
});
