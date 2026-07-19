import { useEffect, useMemo, useRef, useState } from "react";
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

const fallbackCenter = { latitude: 19.076, longitude: 72.8777 };

function hasValidCoordinate(place: SavedPlace) {
  return Number.isFinite(place.latitude)
    && Number.isFinite(place.longitude)
    && place.latitude >= -90
    && place.latitude <= 90
    && place.longitude >= -180
    && place.longitude <= 180
    && (place.latitude !== 0 || place.longitude !== 0);
}

export function FoodMap({ places, selectedId, onSelect, showUserLocation }: Props) {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const mappablePlaces = useMemo(() => places.filter(hasValidCoordinate), [places]);
  const center = mappablePlaces[0] ?? fallbackCenter;
  const useGoogleMaps = Platform.OS === "android"
    || (Platform.OS === "ios" && Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY));

  useEffect(() => {
    if (!mapReady || !mappablePlaces.length) return;

    const frame = requestAnimationFrame(() => {
      const coordinates = mappablePlaces.map(({ latitude, longitude }) => ({ latitude, longitude }));
      if (coordinates.length === 1) {
        mapRef.current?.animateToRegion(
          { ...coordinates[0], latitudeDelta: 0.035, longitudeDelta: 0.035 },
          450,
        );
        return;
      }
      mapRef.current?.fitToCoordinates(coordinates, {
        animated: true,
        edgePadding: { top: 210, right: 44, bottom: 230, left: 44 },
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [mapReady, mappablePlaces]);

  return (
    <MapView
      ref={mapRef}
      provider={useGoogleMaps ? PROVIDER_GOOGLE : undefined}
      style={StyleSheet.absoluteFill}
      initialRegion={{ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.13, longitudeDelta: 0.13 }}
      onMapReady={() => setMapReady(true)}
      showsUserLocation={showUserLocation}
      showsMyLocationButton={false}
      toolbarEnabled={false}
    >
      {mappablePlaces.map((place) => (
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
