import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useIncomingShare } from "expo-sharing";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ExactSeal } from "@/components/exact-seal";
import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import { getAnalysis, submitAnalysis } from "@/lib/api";
import type { AnalysisJob } from "@/lib/types";

const reelPattern = /https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels)\/[A-Za-z0-9_-]+\/?(?:\?[^\s]*)?/i;

export default function HandleShareScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { sharedPayloads, clearSharedPayloads, error: shareError, isResolving } = useIncomingShare();
  const [job, setJob] = useState<AnalysisJob>();
  const [error, setError] = useState<string>();
  const started = useRef(false);

  const reelUrl = useMemo(() => {
    for (const payload of sharedPayloads) {
      const match = payload.value.match(reelPattern);
      if (match) return match[0];
    }
    return undefined;
  }, [sharedPayloads]);

  useEffect(() => {
    if (!reelUrl || started.current) return;
    started.current = true;
    submitAnalysis(reelUrl)
      .then((created) => {
        setJob(created);
        clearSharedPayloads();
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not start analysis."));
  }, [clearSharedPayloads, reelUrl]);

  useEffect(() => {
    if (sharedPayloads.length > 0 && !reelUrl && !isResolving) {
      const timer = setTimeout(() => {
        setError("The shared content does not contain a public Instagram Reel URL.");
        clearSharedPayloads();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [clearSharedPayloads, isResolving, reelUrl, sharedPayloads.length]);

  useEffect(() => {
    if (!job || ["completed", "needs_review", "failed"].includes(job.status)) return;
    const timer = setTimeout(() => {
      getAnalysis(job.id)
        .then(async (next) => {
          setJob(next);
          if (["completed", "needs_review"].includes(next.status)) {
            await queryClient.invalidateQueries({ queryKey: ["places"] });
          }
        })
        .catch((reason) => setError(reason instanceof Error ? reason.message : "Analysis update failed."));
    }, 900);
    return () => clearTimeout(timer);
  }, [job, queryClient]);

  const terminal = job && ["completed", "needs_review", "failed"].includes(job.status);
  const exact = job?.result?.restaurants.find((item) => item.place_resolution.status === "exact");
  const unresolved = job?.result?.restaurants.find((item) => item.place_resolution.status !== "exact");

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topbar}>
        <Pressable onPress={() => router.replace("/(tabs)")} style={styles.close}><Ionicons name="close" size={23} color={colors.ink} /></Pressable>
        <Text style={styles.brand}>CAFE REELS</Text>
        <View style={styles.closePlaceholder} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {!terminal && !error && (
          <>
            <View style={styles.orbit}>
              <View style={styles.orbitInner}><Ionicons name="restaurant" size={34} color={colors.saffron} /></View>
              <View style={styles.scanDot} />
            </View>
            <Text style={styles.eyebrow}>TURNING A REEL INTO A PLACE</Text>
            <Text style={styles.title}>{job?.stage ?? (reelUrl ? "Starting analysis" : "Waiting for a shared reel")}</Text>
            <Text style={styles.body}>{reelUrl ? "Caption, spoken words, and text on screen are being combined. You can leave this screen after the job starts." : "Open a public food reel in Instagram, tap Share, then choose Cafe Reels Analyzer."}</Text>
            <View style={styles.progressTrack}><View style={[styles.progressBar, { width: `${job?.progress ?? 5}%` }]} /></View>
            <Text style={styles.progressLabel}>{job ? `${job.progress}%` : "READY"}</Text>
            <View style={styles.steps}>
              {["Caption", "Audio transcript", "Frame OCR", "Exact Google Place"].map((step, index) => (
                <View key={step} style={styles.step}>
                  <View style={[styles.stepDot, (job?.progress ?? 0) >= [15, 40, 55, 82][index] && styles.stepDotActive]} />
                  <Text style={styles.stepText}>{step}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {(error || shareError || job?.status === "failed") && (
          <View style={styles.resultCard}>
            <View style={[styles.resultIcon, styles.errorIcon]}><Ionicons name="alert" size={28} color={colors.cream} /></View>
            <Text style={styles.resultTitle}>This reel could not be analyzed</Text>
            <Text style={styles.resultBody}>{error ?? shareError?.message ?? job?.error ?? "Instagram may have blocked the public reel temporarily."}</Text>
            <Pressable onPress={() => router.replace("/(tabs)")} style={styles.primaryButton}><Text style={styles.primaryText}>Back to my map</Text></Pressable>
          </View>
        )}

        {terminal && job.status !== "failed" && exact && (
          <View style={styles.resultCard}>
            <ExactSeal confidence={exact.place_resolution.confidence} />
            <Text style={styles.resultTitle}>{exact.place_resolution.exact_place?.name ?? exact.extraction.name}</Text>
            <Text style={styles.resultAddress}>{exact.place_resolution.exact_place?.formatted_address}</Text>
            <Text style={styles.resultBody}>Saved to your food map with one verified Google Place ID.</Text>
            <View style={styles.dishes}>{exact.extraction.dishes.slice(0, 3).map((dish) => <View key={dish.name} style={styles.dish}><Text style={styles.dishText}>{dish.name}</Text></View>)}</View>
            <Pressable onPress={() => router.replace("/(tabs)")} style={styles.primaryButton}><Ionicons name="map" size={18} color={colors.cream} /><Text style={styles.primaryText}>See it on my map</Text></Pressable>
          </View>
        )}

        {terminal && job.status !== "failed" && !exact && (
          <View style={styles.resultCard}>
            <View style={styles.resultIcon}><Ionicons name="git-compare" size={28} color={colors.espresso} /></View>
            <Text style={styles.resultTitle}>No pin was added</Text>
            <Text style={styles.resultBody}>{unresolved?.place_resolution.reason ?? job.result?.warnings[0] ?? "The reel did not identify one exact restaurant branch."}</Text>
            <Text style={styles.safetyNote}>This is intentional: an ambiguous Google Maps result never becomes a saved location.</Text>
            <Pressable onPress={() => router.replace("/(tabs)")} style={styles.primaryButton}><Text style={styles.primaryText}>Back to my map</Text></Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1 },
  topbar: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 4 },
  close: { alignItems: "center", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 22, borderWidth: 1, height: 44, justifyContent: "center", width: 44 },
  closePlaceholder: { width: 44 },
  brand: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  content: { alignItems: "center", flexGrow: 1, padding: 24, paddingBottom: 50 },
  orbit: { alignItems: "center", borderColor: colors.line, borderRadius: 65, borderStyle: "dashed", borderWidth: 2, height: 130, justifyContent: "center", marginTop: 35, width: 130 },
  orbitInner: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 43, height: 86, justifyContent: "center", width: 86 },
  scanDot: { backgroundColor: colors.tomato, borderColor: colors.cream, borderRadius: 10, borderWidth: 3, height: 20, position: "absolute", right: 3, top: 20, width: 20 },
  eyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 9, fontWeight: "900", letterSpacing: 1.6, marginTop: 30 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 32, fontWeight: "700", lineHeight: 37, marginTop: 8, textAlign: "center" },
  body: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 10, maxWidth: 340, textAlign: "center" },
  progressTrack: { backgroundColor: colors.line, borderRadius: 4, height: 7, marginTop: 29, overflow: "hidden", width: "100%" },
  progressBar: { backgroundColor: colors.tomato, borderRadius: 4, height: 7 },
  progressLabel: { alignSelf: "flex-end", color: colors.tomato, fontFamily: bodyFont, fontSize: 10, fontWeight: "900", letterSpacing: 1, marginTop: 6 },
  steps: { alignSelf: "stretch", borderColor: colors.line, borderRadius: 20, borderWidth: 1, marginTop: 18, overflow: "hidden" },
  step: { alignItems: "center", backgroundColor: colors.paper, borderBottomColor: colors.line, borderBottomWidth: 1, flexDirection: "row", gap: 11, padding: 13 },
  stepDot: { backgroundColor: colors.line, borderRadius: 5, height: 10, width: 10 },
  stepDotActive: { backgroundColor: colors.sage },
  stepText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 13, fontWeight: "700" },
  resultCard: { alignSelf: "stretch", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 26, borderWidth: 1, marginTop: 44, padding: 22 },
  resultIcon: { alignItems: "center", backgroundColor: colors.saffron, borderRadius: 26, height: 52, justifyContent: "center", width: 52 },
  errorIcon: { backgroundColor: colors.error },
  resultTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 30, fontWeight: "700", lineHeight: 35, marginTop: 16 },
  resultAddress: { color: colors.muted, fontFamily: bodyFont, fontSize: 13, lineHeight: 19, marginTop: 5 },
  resultBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 12 },
  safetyNote: { backgroundColor: "#F4E3D6", borderRadius: 14, color: colors.error, fontFamily: bodyFont, fontSize: 12, fontWeight: "700", lineHeight: 18, marginTop: 15, padding: 12 },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 15 },
  dish: { backgroundColor: "#EEE4D5", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  dishText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "700" },
  primaryButton: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 16, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 22, minHeight: 54, padding: 14 },
  primaryText: { color: colors.cream, fontFamily: bodyFont, fontSize: 14, fontWeight: "800" },
});
