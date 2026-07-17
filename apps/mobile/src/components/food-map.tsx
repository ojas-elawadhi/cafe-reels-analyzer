import { Platform, StyleSheet, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { colors, shadow } from "@/constants/app-theme";
import type { SavedPlace } from "@/lib/types";

type Props = {
  places: SavedPlace[];
  selectedId?: string;
  onSelect: (place: SavedPlace) => void;
  showUserLocation?: boolean;
};

export function FoodMap({ places, selectedId, onSelect, showUserLocation }: Props) {
  const center = places[0] ?? { latitude: 19.076, longitude: 72.8777 };
  return (
    <MapView
      provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
      style={StyleSheet.absoluteFill}
      initialRegion={{ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.13, longitudeDelta: 0.13 }}
      showsUserLocation={showUserLocation}
      showsMyLocationButton={false}
      toolbarEnabled={false}
    >
      {places.map((place) => (
        <Marker key={place.google_place_id} coordinate={{ latitude: place.latitude, longitude: place.longitude }} onPress={() => onSelect(place)}>
          <View style={[styles.marker, selectedId === place.id && styles.markerSelected]}>
            <View style={styles.dot} />
          </View>
        </Marker>
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  marker: {
    ...shadow,
    alignItems: "center",
    backgroundColor: colors.espresso,
    borderColor: colors.paper,
    borderRadius: 18,
    borderWidth: 3,
    height: 36,
    justifyContent: "center",
    transform: [{ rotate: "45deg" }],
    width: 36,
  },
  markerSelected: { backgroundColor: colors.tomato, transform: [{ rotate: "45deg" }, { scale: 1.18 }] },
  dot: { backgroundColor: colors.saffron, borderRadius: 5, height: 10, width: 10 },
});
