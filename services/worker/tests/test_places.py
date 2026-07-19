from app.pipeline.places import resolve_candidates, score_candidate
from app.schemas import ExtractedRestaurant, PlaceCandidate


def candidate(place_id: str, name: str, address: str) -> PlaceCandidate:
    return PlaceCandidate(
        place_id=place_id,
        name=name,
        formatted_address=address,
        latitude=19.0,
        longitude=72.0,
        google_maps_uri=f"https://maps.example.test/exact/{place_id}",
        primary_type="restaurant",
        business_status="OPERATIONAL",
    )


def test_area_and_city_make_a_specific_branch_exact():
    extraction = ExtractedRestaurant(name="Subko", city="Mumbai", area="Bandra West")
    matching = candidate("one", "Subko", "Mary Lodge, Bandra West, Mumbai")
    other = candidate("two", "Subko", "Colaba, Mumbai")
    result = resolve_candidates(extraction, [matching, other])
    assert result.status == "exact"
    assert result.exact_place.place_id == "one"


def test_chain_without_branch_clue_is_never_exact():
    extraction = ExtractedRestaurant(name="Third Wave Coffee", city="Bengaluru")
    first = candidate("one", "Third Wave Coffee", "Indiranagar, Bengaluru")
    second = candidate("two", "Third Wave Coffee", "Koramangala, Bengaluru")
    result = resolve_candidates(extraction, [first, second])
    assert result.status == "ambiguous"
    assert result.exact_place is None


def test_city_only_can_resolve_one_unique_result():
    extraction = ExtractedRestaurant(name="Cafe Known", city="Mumbai")
    only_result = candidate("one", "Cafe Known", "Fort, Mumbai")
    result = resolve_candidates(extraction, [only_result])
    assert result.status == "exact"
    assert result.exact_place.place_id == "one"


def test_wrong_name_does_not_win_on_location_alone():
    extraction = ExtractedRestaurant(name="Veronica's", city="Mumbai", area="Bandra West")
    wrong = candidate("one", "Unrelated Restaurant", "Bandra West, Mumbai")
    score, similarity = score_candidate(extraction, wrong)
    assert similarity < 0.5
    assert score < 120


def test_google_branch_suffix_matches_exact_caption_address():
    extraction = ExtractedRestaurant(
        name="Brown's Bakery",
        city="Gurugram",
        area="Sector 50",
        address_hint="Shop B-05, Nirvana Courtyard",
        evidence_refs=["caption:0", "audio:0"],
    )
    matching = candidate(
        "nirvana",
        "Brown's Bakery - Nirvana Courtyard",
        "Shop No. B-05, Nirvana Courtyard, Sector 50, Gurugram",
    )
    other = candidate(
        "other",
        "Brown's Bakery",
        "MG Road, Sector 28, Gurugram",
    )

    result = resolve_candidates(extraction, [matching, other])

    assert result.status == "exact"
    assert result.exact_place.place_id == "nirvana"
