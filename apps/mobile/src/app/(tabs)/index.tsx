import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FoodMap } from "@/components/food-map";
import { PlaceCard } from "@/components/place-card";
import { bodyFont, colors, displayFont, shadow } from "@/constants/app-theme";
import { isDemoMode } from "@/lib/config";
import type { SavedPlace } from "@/lib/types";
import { usePlaces } from "@/lib/use-places";

const filters = ["All", "Nearby", "Coffee", "Date night", "Late night"];

function distanceKm(left: { latitude: number; longitude: number }, right: { latitude: number; longitude: number }) {
  const radius = 6371;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(right.latitude - left.latitude);
  const longitudeDelta = radians(right.longitude - left.longitude);
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(left.latitude)) * Math.cos(radians(right.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export default function FoodMapScreen() {
  const router = useRouter();
  const { data: places = [], isLoading, refetch } = usePlaces();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<string>();
  const [locationEnabled, setLocationEnabled] = useState(false);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number }>();

  const visiblePlaces = useMemo(() => {
    const needle = query.toLowerCase().trim();
    const filtered = places.filter((place) => {
      const textMatch = !needle || [place.name, place.formatted_address, ...place.cuisines, ...place.dishes.map((dish) => dish.name)].join(" ").toLowerCase().includes(needle);
      const tagMatch = filter === "All" || filter === "Nearby" || [place.primary_type, ...place.cuisines, ...place.occasion_tags].join(" ").toLowerCase().includes(filter.toLowerCase());
      return textMatch && tagMatch;
    });
    if (filter === "Nearby" && userLocation) {
      return filtered.sort((left, right) => distanceKm(userLocation, left) - distanceKm(userLocation, right));
    }
    return filtered;
  }, [filter, places, query, userLocation]);

  const selectPlace = (place: SavedPlace) => setSelected(place.id);
  const openPlace = (place: SavedPlace) => router.push({ pathname: "/place/[id]", params: { id: place.id } });

  async function locateMe() {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      Alert.alert("Location stays private", "Permission is only needed to show your blue dot and nearby saves.");
      return;
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setUserLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    setLocationEnabled(true);
    setFilter("Nearby");
  }

  return (
    <View style={styles.screen}>
      <FoodMap places={visiblePlaces} selectedId={selected} onSelect={selectPlace} showUserLocation={locationEnabled} />
      <SafeAreaView pointerEvents="box-none" style={styles.overlay}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.eyebrow}>YOUR PERSONAL</Text>
            <Text style={styles.title}>Food map</Text>
          </View>
          <View style={styles.headerActions}>
            {isDemoMode && <View style={styles.demoBadge}><Text style={styles.demoText}>DEMO</Text></View>}
            <Pressable accessibilityLabel="Refresh places" onPress={() => refetch()} style={styles.circleButton}>
              <Ionicons name={isLoading ? "hourglass" : "refresh"} size={20} color={colors.espresso} />
            </Pressable>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Burger, Bandra, date night…" placeholderTextColor={colors.muted} style={styles.searchInput} />
          <Pressable onPress={locateMe}><Ionicons name="locate" size={20} color={colors.tomato} /></Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {filters.map((item) => (
            <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}>
              <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.spacer} />
        {visiblePlaces.length ? (
          <FlatList
            horizontal
            data={visiblePlaces}
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cards}
            renderItem={({ item }) => <PlaceCard place={item} onPress={() => openPlace(item)} />}
            onViewableItemsChanged={({ viewableItems }) => viewableItems[0]?.item && setSelected((viewableItems[0].item as SavedPlace).id)}
            viewabilityConfig={{ itemVisiblePercentThreshold: 65 }}
          />
        ) : (
          <View style={styles.empty}><Text style={styles.emptyTitle}>No exact pins here yet</Text><Text style={styles.emptyBody}>Share a public food reel from Instagram and it will appear after one exact place is verified.</Text></View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1 },
  overlay: { flex: 1, paddingTop: 4 },
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18 },
  eyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 10, fontWeight: "900", letterSpacing: 1.8 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 38, fontWeight: "700", lineHeight: 43 },
  headerActions: { alignItems: "center", flexDirection: "row", gap: 8 },
  demoBadge: { backgroundColor: colors.saffron, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  demoText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 9, fontWeight: "900", letterSpacing: 1 },
  circleButton: { ...shadow, alignItems: "center", backgroundColor: colors.paper, borderRadius: 23, height: 46, justifyContent: "center", width: 46 },
  searchBox: { ...shadow, alignItems: "center", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 18, borderWidth: 1, flexDirection: "row", gap: 10, marginHorizontal: 18, marginTop: 13, paddingHorizontal: 14 },
  searchInput: { color: colors.ink, flex: 1, fontFamily: bodyFont, fontSize: 14, height: 52 },
  filters: { gap: 8, paddingHorizontal: 18, paddingVertical: 11 },
  filter: { backgroundColor: "rgba(255,249,239,0.92)", borderColor: colors.line, borderRadius: 999, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 8 },
  filterActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  filterText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 12, fontWeight: "700" },
  filterTextActive: { color: colors.cream },
  spacer: { flex: 1 },
  cards: { gap: 12, paddingBottom: 12, paddingHorizontal: 18 },
  empty: { ...shadow, backgroundColor: colors.paper, borderRadius: 22, margin: 18, padding: 20 },
  emptyTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 23, fontWeight: "700" },
  emptyBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, lineHeight: 19, marginTop: 6 },
});
