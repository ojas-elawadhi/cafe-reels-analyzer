import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ShareListener } from "@/components/share-listener";
import { colors } from "@/constants/app-theme";

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <View style={styles.fill}>
            <StatusBar style="dark" />
            <ShareListener />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.cream } }} />
          </View>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
