import { useIncomingShare } from "expo-sharing";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";

export function ShareListener() {
  const { sharedPayloads } = useIncomingShare();
  const pathname = usePathname();
  const router = useRouter();
  const handledPayload = useRef<string | undefined>(undefined);
  const payloadSignature = sharedPayloads
    .map((payload) => `${payload.shareType ?? "text"}:${payload.value ?? ""}`)
    .join("|");

  useEffect(() => {
    if (!payloadSignature) {
      handledPayload.current = undefined;
      return;
    }
    if (handledPayload.current === payloadSignature) return;
    handledPayload.current = payloadSignature;
    if (pathname !== "/handle-share") {
      router.push("/handle-share");
    }
  }, [pathname, payloadSignature, router]);

  return null;
}
