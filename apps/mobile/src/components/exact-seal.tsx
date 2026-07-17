import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { bodyFont, colors } from "@/constants/app-theme";

export function ExactSeal({ confidence }: { confidence?: number }) {
  return (
    <View style={styles.seal}>
      <Ionicons name="navigate" size={13} color={colors.espresso} />
      <Text style={styles.label}>
        EXACT PLACE{confidence ? ` · ${Math.round(confidence * 100)}%` : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  seal: {
    alignSelf: "flex-start",
    alignItems: "center",
    backgroundColor: colors.saffron,
    borderColor: colors.espresso,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  label: {
    color: colors.espresso,
    fontFamily: bodyFont,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
});
