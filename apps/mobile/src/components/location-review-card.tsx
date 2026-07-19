import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { bodyFont, colors, displayFont } from "@/constants/app-theme";
import type { PlaceCandidate } from "@/lib/types";

type Props = {
  position: number;
  extractedName?: string | null;
  extractedLocation?: string;
  evidenceSources: string[];
  query: string;
  candidates: PlaceCandidate[];
  selectedPlaceId?: string;
  exactPlace?: PlaceCandidate | null;
  isSearching: boolean;
  error?: string;
  onQueryChange: (value: string) => void;
  onSearch: (nearMe: boolean) => void;
  onSelect: (candidate: PlaceCandidate) => void;
};

export function LocationReviewCard({
  position,
  extractedName,
  extractedLocation,
  evidenceSources,
  query,
  candidates,
  selectedPlaceId,
  exactPlace,
  isSearching,
  error,
  onQueryChange,
  onSearch,
  onSelect,
}: Props) {
  const title = exactPlace?.name ?? extractedName ?? "Restaurant not identified";

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.number}><Text style={styles.numberText}>{position}</Text></View>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>{title}</Text>
          {!!extractedLocation && !exactPlace && <Text style={styles.locationHint}>{extractedLocation}</Text>}
        </View>
        <View style={[styles.status, exactPlace ? styles.exactStatus : styles.reviewStatus]}>
          <Ionicons name={exactPlace ? "checkmark" : "pencil"} size={12} color={colors.espresso} />
          <Text style={styles.statusText}>{exactPlace ? "SAVED" : "REVIEW"}</Text>
        </View>
      </View>

      {evidenceSources.length > 0 && (
        <View style={styles.sources}>
          {evidenceSources.map((source) => (
            <View key={source} style={styles.sourceChip}>
              <Text style={styles.sourceText}>{source}</Text>
            </View>
          ))}
        </View>
      )}

      {exactPlace ? (
        <View style={styles.savedPlace}>
          <Ionicons name="location" size={18} color={colors.sage} />
          <Text style={styles.savedAddress}>{exactPlace.formatted_address}</Text>
        </View>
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
              {candidates.map((candidate, candidateIndex) => {
                const selected = selectedPlaceId === candidate.place_id;
                return (
                  <Pressable
                    key={candidate.place_id}
                    onPress={() => onSelect(candidate)}
                    style={({ pressed }) => [
                      styles.candidate,
                      selected && styles.candidateSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected && <View style={styles.radioDot} />}
                    </View>
                    <View style={styles.candidateCopy}>
                      <View style={styles.candidateTitleRow}>
                        <Text numberOfLines={2} style={styles.candidateName}>{candidate.name}</Text>
                        {candidateIndex === 0 && <Text style={styles.bestMatch}>BEST MATCH</Text>}
                      </View>
                      <Text style={styles.candidateAddress}>{candidate.formatted_address}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={styles.empty}>Edit the search above to find the correct branch.</Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 24, borderWidth: 1, padding: 18 },
  cardHeader: { alignItems: "flex-start", flexDirection: "row", gap: 11 },
  number: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 16, height: 32, justifyContent: "center", width: 32 },
  numberText: { color: colors.cream, fontFamily: bodyFont, fontSize: 12, fontWeight: "900" },
  headingCopy: { flex: 1 },
  title: { color: colors.ink, fontFamily: displayFont, fontSize: 21, fontWeight: "700", lineHeight: 25 },
  locationHint: { color: colors.muted, fontFamily: bodyFont, fontSize: 12, lineHeight: 17, marginTop: 3 },
  status: { alignItems: "center", borderRadius: 999, flexDirection: "row", gap: 4, paddingHorizontal: 8, paddingVertical: 6 },
  exactStatus: { backgroundColor: "#DDE9DE" },
  reviewStatus: { backgroundColor: "#F9DFA9" },
  statusText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 0.7 },
  sources: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 13 },
  sourceChip: { backgroundColor: "#EEE4D5", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  sourceText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 9, fontWeight: "800" },
  savedPlace: { alignItems: "flex-start", borderTopColor: colors.line, borderTopWidth: 1, flexDirection: "row", gap: 8, marginTop: 15, paddingTop: 14 },
  savedAddress: { color: colors.muted, flex: 1, fontFamily: bodyFont, fontSize: 13, lineHeight: 19 },
  label: { color: colors.tomato, fontFamily: bodyFont, fontSize: 8, fontWeight: "900", letterSpacing: 1.1, marginTop: 17 },
  input: { backgroundColor: colors.cream, borderColor: colors.line, borderRadius: 14, borderWidth: 1, color: colors.ink, fontFamily: bodyFont, fontSize: 14, marginTop: 7, minHeight: 50, paddingHorizontal: 14, paddingVertical: 12 },
  searchActions: { flexDirection: "row", gap: 8, marginTop: 9 },
  searchButton: { alignItems: "center", backgroundColor: colors.espresso, borderRadius: 12, flex: 1, flexDirection: "row", gap: 7, justifyContent: "center", minHeight: 44, padding: 10 },
  searchButtonText: { color: colors.cream, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  nearButton: { alignItems: "center", borderColor: colors.espresso, borderRadius: 12, borderWidth: 1, flex: 1, flexDirection: "row", gap: 7, justifyContent: "center", minHeight: 44, padding: 10 },
  nearButtonText: { color: colors.espresso, fontFamily: bodyFont, fontSize: 12, fontWeight: "800" },
  pressed: { opacity: 0.78 },
  error: { color: colors.error, fontFamily: bodyFont, fontSize: 11, lineHeight: 16, marginTop: 10 },
  candidates: { gap: 8, marginTop: 2 },
  candidate: { alignItems: "flex-start", borderColor: colors.line, borderRadius: 15, borderWidth: 1, flexDirection: "row", gap: 10, padding: 12 },
  candidateSelected: { backgroundColor: "#EDF3EA", borderColor: colors.sage, borderWidth: 2, padding: 11 },
  radio: { alignItems: "center", borderColor: colors.muted, borderRadius: 10, borderWidth: 1.5, height: 20, justifyContent: "center", marginTop: 2, width: 20 },
  radioSelected: { borderColor: colors.sage },
  radioDot: { backgroundColor: colors.sage, borderRadius: 5, height: 10, width: 10 },
  candidateCopy: { flex: 1 },
  candidateTitleRow: { alignItems: "flex-start", flexDirection: "row", gap: 7, justifyContent: "space-between" },
  candidateName: { color: colors.ink, flex: 1, fontFamily: bodyFont, fontSize: 13, fontWeight: "800", lineHeight: 18 },
  bestMatch: { color: colors.tomato, fontFamily: bodyFont, fontSize: 7, fontWeight: "900", letterSpacing: 0.6, marginTop: 2 },
  candidateAddress: { color: colors.muted, fontFamily: bodyFont, fontSize: 11, lineHeight: 16, marginTop: 3 },
  empty: { color: colors.muted, fontFamily: bodyFont, fontSize: 11, fontStyle: "italic", lineHeight: 16, marginTop: 12 },
});
