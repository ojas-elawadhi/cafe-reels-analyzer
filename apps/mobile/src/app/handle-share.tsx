import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useIncomingShare } from "expo-sharing";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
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

const reelPattern = /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:reel|reels)\/([A-Za-z0-9_-]+)/i;

function extractReelUrl(values: string[]) {
  for (const value of values) {
    const match = value.match(reelPattern);
    if (match) return `https://www.instagram.com/reel/${match[1]}/`;
  }
  return undefined;
}

function parseRoutedShareValues(value: string | string[] | undefined) {
  const entries = Array.isArray(value) ? value : value ? [value] : [];
  return entries.flatMap((entry) => {
    try {
      const parsed: unknown = JSON.parse(entry);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string")
        : [];
    } catch {
      return [entry];
    }
  });
}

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

const unidentifiedRestaurantNames = new Set([
  "not identified",
  "restaurant not identified",
  "restaurant unknown",
  "unknown",
  "unknown restaurant",
]);

const analysisSteps = [
  "Collecting reel details",
  "Understanding the places",
  "Matching exact locations",
  "Preparing map links",
] as const;

function getActiveAnalysisStep(progress: number) {
  if (progress >= 82) return 3;
  if (progress >= 55) return 2;
  if (progress >= 25) return 1;
  return 0;
}

function hasIdentifiedRestaurant(
  restaurant: NonNullable<AnalysisJob["result"]>["restaurants"][number],
) {
  const name = restaurant.extraction.name?.trim().toLowerCase();
  return Boolean(name && !unidentifiedRestaurantNames.has(name));
}

function preferredPlaceId(
  restaurant: NonNullable<AnalysisJob["result"]>["restaurants"][number],
) {
  return restaurant.place_resolution.exact_place?.place_id
    ?? restaurant.place_resolution.candidates[0]?.place_id;
}

