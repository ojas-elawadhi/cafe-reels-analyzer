import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import { isDemoMode } from "@/lib/config";

const rows = [
  { icon: "navigate" as const, title: "Exact Place IDs", detail: "Pins only appear after a conservative Google Places match." },
  { icon: "shield-checkmark" as const, title: "Private food map", detail: "Your Supabase account separates your saved places from everyone else's." },
  { icon: "location" as const, title: "Location on demand", detail: "Your location is requested only when you tap Nearby." },
];

export default function SettingsScreen() {
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.eyebrow}>CAFE REELS ANALYZER</Text>
      <Text style={styles.title}>The honest bits.</Text>
      <Text style={styles.intro}>The app can read public reels, but Instagram may occasionally block automated downloads. Failed or ambiguous results never create a fake pin.</Text>

      <View style={styles.modeCard}>
        <View style={[styles.statusDot, { backgroundColor: isDemoMode ? colors.saffron : colors.sage }]} />
        <View style={styles.modeCopy}>
          <Text style={styles.modeTitle}>{isDemoMode ? "Demo mode" : "Live services connected"}</Text>
          <Text style={styles.modeDetail}>{isDemoMode ? "Add the four Expo environment variables to connect Railway, Supabase, and Maps." : "Shared reels will be sent to your Railway worker."}</Text>
        </View>
      </View>

      <View style={styles.rows}>
        {rows.map((row) => (
          <View key={row.title} style={styles.row}>
            <View style={styles.icon}><Ionicons name={row.icon} size={20} color={colors.tomato} /></View>
            <View style={styles.rowCopy}><Text style={styles.rowTitle}>{row.title}</Text><Text style={styles.rowDetail}>{row.detail}</Text></View>
          </View>
        ))}
      </View>

      <View style={styles.howTo}>
        <Text style={styles.howEyebrow}>HOW TO SAVE</Text>
        <Text style={styles.howTitle}>Instagram → Share → Cafe Reels</Text>
        <Text style={styles.howBody}>No restaurant form. No map query. The worker combines caption, transcript, and OCR before it resolves the exact branch.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1, padding: 21 },
  eyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 10, fontWeight: "900", letterSpacing: 1.8, marginTop: 8 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 39, fontWeight: "700", marginTop: 3 },
  intro: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 9 },
  modeCard: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 22, flexDirection: "row", gap: 13, marginTop: 22, padding: 18 },
  statusDot: { borderColor: colors.cream, borderRadius: 8, borderWidth: 2, height: 16, width: 16 },
  modeCopy: { flex: 1 },
  modeTitle: { color: colors.cream, fontFamily: displayFont, fontSize: 20, fontWeight: "700" },
  modeDetail: { color: "#CFC2B3", fontFamily: bodyFont, fontSize: 12, lineHeight: 17, marginTop: 3 },
  rows: { borderColor: colors.line, borderRadius: 22, borderWidth: 1, marginTop: 16, overflow: "hidden" },
  row: { alignItems: "flex-start", backgroundColor: colors.paper, borderBottomColor: colors.line, borderBottomWidth: 1, flexDirection: "row", gap: 12, padding: 15 },
  icon: { alignItems: "center", backgroundColor: "#F4E3D6", borderRadius: 18, height: 36, justifyContent: "center", width: 36 },
  rowCopy: { flex: 1 },
  rowTitle: { color: colors.ink, fontFamily: bodyFont, fontSize: 14, fontWeight: "800" },
  rowDetail: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 17, marginTop: 2 },
  howTo: { backgroundColor: colors.saffron, borderRadius: 22, marginTop: 16, padding: 18 },
  howEyebrow: { color: colors.espresso, fontFamily: bodyFont, fontSize: 9, fontWeight: "900", letterSpacing: 1.5 },
  howTitle: { color: colors.espresso, fontFamily: displayFont, fontSize: 22, fontWeight: "700", marginTop: 5 },
  howBody: { color: "#5C4020", fontFamily: bodyFont, fontSize: 12, lineHeight: 18, marginTop: 5 },
});
