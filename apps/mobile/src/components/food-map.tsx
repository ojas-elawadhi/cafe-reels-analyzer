import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { colors } from "@/constants/app-theme";
import type { SavedPlace } from "@/lib/types";

type Props = {
  places: SavedPlace[];
  selectedId?: string;
  onSelect: (place: SavedPlace) => void;
  showUserLocation?: boolean;
  fullscreen?: boolean;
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

export function FoodMap({ places, selectedId, onSelect, showUserLocation, fullscreen = false }: Props) {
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
        edgePadding: fullscreen
          ? { top: 72, right: 32, bottom: 72, left: 32 }
          : { top: 210, right: 44, bottom: 196, left: 44 },
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [fullscreen, mapReady, mappablePlaces]);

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
        <Marker
          accessibilityLabel={`${place.name} map marker`}
          key={place.id}
          coordinate={{ latitude: place.latitude, longitude: place.longitude }}
          onPress={() => onSelect(place)}
          pinColor={selectedId === place.id ? colors.tomato : colors.espresso}
          tracksViewChanges={false}
          zIndex={selectedId === place.id ? 2 : 1}
        />
      ))}
    </MapView>
  );
}