export default function HandleShareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ shared?: string | string[] }>();
  const queryClient = useQueryClient();
  const {
    sharedPayloads,
    resolvedSharedPayloads,
    clearSharedPayloads,
    error: shareError,
    isResolving,
    refreshSharePayloads,
  } = useIncomingShare();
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
  const [activityPulse] = useState(() => new Animated.Value(0));
  const [orbitSpin] = useState(() => new Animated.Value(0));

  const routedShareValues = useMemo(
    () => parseRoutedShareValues(params.shared),
    [params.shared],
  );
  const incomingShareValues = useMemo(
    () => [
      ...routedShareValues,
      ...sharedPayloads.map((payload) => payload.value),
      ...resolvedSharedPayloads.flatMap((payload) => [payload.value, payload.contentUri]
        .filter((value): value is string => typeof value === "string" && value.length > 0)),
    ],
    [resolvedSharedPayloads, routedShareValues, sharedPayloads],
  );
  const reelUrl = useMemo(() => extractReelUrl(incomingShareValues), [incomingShareValues]);
  const hasIncomingShare = incomingShareValues.length > 0;
  const incomingShareError = !reelUrl && shareError
    ? "The shared Instagram link could not be opened. Try Copy link in Instagram, then share it again."
    : undefined;

  useEffect(() => {
    refreshSharePayloads();
  }, [refreshSharePayloads]);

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
    if (hasIncomingShare && !reelUrl && !isResolving && !shareError) {
      const timer = setTimeout(() => {
        setError("The shared content does not contain a public Instagram Reel URL.");
        clearSharedPayloads();
      }, 750);
      return () => clearTimeout(timer);
    }
  }, [clearSharedPayloads, hasIncomingShare, isResolving, reelUrl, shareError]);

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
      if (!hasIdentifiedRestaurant(restaurant)) return;
      const exactPlace = restaurant.place_resolution.exact_place;
      initial[String(index)] = {
        query: extractionQuery(restaurant),
        candidates: restaurant.place_resolution.candidates,
        selectedPlaceId: preferredPlaceId(restaurant),
        isEditing: !exactPlace,
        isSearching: false,
      };
    });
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
        selectedPlaceId: candidates[0]?.place_id,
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
  const identifiedRestaurantCount = restaurants.filter(hasIdentifiedRestaurant).length;
  const activeRestaurants = restaurants
    .map((restaurant, index) => ({ restaurant, restaurantIndex: index }))
    .filter(({ restaurant, restaurantIndex }) => (
      hasIdentifiedRestaurant(restaurant)
      && !removedKeys.includes(String(restaurantIndex))
    ));
  const activeManualKeys = manualKeys.filter((key) => !removedKeys.includes(key));
  const noIdentifiedResults = identifiedRestaurantCount === 0 && activeManualKeys.length === 0;
  const selectedCount = Object.entries(reviews).filter(
    ([key, review]) => !removedKeys.includes(key) && review.selectedPlaceId,
  ).length;
  const reviewCount = Math.max(
    0,
    activeRestaurants.length + activeManualKeys.length - selectedCount,
  );
  const isOpeningSharedLink = hasIncomingShare && !reelUrl && !error && !incomingShareError;
  const isReviewScreen = Boolean(terminal && job.status !== "failed" && !error);
  const boundedProgress = Math.max(0, Math.min(100, job?.progress ?? 0));
  const activeAnalysisStep = job
    ? getActiveAnalysisStep(boundedProgress)
    : isOpeningSharedLink
      ? 0
      : -1;
  const isFlowActive = Boolean(!terminal && !error && (job || isOpeningSharedLink));

  useEffect(() => {
    activityPulse.setValue(0);
    orbitSpin.setValue(0);
    if (!isFlowActive) return;

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(activityPulse, {
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          toValue: 1,
          useNativeDriver: true,
        }),
        Animated.timing(activityPulse, {
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          toValue: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    const orbitAnimation = Animated.loop(
      Animated.timing(orbitSpin, {
        duration: 2400,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      }),
    );

    pulseAnimation.start();
    orbitAnimation.start();
    return () => {
      pulseAnimation.stop();
      orbitAnimation.stop();
    };
  }, [activityPulse, isFlowActive, orbitSpin]);

  const pulseOpacity = activityPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.18, 0.62],
  });
  const pulseScale = activityPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.82, 1.18],
  });
  const orbitRotation = orbitSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topbar}>
        <Pressable onPress={leaveAnalysis} style={styles.close}>
          <Ionicons name="close" size={23} color={colors.ink} />
        </Pressable>
        <Text style={styles.brand}>CAFE REELS</Text>
        <View style={styles.closePlaceholder} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, isReviewScreen && styles.reviewContent]}
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
      >
        {!terminal && !error && (
          <>
            <View style={styles.orbit}>
              <View style={styles.orbitInner}><Ionicons name="restaurant" size={34} color={colors.saffron} /></View>
              <Animated.View style={[styles.scanOrbit, { transform: [{ rotate: orbitRotation }] }]}>
                <View style={styles.scanDot} />
              </Animated.View>
            </View>
            <Text style={styles.eyebrow}>{job ? "MAKING YOUR FOOD MAP" : "TURNING A REEL INTO PLACES"}</Text>
            <Text style={styles.title}>{job ? "Building your food map" : isOpeningSharedLink ? "Opening shared reel" : "Waiting for a shared reel"}</Text>
            <Text style={styles.body}>{job ? "We are organizing the reel, understanding its places, and preparing exact map links for you." : isOpeningSharedLink ? "Instagram shared a redirect link. We are opening it to find the original public Reel." : "Open a public food reel in Instagram, tap Share, then choose Cafe Reels Analyzer."}</Text>
            {job && (
              <View style={styles.progressBlock} accessibilityLabel={`Analysis progress ${boundedProgress} percent`}>
                <View style={styles.progressMeta}>
                  <Text style={styles.progressEyebrow}>ANALYSIS PROGRESS</Text>
                  <Text style={styles.progressLabel}>{boundedProgress}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressBar, { width: `${boundedProgress}%` }]} />
                </View>
              </View>
            )}
            <View style={styles.steps} accessibilityLabel="Reel analysis steps">
              <View style={styles.flowHeader}>
                <Text style={styles.flowHeaderText}>FROM REEL TO MAP</Text>
                <Text style={[styles.flowState, isFlowActive && styles.flowStateActive]}>
                  {job ? "IN PROGRESS" : isOpeningSharedLink ? "OPENING" : "READY"}
                </Text>
              </View>
              {analysisSteps.map((step, index) => {
                const isCompleted = Boolean(job && index < activeAnalysisStep);
                const isActive = index === activeAnalysisStep;
                const stateLabel = isCompleted ? "Completed" : isActive ? "Working" : "Upcoming";

                return (
                  <View
                    accessible
                    accessibilityLabel={`${step}. ${stateLabel}`}
                    accessibilityLiveRegion={isActive ? "polite" : "none"}
                    key={step}
                    style={[styles.step, isActive && styles.stepActive]}
                  >
                    {isActive && (
                      <Animated.View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          styles.stepActiveGlow,
                          { opacity: pulseOpacity },
                        ]}
                      />
                    )}
                    <View style={styles.stepRail}>
                      {index > 0 && (
                        <View
                          style={[
                            styles.stepConnector,
                            styles.stepConnectorTop,
                            job && index <= activeAnalysisStep && styles.stepConnectorCompleted,
                          ]}
                        />
                      )}
                      {index < analysisSteps.length - 1 && (
                        <View
                          style={[
                            styles.stepConnector,
                            styles.stepConnectorBottom,
                            isCompleted && styles.stepConnectorCompleted,
                          ]}
                        />
                      )}
                      {isCompleted ? (
                        <View style={[styles.stepNode, styles.stepNodeCompleted]}>
                          <Ionicons name="checkmark" size={14} color={colors.white} />
                        </View>
                      ) : isActive ? (
                        <View style={styles.activeNodeWrap}>
                          <Animated.View
                            style={[
                              styles.activeNodePulse,
                              { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
                            ]}
                          />
                          <View style={[styles.stepNode, styles.stepNodeActive]}>
                            <View style={styles.stepNodeCore} />
                          </View>
                        </View>
                      ) : (
                        <View style={styles.stepNode}>
                          <Text style={styles.stepNumber}>{index + 1}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.stepText, isActive && styles.stepTextActive, isCompleted && styles.stepTextCompleted]}>
                      {step}
                    </Text>
                    {isActive && <Text style={styles.stepWorking}>WORKING</Text>}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {(error || incomingShareError || job?.status === "failed") && (
          <View style={styles.resultCard}>
            <View style={[styles.resultIcon, styles.errorIcon]}><Ionicons name="alert" size={28} color={colors.cream} /></View>
            <Text style={styles.resultTitle}>This reel could not be analyzed</Text>
            <Text style={styles.resultBody}>{error ?? incomingShareError ?? job?.error ?? "Instagram may have blocked the public reel temporarily."}</Text>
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
              <View style={styles.reviewHeader}>
                <View style={[styles.reviewStatusIcon, reviewCount ? styles.reviewIcon : styles.savedIcon]}>
                  <Ionicons
                    name={reviewCount ? "location" : "checkmark-done"}
                    size={19}
                    color={colors.espresso}
                  />
                </View>
                <View style={styles.reviewHeaderCopy}>
                  <Text style={styles.reviewEyebrow}>
                    {activeRestaurants.length
                      ? `${activeRestaurants.length} LOCATION${activeRestaurants.length === 1 ? "" : "S"} KEPT`
                      : noIdentifiedResults
                        ? "NO RESTAURANTS IDENTIFIED"
                        : "MANUAL LOCATION SEARCH"}
                  </Text>
                  <Text style={styles.reviewTitle}>
                    {noIdentifiedResults
                      ? "Nothing to review"
                      : !activeRestaurants.length && !activeManualKeys.length
                      ? "No locations selected"
                      : reviewCount
                        ? `${reviewCount} need your choice`
                        : `${selectedCount} ready to save`}
                  </Text>
                </View>
              </View>
              <Text style={styles.reviewBody}>
                {noIdentifiedResults
                  ? "No restaurant name was identified, so no review cards were added."
                  : "Review every detected place before saving. You can edit a matched Google Place, remove a location, or search for a different branch."}
              </Text>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{selectedCount}</Text>
                  <Text style={styles.summaryLabel}>READY</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue}>{reviewCount}</Text>
                  <Text style={styles.summaryLabel}>TO REVIEW</Text>
                </View>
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
                  selectedPlaceId: preferredPlaceId(restaurant),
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
          </View>
        )}
      </ScrollView>

      {isReviewScreen && (
        <View style={styles.reviewActionDock}>
          {selectedCount > 0 && (
            <Pressable
              disabled={isSaving}
              onPress={saveSelections}
              style={({ pressed }) => [
                styles.primaryButton,
                styles.reviewPrimaryButton,
                pressed && !isSaving && styles.buttonPressed,
                isSaving && styles.buttonDisabled,
              ]}
            >
              <Ionicons name="location" size={18} color={colors.cream} />
              <Text style={styles.primaryText}>{isSaving ? "Saving exact places…" : `Save ${selectedCount} selected location${selectedCount === 1 ? "" : "s"}`}</Text>
            </Pressable>
          )}
          <Pressable
            disabled={isSaving}
            onPress={leaveAnalysis}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && !isSaving && styles.buttonPressed,
              isSaving && styles.buttonDisabled,
            ]}
          >
            <Ionicons name="close" size={17} color={colors.espresso} />
            <Text style={styles.secondaryText}>Go Back without saving</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.cream, flex: 1 },
  scroll: { flex: 1 },
  topbar: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 4 },
  close: { alignItems: "center", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 22, borderWidth: 1, height: 44, justifyContent: "center", width: 44 },
  closePlaceholder: { width: 44 },
  brand: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  content: { alignItems: "center", flexGrow: 1, padding: 24, paddingBottom: 50 },
  reviewContent: { paddingBottom: 24, paddingHorizontal: 16, paddingTop: 8 },
  orbit: { alignItems: "center", borderColor: colors.line, borderRadius: 65, borderStyle: "dashed", borderWidth: 2, height: 130, justifyContent: "center", marginTop: 28, width: 130 },
  orbitInner: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 43, height: 86, justifyContent: "center", width: 86 },
  scanOrbit: { height: 130, left: -2, position: "absolute", top: -2, width: 130 },
  scanDot: { backgroundColor: colors.tomato, borderColor: colors.cream, borderRadius: 10, borderWidth: 3, height: 20, position: "absolute", right: 3, top: 20, width: 20 },
  eyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 9, fontWeight: "900", letterSpacing: 1.6, marginTop: 24 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 32, fontWeight: "700", lineHeight: 37, marginTop: 7, textAlign: "center" },
  body: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 10, maxWidth: 340, textAlign: "center" },
  progressBlock: { alignSelf: "stretch", marginTop: 22 },
  progressMeta: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 7 },
  progressEyebrow: { color: colors.muted, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1.2 },
  progressTrack: { backgroundColor: colors.line, borderRadius: 4, height: 7, overflow: "hidden", width: "100%" },
  progressBar: { backgroundColor: colors.tomato, borderRadius: 4, height: 7 },
  progressLabel: { color: colors.tomato, fontFamily: bodyFont, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  steps: { alignSelf: "stretch", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 20, borderWidth: 1, elevation: 2, marginTop: 15, overflow: "hidden", paddingBottom: 8, shadowColor: colors.ink, shadowOffset: { height: 4, width: 0 }, shadowOpacity: 0.07, shadowRadius: 10 },
  flowHeader: { alignItems: "center", borderBottomColor: colors.line, borderBottomWidth: 1, flexDirection: "row", justifyContent: "space-between", marginBottom: 2, paddingHorizontal: 16, paddingVertical: 11 },
  flowHeaderText: { color: colors.muted, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1.25 },
  flowState: { color: colors.muted, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 0.9 },
  flowStateActive: { color: colors.tomato },
  step: { alignItems: "center", flexDirection: "row", minHeight: 52, overflow: "hidden", paddingHorizontal: 13, position: "relative" },
  stepActive: { backgroundColor: "#FFF5DF" },
  stepActiveGlow: { backgroundColor: "#FFE6AD" },
  stepRail: { alignItems: "center", alignSelf: "stretch", justifyContent: "center", marginRight: 10, position: "relative", width: 30 },
  stepConnector: { backgroundColor: colors.line, left: 14, position: "absolute", width: 2 },
  stepConnectorTop: { bottom: "50%", top: -2 },
  stepConnectorBottom: { bottom: -2, top: "50%" },
  stepConnectorCompleted: { backgroundColor: colors.sage },
  stepNode: { alignItems: "center", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 11, borderWidth: 1.5, height: 22, justifyContent: "center", width: 22, zIndex: 2 },
  stepNodeCompleted: { backgroundColor: colors.sage, borderColor: colors.sage },
  activeNodeWrap: { alignItems: "center", height: 30, justifyContent: "center", width: 30, zIndex: 2 },
  activeNodePulse: { backgroundColor: colors.saffron, borderRadius: 15, height: 30, position: "absolute", width: 30 },
  stepNodeActive: { backgroundColor: colors.saffron, borderColor: colors.paper },
  stepNodeCore: { backgroundColor: colors.espresso, borderRadius: 4, height: 8, width: 8 },
  stepNumber: { color: colors.muted, fontFamily: bodyFont, fontSize: 9, fontWeight: "800" },
  stepText: { color: colors.muted, flex: 1, fontFamily: bodyFont, fontSize: 13, fontWeight: "700" },
  stepTextActive: { color: colors.espresso, fontWeight: "900" },
  stepTextCompleted: { color: colors.espresso },
  stepWorking: { color: colors.tomato, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 0.9, marginLeft: 8 },
  resultCard: { alignSelf: "stretch", backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 26, borderWidth: 1, marginTop: 44, padding: 22 },
  resultIcon: { alignItems: "center", backgroundColor: colors.saffron, borderRadius: 26, height: 52, justifyContent: "center", width: 52 },
  errorIcon: { backgroundColor: colors.error },
  reviewIcon: { backgroundColor: colors.saffron },
  savedIcon: { backgroundColor: "#DDE9DE" },
  resultTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 30, fontWeight: "700", lineHeight: 35, marginTop: 16 },
  resultBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 14, lineHeight: 21, marginTop: 10 },
  primaryButton: { alignItems: "center", alignSelf: "stretch", backgroundColor: colors.espresso, borderRadius: 16, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 18, minHeight: 56, padding: 14 },
  reviewPrimaryButton: { borderRadius: 14, marginTop: 0, minHeight: 48, padding: 11 },
  primaryText: { color: colors.cream, fontFamily: bodyFont, fontSize: 14, fontWeight: "800", textAlign: "center" },
  buttonPressed: { opacity: 0.8 },
  buttonDisabled: { opacity: 0.58 },
  reviewShell: { alignSelf: "stretch", marginTop: 2 },
  reviewIntro: { backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 18, borderWidth: 1, padding: 14 },
  reviewHeader: { alignItems: "center", flexDirection: "row", gap: 11 },
  reviewStatusIcon: { alignItems: "center", borderRadius: 18, height: 36, justifyContent: "center", width: 36 },
  reviewHeaderCopy: { flex: 1 },
  reviewEyebrow: { color: colors.tomato, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1.15 },
  reviewTitle: { color: colors.ink, fontFamily: displayFont, fontSize: 23, fontWeight: "700", lineHeight: 27, marginTop: 2 },
  reviewBody: { color: colors.muted, fontFamily: bodyFont, fontSize: 11, lineHeight: 16, marginTop: 9 },
  summaryRow: { alignItems: "center", backgroundColor: colors.cream, borderRadius: 11, flexDirection: "row", marginTop: 10, minHeight: 38, paddingVertical: 5 },
  summaryItem: { alignItems: "baseline", flex: 1, flexDirection: "row", gap: 6, justifyContent: "center" },
  summaryValue: { color: colors.ink, fontFamily: displayFont, fontSize: 18, fontWeight: "700", lineHeight: 22 },
  summaryLabel: { color: colors.muted, fontFamily: bodyFont, fontSize: 7, fontWeight: "900", letterSpacing: 0.9 },
  summaryDivider: { backgroundColor: colors.line, height: 20, width: 1 },
  removedNote: { color: colors.error, fontFamily: bodyFont, fontSize: 9, fontWeight: "700", lineHeight: 13, marginTop: 8, textAlign: "center" },
  reviewList: { gap: 9, marginTop: 9 },
  actionError: { alignItems: "flex-start", backgroundColor: "#F4E3D6", borderRadius: 12, flexDirection: "row", gap: 7, padding: 10 },
  actionErrorText: { color: colors.error, flex: 1, fontFamily: bodyFont, fontSize: 11, fontWeight: "700", lineHeight: 16 },
  addButton: { alignItems: "center", alignSelf: "stretch", borderColor: colors.line, borderRadius: 13, borderStyle: "dashed", borderWidth: 1, flexDirection: "row", gap: 7, justifyContent: "center", marginTop: 10, minHeight: 44, padding: 10 },
  addButtonText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  reviewActionDock: { backgroundColor: colors.paper, borderTopColor: colors.line, borderTopWidth: 1, elevation: 12, gap: 8, paddingBottom: 10, paddingHorizontal: 16, paddingTop: 10, shadowColor: colors.ink, shadowOffset: { height: -4, width: 0 }, shadowOpacity: 0.08, shadowRadius: 10 },
  secondaryButton: { alignItems: "center", alignSelf: "stretch", borderColor: colors.espresso, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 8, justifyContent: "center", minHeight: 46, padding: 11 },
  secondaryText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 13, fontWeight: "800" },
});
