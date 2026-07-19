export type Dish = {
  name: string;
  price?: number | null;
  currency?: string | null;
  evidence_refs?: string[];
};

export type SavedPlace = {
  id: string;
  google_place_id: string;
  name: string;
  formatted_address: string;
  latitude: number;
  longitude: number;
  google_maps_uri: string;
  primary_type?: string | null;
  dishes: Dish[];
  cuisines: string[];
  occasion_tags: string[];
  reel_url: string;
  creator_handle?: string | null;
  saved_at: string;
};

export type PlaceCandidate = {
  place_id: string;
  name: string;
  formatted_address: string;
  latitude: number;
  longitude: number;
  google_maps_uri: string;
  primary_type?: string | null;
  business_status?: string | null;
  score: number;
};

export type PlaceResolution = {
  status: "exact" | "ambiguous" | "not_found";
  confidence: number;
  exact_place?: PlaceCandidate | null;
  candidates: PlaceCandidate[];
  reason: string;
};

export type AnalysisResult = {
  source: { url: string; creator_handle?: string | null };
  restaurants: {
    extraction: {
      name?: string | null;
      city?: string | null;
      area?: string | null;
      address_hint?: string | null;
      instagram_handle?: string | null;
      dishes: Dish[];
      cuisines: string[];
      occasion_tags: string[];
      evidence_refs?: string[];
    };
    place_resolution: PlaceResolution;
  }[];
  exact_place_count: number;
  unresolved_count: number;
  warnings: string[];
};

export type PlaceSelection = {
  restaurant_index: number | null;
  place_id: string;
  search_query?: string;
};

export type AnalysisJob = {
  id: string;
  reel_url: string;
  status: "queued" | "processing" | "needs_review" | "completed" | "failed";
  stage: string;
  progress: number;
  result?: AnalysisResult | null;
  error?: string | null;
};
