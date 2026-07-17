import { Pressable, StyleSheet, Text, View } from "react-native";

import { bodyFont, colors } from "@/constants/app-theme";
import type { SavedPlace } from "@/lib/types";

type Props = { places: SavedPlace[]; selectedId?: string; onSelect: (place: SavedPlace) => void; showUserLocation?: boolean };

export function FoodMap({ places, selectedId, onSelect }: Props) {
  return (
    <View style={styles.map}>
      <View style={styles.roadOne} />
      <View style={styles.roadTwo} />
      <Text style={styles.label}>MUMBAI</Text>
      {places.map((place, index) => (
        <Pressable
          key={place.google_place_id}
          onPress={() => onSelect(place)}
          style={[styles.pin, { left: `${25 + index * 22}%`, top: `${28 + (index % 2) * 25}%` }, selectedId === place.id && styles.pinSelected]}
        >
          <View style={styles.dot} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { backgroundColor: "#DDD4C4", bottom: 0, left: 0, overflow: "hidden", position: "absolute", right: 0, top: 0 },
  roadOne: { backgroundColor: colors.paper, height: 35, left: -30, position: "absolute", top: "35%", transform: [{ rotate: "-18deg" }], width: "120%" },
  roadTwo: { backgroundColor: colors.paper, height: 25, left: "48%", position: "absolute", top: -30, transform: [{ rotate: "9deg" }], width: 25 },
  label: { color: "#B2A796", fontFamily: bodyFont, fontSize: 28, fontWeight: "800", left: 22, letterSpacing: 5, position: "absolute", top: 24 },
  pin: { alignItems: "center", backgroundColor: colors.espresso, borderColor: colors.paper, borderRadius: 18, borderWidth: 3, height: 36, justifyContent: "center", position: "absolute", transform: [{ rotate: "45deg" }], width: 36 },
  pinSelected: { backgroundColor: colors.tomato },
  dot: { backgroundColor: colors.saffron, borderRadius: 5, height: 10, width: 10 },
});
