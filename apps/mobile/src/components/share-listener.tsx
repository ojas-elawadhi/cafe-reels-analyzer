import { useIncomingShare } from "expo-sharing";
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";

export function ShareListener() {
  const { sharedPayloads } = useIncomingShare();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (sharedPayloads.length > 0 && pathname !== "/handle-share") {
      router.push("/handle-share");
    }
  }, [pathname, router, sharedPayloads]);

  return null;
}
