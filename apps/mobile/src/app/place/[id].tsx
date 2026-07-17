import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ExactSeal } from "@/components/exact-seal";
import { FoodMap } from "@/components/food-map";
import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import { isDemoMode } from "@/lib/config";
import { usePlaces } from "@/lib/use-places";

export default function PlaceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: places = [] } = usePlaces();
  const place = places.find((item) => item.id === id);

  if (!place) {
    return <SafeAreaView style={styles.screen}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.ink} /></Pressable><Text style={styles.missing}>Place not found.</Text></SafeAreaView>;
  }

  async function openMaps() {
    if (!place?.google_maps_uri) return;
    await Linking.openURL(place.google_maps_uri);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.mapWrap}><FoodMap places={[place]} selectedId={place.id} onSelect={() => undefined} /></View>
      <SafeAreaView style={styles.topbar}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.ink} /></Pressable></SafeAreaView>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <ExactSeal />
        <Text style={styles.title}>{place.name}</Text>
        <Text style={styles.address}>{place.formatted_address}</Text>
        <View style={styles.rule} />
        <Text style={styles.sectionEyebrow}>FROM THE REEL</Text>
        <Text style={styles.sectionTitle}>What to order</Text>
        {place.dishes.map((dish, index) => (
          <View key={dish.name} style={styles.dishRow}>
            <Text style={styles.dishNumber}>{String(index + 1).padStart(2, "0")}</Text>
            <Text style={styles.dishName}>{dish.name}</Text>
          </View>
        ))}
        <View style={styles.tags}>{[...place.cuisines, ...place.occasion_tags].map((tag) => <View key={tag} style={styles.tag}><Text style={styles.tagText}>{tag}</Text></View>)}</View>
        <Pressable disabled={!place.google_maps_uri} onPress={openMaps} style={[styles.mapsButton, !place.google_maps_uri && styles.disabledButton]}>
          <Ionicons name="navigate" size={18} color={colors.cream} />
          <Text style={styles.mapsButtonText}>{isDemoMode ? "Maps disabled in demo" : "Open exact place in Google Maps"}</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(place.reel_url)} style={styles.reelButton}><Ionicons name="logo-instagram" size={18} color={colors.espresso} /><Text style={styles.reelText}>Open original reel</Text></Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1 },
  mapWrap: { height: "39%", overflow: "hidden" },
  topbar: { left: 16, position: "absolute", top: 0 },
  back: { alignItems: "center", backgroundColor: colors.paper, borderRadius: 24, height: 48, justifyContent: "center", width: 48 },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: 30, borderTopRightRadius: 30, marginTop: -28 },
  content: { padding: 22, paddingBottom: 50 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 35, fontWeight: "700", lineHeight: 40, marginTop: 14 },
  address: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 20, marginTop: 5 },
  rule: { backgroundColor: colors.line, height: 1, marginVertical: 20 },
  sectionEyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 9, fontWeight: "900", letterSpacing: 1.7 },
  sectionTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 25, fontWeight: "700", marginBottom: 8, marginTop: 3 },
  dishRow: { alignItems: "center", borderBottomColor: colors.line, borderBottomWidth: 1, flexDirection: "row", gap: 13, paddingVertical: 12 },
  dishNumber: { color: colors.tomato, fontFamily: bodyFont, fontSize: 11, fontWeight: "900" },
  dishName: { color: colors.espresso, flex: 1, fontFamily: displayFont, fontSize: 18, fontWeight: "600" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 16 },
  tag: { backgroundColor: "#EEE4D5", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  tagText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "700" },
  mapsButton: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 16, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 22, minHeight: 54, padding: 14 },
  disabledButton: { opacity: 0.45 },
  mapsButtonText: { color: colors.cream, fontFamily: bodyFont, fontSize: 13, fontWeight: "800" },
  reelButton: { alignItems: "center", flexDirection: "row", gap: 8, justifyContent: "center", padding: 18 },
  reelText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 13, fontWeight: "700" },
  missing: { color: colors.ink, fontFamily: displayFont, fontSize: 28, margin: 24 },
});
