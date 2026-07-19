import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ExactSeal } from "./exact-seal";
import { bodyFont, colors, displayFont, shadow } from "@/constants/app-theme";
import type { SavedPlace } from "@/lib/types";

export function PlaceCard({ place, onPress, compact = false }: { place: SavedPlace; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, compact ? styles.compact : styles.mapCard, pressed && styles.pressed]}
    >
      <View style={styles.topline}>
        <ExactSeal />
        <Ionicons name="arrow-forward" size={18} color={colors.espresso} />
      </View>
      <Text numberOfLines={1} style={[styles.name, compact && styles.compactName]}>{place.name}</Text>
      <Text numberOfLines={1} style={[styles.address, compact && styles.compactAddress]}>{place.formatted_address}</Text>
      <View style={[styles.dishes, compact && styles.compactDishes]}>
        {place.dishes.slice(0, 2).map((dish) => (
          <View key={dish.name} style={[styles.dishPill, compact && styles.compactDishPill]}>
            <Text numberOfLines={1} style={[styles.dishText, compact && styles.compactDishText]}>{dish.name}</Text>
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
    borderRadius: 20,
    borderWidth: 1,
  },
  mapCard: { alignSelf: "flex-start", height: 154, padding: 14, width: 278 },
  compact: { borderRadius: 22, minHeight: 164, padding: 17, width: "100%" },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  topline: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  name: { color: colors.ink, fontFamily: displayFont, fontSize: 22, fontWeight: "700", marginTop: 9 },
  compactName: { fontSize: 25, marginTop: 14 },
  address: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, marginTop: 2 },
  compactAddress: { fontSize: 13, marginTop: 4 },
  dishes: { flexDirection: "row", gap: 6, marginTop: 9 },
  compactDishes: { gap: 7, marginTop: 13 },
  dishPill: { backgroundColor: "#EEE4D5", borderRadius: 999, flexShrink: 1, paddingHorizontal: 8, paddingVertical: 4 },
  compactDishPill: { paddingHorizontal: 9, paddingVertical: 6 },
  dishText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 10, fontWeight: "600" },
  compactDishText: { fontSize: 11 },
});
