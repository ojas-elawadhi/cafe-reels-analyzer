import { useQuery } from "@tanstack/react-query";

import { listPlaces } from "./api";

export function usePlaces() {
  return useQuery({
    queryKey: ["places"],
    queryFn: listPlaces,
    staleTime: 30_000,
  });
}
