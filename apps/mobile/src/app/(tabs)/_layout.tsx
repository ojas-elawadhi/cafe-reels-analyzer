import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";

import { bodyFont, colors } from "@/constants/app-theme";

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.tomato,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.paper, borderTopColor: colors.line, height: 72, paddingBottom: 10, paddingTop: 8 },
        tabBarLabelStyle: { fontFamily: bodyFont, fontSize: 11, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Food map", tabBarIcon: ({ color, size }) => <Ionicons name="map" color={color} size={size} /> }} />
      <Tabs.Screen name="saved" options={{ title: "Saved", tabBarIcon: ({ color, size }) => <Ionicons name="bookmark" color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Settings", tabBarIcon: ({ color, size }) => <Ionicons name="options" color={color} size={size} /> }} />
    </Tabs>
  );
}
