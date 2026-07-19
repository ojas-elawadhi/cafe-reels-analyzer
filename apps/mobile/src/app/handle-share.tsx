import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useIncomingShare } from "expo-sharing";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LocationReviewCard } from "@/components/location-review-card";
import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import {
  confirmPlaces,
  getAnalysis,
  searchPlaceCandidates,
  submitAnalysis,
} from "@/lib/api";
import type { AnalysisJob, PlaceCandidate, PlaceSelection } from "@/lib/types";

const reelPattern = /https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels)\/[A-Za-z0-9_-]+\/?(?:\?[^\s]*)?/i;

type ReviewState = {
  query: string;
  candidates: PlaceCandidate[];
  selectedPlaceId?: string;
  isEditing: boolean;
  isSearching: boolean;
  error?: string;
};

function extractionQuery(restaurant: NonNullable<AnalysisJob["result"]>["restaurants"][number]) {
  const extraction = restaurant.extraction;
  return [extraction.name, extraction.area, extraction.city, extraction.address_hint]
    .filter(Boolean)
    .join(" ");
}

function evidenceLabels(references?: string[]) {
  const labels: Record<string, string> = { caption: "Caption", audio: "Audio", ocr: "Visual" };
  return Array.from(
    new Set((references ?? []).map((reference) => labels[reference.split(":", 1)[0]]).filter(Boolean)),
  );
}

