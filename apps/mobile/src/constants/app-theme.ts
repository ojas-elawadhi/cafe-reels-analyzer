import { Platform } from "react-native";

export const colors = {
  cream: "#F7F0E4",
  paper: "#FFF9EF",
  ink: "#17130F",
  espresso: "#2A1E17",
  saffron: "#F5A623",
  tomato: "#E85D3F",
  sage: "#8DAA91",
  muted: "#81766C",
  line: "#DED3C3",
  white: "#FFFFFF",
  error: "#A73B2B",
};

export const displayFont = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia" });
export const bodyFont = Platform.select({ ios: "Avenir Next", android: "sans-serif", default: "system-ui" });

export const shadow = {
  shadowColor: colors.ink,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.12,
  shadowRadius: 18,
  elevation: 5,
};
