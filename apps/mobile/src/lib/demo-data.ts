import type { AnalysisJob, SavedPlace } from "./types";

export const demoPlaces: SavedPlace[] = [
  {
    id: "demo-subko",
    google_place_id: "demo-subko-place-id",
    name: "Subko Mary Lodge",
    formatted_address: "Mary Lodge, Bandra West, Mumbai",
    latitude: 19.0608,
    longitude: 72.8347,
    google_maps_uri: "",
    primary_type: "cafe",
    dishes: [{ name: "Sea Salt Latte" }, { name: "Pod-to-Bar Croissant" }],
    cuisines: ["Coffee", "Bakery"],
    occasion_tags: ["coffee", "work friendly"],
    reel_url: "https://www.instagram.com/reel/demo/",
    creator_handle: "@coffeeandcities",
    saved_at: new Date().toISOString(),
  },
  {
    id: "demo-bombay-canteen",
    google_place_id: "demo-bombay-canteen-place-id",
    name: "The Bombay Canteen",
    formatted_address: "Kamala Mills, Lower Parel, Mumbai",
    latitude: 19.0033,
    longitude: 72.8277,
    google_maps_uri: "",
    primary_type: "restaurant",
    dishes: [{ name: "Ghee Roast Chicken" }, { name: "Seasonal Chaat" }],
    cuisines: ["Modern Indian"],
    occasion_tags: ["date night", "dinner"],
    reel_url: "https://www.instagram.com/reel/demo/",
    creator_handle: "@mumbaifoodtrail",
    saved_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: "demo-veronicas",
    google_place_id: "demo-veronicas-place-id",
    name: "Veronica's",
    formatted_address: "Ranwar, Bandra West, Mumbai",
    latitude: 19.0614,
    longitude: 72.8336,
    google_maps_uri: "",
    primary_type: "sandwich_shop",
    dishes: [{ name: "The Avo Show" }, { name: "Hot Chicken Sandwich" }],
    cuisines: ["Sandwiches"],
    occasion_tags: ["lunch", "casual"],
    reel_url: "https://www.instagram.com/reel/demo/",
    creator_handle: "@things2doinmumbai",
    saved_at: new Date(Date.now() - 172800000).toISOString(),
  },
];

const demoJobs = new Map<string, { started: number; reelUrl: string }>();

export function createDemoJob(reelUrl: string): AnalysisJob {
  const id = `demo-${Date.now()}`;
  demoJobs.set(id, { started: Date.now(), reelUrl });
  return { id, reel_url: reelUrl, status: "queued", stage: "Reading shared reel", progress: 8 };
}

export function getDemoJob(id: string): AnalysisJob {
  const job = demoJobs.get(id);
  if (!job) throw new Error("Demo analysis expired. Share the reel again.");
  const elapsed = Date.now() - job.started;
  if (elapsed < 1200) return { id, reel_url: job.reelUrl, status: "processing", stage: "Reading caption, audio & frames", progress: 28 };
  if (elapsed < 2500) return { id, reel_url: job.reelUrl, status: "processing", stage: "Extracting restaurant facts", progress: 64 };
  if (elapsed < 3600) return { id, reel_url: job.reelUrl, status: "processing", stage: "Resolving exact Google Place ID", progress: 88 };
  const place = demoPlaces[0];
  return {
    id,
    reel_url: job.reelUrl,
    status: "completed",
    stage: "Ready",
    progress: 100,
    result: {
      source: { url: job.reelUrl, creator_handle: place.creator_handle },
      exact_place_count: 1,
      unresolved_count: 0,
      warnings: ["Demo mode uses sample analysis until API credentials are configured."],
      restaurants: [
        {
          extraction: {
            name: place.name,
            city: "Mumbai",
            area: "Bandra West",
            dishes: place.dishes,
            cuisines: place.cuisines,
            occasion_tags: place.occasion_tags,
          },
          place_resolution: {
            status: "exact",
            confidence: 0.96,
            candidates: [],
            exact_place: {
              place_id: place.google_place_id,
              name: place.name,
              formatted_address: place.formatted_address,
              latitude: place.latitude,
              longitude: place.longitude,
              google_maps_uri: "",
              score: 178,
            },
            reason: "Demo: exact name, area, and city matched one place.",
          },
        },
      ],
    },
  };
}
