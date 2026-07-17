import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ExactSeal } from "./exact-seal";
import { bodyFont, colors, displayFont, shadow } from "@/constants/app-theme";
import type { SavedPlace } from "@/lib/types";

export function PlaceCard({ place, onPress, compact = false }: { place: SavedPlace; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, compact && styles.compact, pressed && styles.pressed]}>
      <View style={styles.topline}>
        <ExactSeal />
        <Ionicons name="arrow-forward" size={18} color={colors.espresso} />
      </View>
      <Text numberOfLines={1} style={styles.name}>{place.name}</Text>
      <Text numberOfLines={1} style={styles.address}>{place.formatted_address}</Text>
      <View style={styles.dishes}>
        {place.dishes.slice(0, 2).map((dish) => (
          <View key={dish.name} style={styles.dishPill}>
            <Text numberOfLines={1} style={styles.dishText}>{dish.name}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    ...shadow,
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: 22,
    borderWidth: 1,
    minHeight: 176,
    padding: 17,
    width: 310,
  },
  compact: { minHeight: 164, width: "100%" },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  topline: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  name: { color: colors.ink, fontFamily: displayFont, fontSize: 25, fontWeight: "700", marginTop: 14 },
  address: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, marginTop: 4 },
  dishes: { flexDirection: "row", gap: 7, marginTop: 13 },
  dishPill: { backgroundColor: "#EEE4D5", borderRadius: 999, flexShrink: 1, paddingHorizontal: 9, paddingVertical: 6 },
  dishText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "600" },
});