export default function HandleShareScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { sharedPayloads, clearSharedPayloads, error: shareError, isResolving } = useIncomingShare();
  const [job, setJob] = useState<AnalysisJob>();
  const [error, setError] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [reviews, setReviews] = useState<Record<string, ReviewState>>({});
  const [manualKeys, setManualKeys] = useState<string[]>([]);
  const [removedKeys, setRemovedKeys] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const submittedReel = useRef<string | undefined>(undefined);
  const initializedJob = useRef<string | undefined>(undefined);
  const manualCounter = useRef(0);

  const reelUrl = useMemo(() => {
    for (const payload of sharedPayloads) {
      const match = payload.value.match(reelPattern);
      if (match) return match[0];
    }
    return undefined;
  }, [sharedPayloads]);

  useEffect(() => {
    if (!reelUrl) {
      submittedReel.current = undefined;
      return;
    }
    if (submittedReel.current === reelUrl) return;
    submittedReel.current = reelUrl;
    clearSharedPayloads();
    submitAnalysis(reelUrl)
      .then((created) => {
        setError(undefined);
        setActionError(undefined);
        setReviews({});
        setManualKeys([]);
        setRemovedKeys([]);
        setJob(created);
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

  useEffect(() => {
    if (!job?.result || initializedJob.current === job.id) return;
    const initial: Record<string, ReviewState> = {};
    job.result.restaurants.forEach((restaurant, index) => {
      const exactPlace = restaurant.place_resolution.exact_place;
      initial[String(index)] = {
        query: extractionQuery(restaurant),
        candidates: restaurant.place_resolution.candidates,
        selectedPlaceId: exactPlace?.place_id,
        isEditing: !exactPlace,
        isSearching: false,
      };
    });
    if (job.result.restaurants.length === 0) {
      manualCounter.current += 1;
      const manualKey = `manual-${manualCounter.current}`;
      initial[manualKey] = { query: "", candidates: [], isEditing: true, isSearching: false };
      setManualKeys([manualKey]);
    }
    setReviews(initial);
    initializedJob.current = job.id;
  }, [job]);

  const updateReview = (key: string, changes: Partial<ReviewState>) => {
    setReviews((current) => ({
      ...current,
      [key]: { ...current[key], ...changes },
    }));
  };

  const search = async (key: string, restaurantIndex: number, nearMe: boolean) => {
    if (!job) return;
    const review = reviews[key];
    const query = review?.query.trim();
    if (!query || query.length < 2) return;
    updateReview(key, { isSearching: true, error: undefined, selectedPlaceId: undefined });
    try {
      let location: { latitude: number; longitude: number } | undefined;
      if (nearMe) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
          throw new Error("Location permission is needed only to rank nearby branches.");
        }
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        location = {
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
        };
      }
      const candidates = await searchPlaceCandidates(job.id, restaurantIndex, query, location);
      updateReview(key, {
        candidates,
        isSearching: false,
        error: candidates.length ? undefined : "No Google Places matched that search.",
      });
    } catch (reason) {
      updateReview(key, {
        isSearching: false,
        error: reason instanceof Error ? reason.message : "Location search failed.",
      });
    }
  };

  const leaveAnalysis = () => {
    clearSharedPayloads();
    router.replace("/(tabs)");
  };

  const saveSelections = async () => {
    if (!job) return;
    const selectedKeys = Object.entries(reviews)
      .filter(([key, review]) => !removedKeys.includes(key) && review.selectedPlaceId)
      .map(([key]) => key);
    const selections: PlaceSelection[] = Object.entries(reviews).flatMap(([key, review]) => {
      if (removedKeys.includes(key) || !review.selectedPlaceId) return [];
      return [{
        restaurant_index: key.startsWith("manual-") ? null : Number(key),
        place_id: review.selectedPlaceId,
        search_query: review.query,
      }];
    });
    if (!selections.length) return;
    setIsSaving(true);
    setActionError(undefined);
    try {
      const updated = await confirmPlaces(job.id, selections);
      setJob(updated);
      setReviews((current) => Object.fromEntries(
        Object.entries(current).filter(([, review]) => !review.selectedPlaceId),
      ));
      setManualKeys((current) => current.filter((key) => !selectedKeys.includes(key)));
      await queryClient.invalidateQueries({ queryKey: ["places"] });
      leaveAnalysis();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "The selected locations could not be saved.");
    } finally {
      setIsSaving(false);
    }
  };

  const addManualLocation = () => {
    manualCounter.current += 1;
    const key = `manual-${manualCounter.current}`;
    setManualKeys((current) => [...current, key]);
    updateReview(key, { query: "", candidates: [], isEditing: true, isSearching: false });
  };

  const removeLocation = (key: string, name: string) => {
    Alert.alert(
      "Remove this location?",
      `${name} will be excluded and will not be saved to your map.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => setRemovedKeys((current) => [...new Set([...current, key])]),
        },
      ],
    );
  };

  const terminal = job && ["completed", "needs_review", "failed"].includes(job.status);
  const restaurants = job?.result?.restaurants ?? [];
  const activeRestaurants = restaurants
    .map((restaurant, index) => ({ restaurant, restaurantIndex: index }))
    .filter(({ restaurantIndex }) => !removedKeys.includes(String(restaurantIndex)));
  const activeManualKeys = manualKeys.filter((key) => !removedKeys.includes(key));
  const selectedCount = Object.entries(reviews).filter(
    ([key, review]) => !removedKeys.includes(key) && review.selectedPlaceId,
  ).length;
  const reviewCount = Math.max(
    0,
    activeRestaurants.length + activeManualKeys.length - selectedCount,
  );

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topbar}>
        <Pressable onPress={leaveAnalysis} style={styles.close}>
          <Ionicons name="close" size={23} color={colors.ink} />
        </Pressable>
        <Text style={styles.brand}>CAFE REELS</Text>
        <View style={styles.closePlaceholder} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!terminal && !error && (
          <>
            <View style={styles.orbit}>
              <View style={styles.orbitInner}><Ionicons name="restaurant" size={34} color={colors.saffron} /></View>
              <View style={styles.scanDot} />
            </View>
            <Text style={styles.eyebrow}>TURNING A REEL INTO PLACES</Text>
            <Text style={styles.title}>{job?.stage ?? (reelUrl ? "Starting analysis" : "Waiting for a shared reel")}</Text>
            <Text style={styles.body}>{reelUrl ? "Caption, spoken words, and text on screen are being read independently, then matched to exact Google Places." : "Open a public food reel in Instagram, tap Share, then choose Cafe Reels Analyzer."}</Text>
            <View style={styles.progressTrack}><View style={[styles.progressBar, { width: `${job?.progress ?? 5}%` }]} /></View>
            <Text style={styles.progressLabel}>{job ? `${job.progress}%` : "READY"}</Text>
            <View style={styles.steps}>
              {["Caption", "Audio transcript", "Frame OCR", "Google Place matching"].map((step, index) => (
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
            {job?.status !== "failed" && selectedCount > 0 ? (
              <Pressable disabled={isSaving} onPress={saveSelections} style={styles.primaryButton}>
                <Text style={styles.primaryText}>{isSaving ? "Saving…" : `Save ${selectedCount} selected`}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={leaveAnalysis} style={styles.primaryButton}>
                <Text style={styles.primaryText}>Back to my map</Text>
              </Pressable>
            )}
          </View>
        )}

        {terminal && job.status !== "failed" && !error && (
          <View style={styles.reviewShell}>
            <View style={styles.reviewIntro}>
              <View style={[styles.resultIcon, reviewCount ? styles.reviewIcon : styles.savedIcon]}>
                <Ionicons name={reviewCount ? "location" : "checkmark-done"} size={26} color={colors.espresso} />
              </View>
              <Text style={styles.reviewEyebrow}>
                {activeRestaurants.length
                  ? `${activeRestaurants.length} LOCATION${activeRestaurants.length === 1 ? "" : "S"} KEPT`
                  : "MANUAL LOCATION SEARCH"}
              </Text>
              <Text style={styles.resultTitle}>
                {!activeRestaurants.length && !activeManualKeys.length
                  ? "No locations selected"
                  : reviewCount
                    ? `${reviewCount} need your choice`
                    : `${selectedCount} ready to save`}
              </Text>
              <Text style={styles.resultBody}>
                Review every detected place before saving. You can edit a matched Google Place,
                remove a location, or search for a different branch.
              </Text>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}><Text style={styles.summaryValue}>{selectedCount}</Text><Text style={styles.summaryLabel}>READY</Text></View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}><Text style={styles.summaryValue}>{reviewCount}</Text><Text style={styles.summaryLabel}>TO REVIEW</Text></View>
              </View>
              {removedKeys.length > 0 && (
                <Text style={styles.removedNote}>
                  {removedKeys.length} location{removedKeys.length === 1 ? "" : "s"} removed and will not be saved.
                </Text>
              )}
            </View>

            <View style={styles.reviewList}>
              {!!actionError && (
                <View style={styles.actionError}>
                  <Ionicons name="alert-circle" size={17} color={colors.error} />
                  <Text style={styles.actionErrorText}>{actionError}</Text>
                </View>
              )}
              {activeRestaurants.map(({ restaurant, restaurantIndex }, visibleIndex) => {
                const key = String(restaurantIndex);
                const review = reviews[key] ?? {
                  query: extractionQuery(restaurant),
                  candidates: restaurant.place_resolution.candidates,
                  selectedPlaceId: restaurant.place_resolution.exact_place?.place_id,
                  isEditing: !restaurant.place_resolution.exact_place,
                  isSearching: false,
                };
                const extractedLocation = [
                  restaurant.extraction.area,
                  restaurant.extraction.city,
                  restaurant.extraction.address_hint,
                ].filter(Boolean).join(" · ");
                return (
                  <LocationReviewCard
                    key={`${restaurantIndex}-${restaurant.extraction.name ?? "unknown"}`}
                    candidates={review.candidates}
                    error={review.error}
                    evidenceSources={evidenceLabels(restaurant.extraction.evidence_refs)}
                    exactPlace={restaurant.place_resolution.exact_place}
                    extractedLocation={extractedLocation}
                    extractedName={restaurant.extraction.name}
                    isEditing={review.isEditing}
                    isSearching={review.isSearching}
                    onCancelEdit={() => updateReview(key, {
                      candidates: restaurant.place_resolution.candidates,
                      error: undefined,
                      isEditing: false,
                      query: extractionQuery(restaurant),
                      selectedPlaceId: restaurant.place_resolution.exact_place?.place_id,
                    })}
                    onEdit={() => updateReview(key, { error: undefined, isEditing: true })}
                    onQueryChange={(query) => updateReview(key, { query })}
                    onRemove={() => removeLocation(
                      key,
                      restaurant.place_resolution.exact_place?.name
                        ?? restaurant.extraction.name
                        ?? "This location",
                    )}
                    onSearch={(nearMe) => search(key, restaurantIndex, nearMe)}
                    onSelect={(candidate) => updateReview(key, { selectedPlaceId: candidate.place_id })}
                    position={visibleIndex + 1}
                    query={review.query}
                    selectedPlaceId={review.selectedPlaceId}
                  />
                );
              })}

              {activeManualKeys.map((key, manualIndex) => (
                <LocationReviewCard
                  key={key}
                  candidates={reviews[key]?.candidates ?? []}
                  error={reviews[key]?.error}
                  evidenceSources={[]}
                  isEditing
                  isSearching={reviews[key]?.isSearching ?? false}
                  onQueryChange={(query) => updateReview(key, { query })}
                  onRemove={() => removeLocation(key, reviews[key]?.query || "This location")}
                  onSearch={(nearMe) => search(key, -1, nearMe)}
                  onSelect={(candidate) => updateReview(key, { selectedPlaceId: candidate.place_id })}
                  position={activeRestaurants.length + manualIndex + 1}
                  query={reviews[key]?.query ?? ""}
                  selectedPlaceId={reviews[key]?.selectedPlaceId}
                />
              ))}
            </View>

            <Pressable onPress={addManualLocation} style={styles.addButton}>
              <Ionicons name="add" size={18} color={colors.espresso} />
              <Text style={styles.addButtonText}>Add another location</Text>
            </Pressable>

            {selectedCount > 0 && (
              <Pressable disabled={isSaving} onPress={saveSelections} style={styles.primaryButton}>
                <Ionicons name="location" size={18} color={colors.cream} />
                <Text style={styles.primaryText}>{isSaving ? "Saving exact places…" : `Save ${selectedCount} selected location${selectedCount === 1 ? "" : "s"}`}</Text>
              </Pressable>
            )}
            <Pressable onPress={leaveAnalysis} style={styles.secondaryButton}>
              <Ionicons name="close" size={17} color={colors.espresso} />
              <Text style={styles.secondaryText}>Back without saving</Text>
            </Pressable>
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
  reviewIcon: { backgroundColor: colors.saffron },
  savedIcon: { backgroundColor: "#DDE9DE" },
  resultTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 30, fontWeight: "700", lineHeight: 35, marginTop: 16 },
  resultBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 10 },
  primaryButton: { alignItems: "center", alignSelf: "stretch", backgroundColor: colors.espresso, borderRadius: 16, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 18, minHeight: 56, padding: 14 },
  primaryText: { color: colors.cream, fontFamily: bodyFont, fontSize: 14, fontWeight: "800", textAlign: "center" },
  reviewShell: { alignSelf: "stretch", marginTop: 26 },
  reviewIntro: { backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 26, borderWidth: 1, padding: 21 },
  reviewEyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1.3, marginTop: 16 },
  summaryRow: { alignItems: "center", backgroundColor: colors.cream, borderRadius: 16, flexDirection: "row", marginTop: 17, paddingVertical: 12 },
  summaryItem: { alignItems: "center", flex: 1 },
  summaryValue: { color: colors.ink, fontFamily: displayFont, fontSize: 22, fontWeight: "700" },
  summaryLabel: { color: colors.muted, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1, marginTop: 2 },
  summaryDivider: { backgroundColor: colors.line, height: 30, width: 1 },
  removedNote: { color: colors.error, fontFamily: bodyFont, fontSize: 10, fontWeight: "700", lineHeight: 15, marginTop: 11, textAlign: "center" },
  reviewList: { gap: 13, marginTop: 14 },
  actionError: { alignItems: "flex-start", backgroundColor: "#F4E3D6", borderRadius: 14, flexDirection: "row", gap: 8, padding: 12 },
  actionErrorText: { color: colors.error, flex: 1, fontFamily: bodyFont, fontSize: 11, fontWeight: "700", lineHeight: 16 },
  addButton: { alignItems: "center", alignSelf: "stretch", borderColor: colors.line, borderRadius: 15, borderStyle: "dashed", borderWidth: 1, flexDirection: "row", gap: 7, justifyContent: "center", marginTop: 13, minHeight: 48, padding: 12 },
  addButtonText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  secondaryButton: { alignItems: "center", alignSelf: "stretch", borderColor: colors.espresso, borderRadius: 16, borderWidth: 1, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 10, minHeight: 52, padding: 13 },
  secondaryText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 13, fontWeight: "800" },
});
