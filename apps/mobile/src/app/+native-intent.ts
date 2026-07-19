import { getSharedPayloads } from "expo-sharing";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (new URL(path).hostname === "expo-sharing") {
      const sharedValues = getSharedPayloads()
        .map((payload) => payload.value.trim())
        .filter(Boolean);
      const query = sharedValues.length
        ? `?shared=${encodeURIComponent(JSON.stringify(sharedValues))}`
        : "";
      return `/handle-share${query}`;
    }
    return path;
  } catch {
    return "/";
  }
}
