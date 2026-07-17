import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PlaceCard } from "@/components/place-card";
import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import { usePlaces } from "@/lib/use-places";

export default function SavedScreen() {
  const router = useRouter();
  const { data: places = [], isLoading, error, refetch } = usePlaces();
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>EXACT MATCHES ONLY</Text>
          <Text style={styles.title}>Saved places</Text>
        </View>
        <View style={styles.count}><Text style={styles.countText}>{places.length}</Text></View>
      </View>
      <Text style={styles.intro}>Every card here has one verified Google Place ID—never a guessed search link.</Text>
      <FlatList
        data={places}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshing={isLoading}
        onRefresh={refetch}
        renderItem={({ item }) => (
          <PlaceCard compact place={item} onPress={() => router.push({ pathname: "/place/[id]", params: { id: item.id } })} />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="share-social" size={30} color={colors.tomato} />
            <Text style={styles.emptyTitle}>{error ? "Could not load saves" : "Share your first reel"}</Text>
            <Text style={styles.emptyBody}>{error instanceof Error ? error.message : "Instagram → Share → Cafe Reels Analyzer. That is the entire happy path."}</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1 },
  header: { alignItems: "flex-end", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 12 },
  eyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 10, fontWeight: "900", letterSpacing: 1.7 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 36, fontWeight: "700", lineHeight: 43 },
  count: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 21, height: 42, justifyContent: "center", width: 42 },
  countText: { color: colors.cream, fontFamily: displayFont, fontSize: 18, fontWeight: "700" },
  intro: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, lineHeight: 20, paddingHorizontal: 20, paddingTop: 8 },
  list: { gap: 13, padding: 20, paddingBottom: 40 },
  empty: { alignItems: "flex-start", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 24, borderWidth: 1, marginTop: 24, padding: 22 },
  emptyTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 25, fontWeight: "700", marginTop: 14 },
  emptyBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, lineHeight: 20, marginTop: 6 },
});
