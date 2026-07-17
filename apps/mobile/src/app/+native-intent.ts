export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes("expo-sharing")) return "/handle-share";
    return path;
  } catch {
    return "/";
  }
}
