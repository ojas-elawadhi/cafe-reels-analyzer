const androidGoogleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;
const iosGoogleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY;

const config = {
  name: "Cafe Reels Analyzer",
  slug: "cafe-reels-analyzer",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "cafereels",
  userInterfaceStyle: "light",

  extra: {
    eas: {
      projectId: "b26ee5ea-2709-42c9-a1cc-3c5b0c0e7ff6",
    },
  },

  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.ojase.cafereelsanalyzer",
  },
  android: {
    package: "com.ojase.cafereelsanalyzer",
    adaptiveIcon: {
      backgroundColor: "#F7F0E4",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-dev-client",
    [
      "expo-sharing",
      {
        android: {
          enabled: true,
          singleShareMimeTypes: ["text/plain"],
        },
        ios: { enabled: false },
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Cafe Reels uses your location only to show saved places nearby.",
      },
    ],
    [
      "react-native-maps",
      {
        ...(androidGoogleMapsApiKey ? { androidGoogleMapsApiKey } : {}),
        ...(iosGoogleMapsApiKey ? { iosGoogleMapsApiKey } : {}),
      },
    ],
    [
      "expo-splash-screen",
      {
        backgroundColor: "#F7F0E4",
        image: "./assets/images/splash-icon.png",
        imageWidth: 96,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

module.exports = config;
