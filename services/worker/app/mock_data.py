from datetime import UTC, datetime

from app.schemas import (
    AnalysisResult,
    Dish,
    EvidenceItem,
    ExtractedRestaurant,
    PlaceCandidate,
    PlaceResolution,
    ReelSource,
    RestaurantResult,
    SavedPlace,
)

DEMO_PLACES = [
    SavedPlace(
        id="demo-bombay-canteen",
        google_place_id="demo-place-1",
        name="The Bombay Canteen",
        formatted_address="Kamala Mills, Lower Parel, Mumbai",
        latitude=19.0033,
        longitude=72.8277,
        google_maps_uri="",
        primary_type="restaurant",
        dishes=[Dish(name="Ghee Roast Chicken"), Dish(name="Seasonal Chaat")],
        cuisines=["Modern Indian"],
        occasion_tags=["date night", "dinner"],
        reel_url="https://www.instagram.com/reel/demo1/",
        creator_handle="@mumbaifoodtrail",
        saved_at=datetime.now(UTC),
    ),
    SavedPlace(
        id="demo-subko",
        google_place_id="demo-place-2",
        name="Subko Mary Lodge",
        formatted_address="Bandra West, Mumbai",
        latitude=19.0608,
        longitude=72.8347,
        google_maps_uri="",
        primary_type="cafe",
        dishes=[Dish(name="Sea Salt Latte"), Dish(name="Pod-to-Bar Croissant")],
        cuisines=["Coffee", "Bakery"],
        occasion_tags=["coffee", "work friendly"],
        reel_url="https://www.instagram.com/reel/demo2/",
        creator_handle="@coffeeandcities",
        saved_at=datetime.now(UTC),
    ),
    SavedPlace(
        id="demo-veronicas",
        google_place_id="demo-place-3",
        name="Veronica's",
        formatted_address="Ranwar, Bandra West, Mumbai",
        latitude=19.0614,
        longitude=72.8336,
        google_maps_uri="",
        primary_type="sandwich_shop",
        dishes=[Dish(name="The Avo Show"), Dish(name="Hot Chicken Sandwich")],
        cuisines=["Sandwiches"],
        occasion_tags=["lunch", "casual"],
        reel_url="https://www.instagram.com/reel/demo3/",
        creator_handle="@things2doinmumbai",
        saved_at=datetime.now(UTC),
    ),
]


def build_demo_result(reel_url: str) -> AnalysisResult:
    place = DEMO_PLACES[1]
    exact = PlaceCandidate(
        place_id=place.google_place_id,
        name=place.name,
        formatted_address=place.formatted_address,
        latitude=place.latitude,
        longitude=place.longitude,
        google_maps_uri=place.google_maps_uri,
        primary_type=place.primary_type,
        business_status="OPERATIONAL",
        score=178,
    )
    extraction = ExtractedRestaurant(
        name=place.name,
        city="Mumbai",
        area="Bandra West",
        address_hint="Mary Lodge",
        instagram_handle="@subkocoffee",
        dishes=place.dishes,
        cuisines=place.cuisines,
        occasion_tags=place.occasion_tags,
        evidence_refs=["caption:1", "audio:8.2", "ocr:10.0"],
    )
    return AnalysisResult(
        source=ReelSource(url=reel_url, shortcode="demo", creator_handle="@coffeeandcities"),
        restaurants=[
            RestaurantResult(
                extraction=extraction,
                place_resolution=PlaceResolution(
                    status="ambiguous",
                    confidence=0.4,
                    candidates=[exact],
                    reason="Demo backend output is never persisted as an exact Google Place.",
                ),
            )
        ],
        evidence=[
            EvidenceItem(
                id="caption:1",
                kind="caption",
                text="Coffee and croissants at Subko, Mary Lodge.",
            ),
            EvidenceItem(
                id="audio:8.2",
                kind="audio",
                text="This is Subko at Mary Lodge in Bandra.",
                timestamp_seconds=8.2,
            ),
            EvidenceItem(
                id="ocr:10.0",
                kind="ocr",
                text="SUBKO MARY LODGE · BANDRA",
                timestamp_seconds=10.0,
            ),
        ],
        exact_place_count=0,
        unresolved_count=1,
        warnings=[
            "Mock analysis only. Configure live providers to resolve a real Google Place ID."
        ],
    )
