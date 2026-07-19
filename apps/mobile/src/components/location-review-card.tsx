import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import type { PlaceCandidate } from "@/lib/types";

type Props = {
  position: number;
  extractedName?: string | null;
  extractedLocation?: string;
  query: string;
  candidates: PlaceCandidate[];
  selectedPlaceId?: string;
  exactPlace?: PlaceCandidate | null;
  isEditing: boolean;
  isSearching: boolean;
  error?: string;
  onQueryChange: (value: string) => void;
  onSearch: (nearMe: boolean) => void;
  onSelect: (candidate: PlaceCandidate) => void;
  onEdit?: () => void;
  onCancelEdit?: () => void;
  onRemove: () => void;
};

function getVisibleCandidates(candidates: PlaceCandidate[], selectedPlaceId?: string) {
  const firstCandidates = candidates.slice(0, 3);
  if (!selectedPlaceId || firstCandidates.some((candidate) => candidate.place_id === selectedPlaceId)) {
    return firstCandidates;
  }

  const selectedCandidate = candidates.find((candidate) => candidate.place_id === selectedPlaceId);
  return selectedCandidate
    ? [...candidates.slice(0, 2), selectedCandidate]
    : firstCandidates;
}

export function LocationReviewCard({
  position,
  extractedName,
  extractedLocation,
  query,
  candidates,
  selectedPlaceId,
  exactPlace,
  isEditing,
  isSearching,
  error,
  onQueryChange,
  onSearch,
  onSelect,
  onEdit,
  onCancelEdit,
  onRemove,
}: Props) {
  const title = exactPlace?.name ?? extractedName ?? "Restaurant not identified";
  const showSearch = !exactPlace || isEditing;
  const statusLabel = exactPlace && !isEditing ? "MATCHED" : isEditing ? "EDITING" : "REVIEW";
  const visibleCandidates = getVisibleCandidates(candidates, selectedPlaceId);
  const bestMatchPlaceId = candidates[0]?.place_id;

  const openInMaps = async (url: string) => {
    await Linking.openURL(url);
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.number}><Text style={styles.numberText}>{position}</Text></View>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>{title}</Text>
          {!!extractedLocation && !exactPlace && <Text style={styles.locationHint}>{extractedLocation}</Text>}
        </View>
        <View style={styles.headerActions}>
          <View style={[styles.status, exactPlace && !isEditing ? styles.exactStatus : styles.reviewStatus]}>
            <Ionicons name={exactPlace && !isEditing ? "checkmark" : "pencil"} size={12} color={colors.espresso} />
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
          <Pressable
            accessibilityLabel="Remove location"
            hitSlop={8}
            onPress={onRemove}
            style={styles.removeIcon}
          >
            <Ionicons name="trash-outline" size={15} color={colors.error} />
          </Pressable>
        </View>
      </View>

      {!showSearch && exactPlace ? (
        <>
          <View style={styles.savedPlace}>
            <Ionicons name="location" size={18} color={colors.sage} />
            <Text style={styles.savedAddress}>{exactPlace.formatted_address}</Text>
          </View>
          {!!exactPlace.google_maps_uri && (
            <Pressable
              onPress={() => openInMaps(exactPlace.google_maps_uri)}
              style={({ pressed }) => [styles.exactMapLink, pressed && styles.pressed]}
            >
              <Ionicons name="navigate" size={14} color={colors.espresso} />
              <Text style={styles.mapLinkText}>Open in Google Maps</Text>
            </Pressable>
          )}
          <View style={styles.matchActions}>
            <Pressable onPress={onEdit} style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}>
              <Ionicons name="pencil" size={15} color={colors.espresso} />
              <Text style={styles.editButtonText}>Edit location</Text>
            </Pressable>
            <Pressable onPress={onRemove} style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}>
              <Ionicons name="trash-outline" size={15} color={colors.error} />
              <Text style={styles.removeButtonText}>Remove</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.label}>RESTAURANT OR LOCATION</Text>
          <TextInput
            autoCapitalize="words"
            onChangeText={onQueryChange}
            onSubmitEditing={() => onSearch(false)}
            placeholder="Search restaurant, area or address"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            style={styles.input}
            value={query}
          />
          <View style={styles.searchActions}>
            <Pressable
              disabled={isSearching || query.trim().length < 2}
              onPress={() => onSearch(false)}
              style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}
            >
              {isSearching ? (
                <ActivityIndicator color={colors.cream} size="small" />
              ) : (
                <Ionicons name="search" size={16} color={colors.cream} />
              )}
              <Text style={styles.searchButtonText}>Search</Text>
            </Pressable>
            <Pressable
              disabled={isSearching || query.trim().length < 2}
              onPress={() => onSearch(true)}
              style={({ pressed }) => [styles.nearButton, pressed && styles.pressed]}
            >
              <Ionicons name="navigate" size={15} color={colors.espresso} />
              <Text style={styles.nearButtonText}>Near me</Text>
            </Pressable>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          {candidates.length > 0 ? (
            <View style={styles.candidates}>
              <Text style={styles.label}>CHOOSE THE EXACT GOOGLE PLACE</Text>
              {visibleCandidates.map((candidate) => {
                const selected = selectedPlaceId === candidate.place_id;
                return (
                  <View
                    key={candidate.place_id}
                    style={[
                      styles.candidate,
                      selected && styles.candidateSelected,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => onSelect(candidate)}
                      style={({ pressed }) => [styles.candidateChoice, pressed && styles.pressed]}
                    >
                      <View style={[styles.radio, selected && styles.radioSelected]}>
                        {selected && <View style={styles.radioDot} />}
                      </View>
                      <View style={styles.candidateCopy}>
                        <View style={styles.candidateTitleRow}>
                          <View style={styles.candidateNameRow}>
                            <Text numberOfLines={2} style={styles.candidateName}>{candidate.name}</Text>
                            {!!candidate.google_maps_uri && (
                              <Pressable
                                accessibilityLabel={`Open ${candidate.name} in Google Maps`}
                                accessibilityRole="link"
                                hitSlop={2}
                                onPress={(event) => {
                                  event.stopPropagation();
                                  void openInMaps(candidate.google_maps_uri);
                                }}
                                style={({ pressed }) => [styles.candidateMapButton, pressed && styles.pressed]}
                              >
                                <View style={styles.candidateMapIcon}>
                                  <Ionicons name="map" size={15} color="#4285F4" />
                                </View>
                              </Pressable>
                            )}
                          </View>
                          {candidate.place_id === bestMatchPlaceId && <Text style={styles.bestMatch}>BEST MATCH</Text>}
                        </View>
                        <Text style={styles.candidateAddress}>{candidate.formatted_address}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={styles.empty}>Edit the search above to find the correct branch.</Text>
          )}
          {!!exactPlace && isEditing && (
            <Pressable onPress={onCancelEdit} style={({ pressed }) => [styles.cancelEdit, pressed && styles.pressed]}>
              <Text style={styles.cancelEditText}>Cancel edit</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 18, borderWidth: 1, padding: 13 },
  cardHeader: { alignItems: "flex-start", flexDirection: "row", gap: 9 },
  number: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 14, height: 28, justifyContent: "center", width: 28 },
  numberText: { color: colors.cream, fontFamily: bodyFont, fontSize: 11, fontWeight: "900" },
  headingCopy: { flex: 1 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 18, fontWeight: "700", lineHeight: 21 },
  locationHint: { color: colors.muted, fontFamily: bodyFont, fontSize: 10, lineHeight: 14, marginTop: 2 },
  headerActions: { alignItems: "flex-end", gap: 5 },
  status: { alignItems: "center", borderRadius: 10, flexDirection: "row", gap: 3, minHeight: 26, paddingHorizontal: 7, paddingVertical: 4 },
  exactStatus: { backgroundColor: "#DDE9DE" },
  reviewStatus: { backgroundColor: "#F9DFA9" },
  statusText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 7, fontWeight: "900", letterSpacing: 0.6 },
  removeIcon: { alignItems: "center", borderColor: "#E8C5C0", borderRadius: 12, borderWidth: 1, height: 26, justifyContent: "center", width: 26 },
  savedPlace: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 7, marginTop: 10, paddingTop: 9 },
  savedAddress: { color: colors.muted, flex: 1, fontFamily: bodyFont, fontSize: 11, lineHeight: 16 },
  exactMapLink: { alignItems: "center", alignSelf: "flex-start", backgroundColor: colors.cream, borderColor: colors.line, borderRadius: 9, borderWidth: 1, flexDirection: "row", gap: 5, marginLeft: 24, marginTop: 5, minHeight: 40, paddingHorizontal: 9, paddingVertical: 6 },
  matchActions: { flexDirection: "row", gap: 7, marginTop: 8 },
  editButton: { alignItems: "center", borderColor: colors.espresso, borderRadius: 10, borderWidth: 1, flex: 1, flexDirection: "row", gap: 6, justifyContent: "center", minHeight: 40, padding: 8 },
  editButtonText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 11, fontWeight: "800" },
  removeButton: { alignItems: "center", borderColor: "#E8C5C0", borderRadius: 10, borderWidth: 1, flex: 1, flexDirection: "row", gap: 6, justifyContent: "center", minHeight: 40, padding: 8 },
  removeButtonText: { color: colors.error, fontFamily: bodyFont, fontSize: 11, fontWeight: "800" },
  label: { color: colors.tomato, fontFamily: bodyFont, fontSize: 7, fontWeight: "900", letterSpacing: 1, marginTop: 11 },
  input: { backgroundColor: colors.cream, borderColor: colors.line, borderRadius: 11, borderWidth: 1, color: colors.ink, fontFamily: bodyFont, fontSize: 13, marginTop: 5, minHeight: 44, paddingHorizontal: 11, paddingVertical: 9 },
  searchActions: { flexDirection: "row", gap: 7, marginTop: 7 },
  searchButton: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 10, flex: 1, flexDirection: "row", gap: 6, justifyContent: "center", minHeight: 42, padding: 8 },
  searchButtonText: { color: colors.cream, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  nearButton: { alignItems: "center", borderColor: colors.espresso, borderRadius: 10, borderWidth: 1, flex: 1, flexDirection: "row", gap: 6, justifyContent: "center", minHeight: 42, padding: 8 },
  nearButtonText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  pressed: { opacity: 0.78 },
  error: { color: colors.error, fontFamily: bodyFont, fontSize: 10, lineHeight: 14, marginTop: 7 },
  candidates: { gap: 6 },
  candidate: { borderColor: colors.line, borderRadius: 12, borderWidth: 1, padding: 8 },
  candidateSelected: { backgroundColor: "#EDF3EA", borderColor: colors.sage, borderWidth: 2, padding: 7 },
  candidateChoice: { alignItems: "flex-start", flexDirection: "row", gap: 8, minHeight: 40, paddingVertical: 3 },
  radio: { alignItems: "center", borderColor: colors.muted, borderRadius: 9, borderWidth: 1.5, height: 18, justifyContent: "center", marginTop: 1, width: 18 },
  radioSelected: { borderColor: colors.sage },
  radioDot: { backgroundColor: colors.sage, borderRadius: 4, height: 8, width: 8 },
  candidateCopy: { flex: 1 },
  candidateTitleRow: { alignItems: "center", flexDirection: "row", gap: 6, justifyContent: "space-between" },
  candidateNameRow: { alignItems: "center", flex: 1, flexDirection: "row", gap: 4 },
  candidateName: { color: colors.ink, flexShrink: 1, fontFamily: bodyFont, fontSize: 12, fontWeight: "800", lineHeight: 16 },
  bestMatch: { color: colors.tomato, fontFamily: bodyFont, fontSize: 6, fontWeight: "900", letterSpacing: 0.55, marginTop: 1 },
  candidateAddress: { color: colors.muted, fontFamily: bodyFont, fontSize: 10, lineHeight: 14, marginTop: 2 },
  candidateMapButton: { alignItems: "center", height: 40, justifyContent: "center", width: 40 },
  candidateMapIcon: { alignItems: "center", backgroundColor: "#EAF2FF", borderColor: "#C9DCF8", borderRadius: 9, borderWidth: 1, height: 28, justifyContent: "center", width: 28 },
  mapLinkText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 9, fontWeight: "800" },
  empty: { color: colors.muted, fontFamily: bodyFont, fontSize: 10, fontStyle: "italic", lineHeight: 14, marginTop: 8 },
  cancelEdit: { alignItems: "center", marginTop: 7, minHeight: 40, padding: 8 },
  cancelEditText: { color: colors.muted, fontFamily: bodyFont, fontSize: 11, fontWeight: "800", textDecorationLine: "underline" },
});
