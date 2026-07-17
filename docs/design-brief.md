# Mobile design brief

## Objective

Create an Android-first food discovery app that turns Instagram Reel shares into verified restaurant pins. The experience must feel instant, trustworthy, and clearly distinguish exact Google Place matches from unresolved Reels.

## Audience

Urban Indian diners who discover cafés and restaurants through Instagram, especially English, Hindi, and Hinglish content.

## Aesthetic direction

An editorial late-night food guide rather than a generic utility dashboard: espresso-black surfaces, warm parchment cards, saffron highlights, tomato-red actions, and restrained sage status accents. Maps remain visually dominant while cards feel like tactile menu slips.

## Structure

- Map home with greeting, search, food-intent chips, exact pins, and a selected-place card.
- Saved list with search, dish/category filters, exact/unresolved state, and source Reel context.
- Share-processing screen with evidence-stage progress and a clear exact-match outcome.
- Place detail with dishes, source evidence, address, and an exact Google Maps action.
- Profile/system screen with privacy, processing guarantees, and integration status.

## Typography

Use platform serif faces for editorial display text and platform sans-serif for interface copy. Favor strong contrast and compact labels over oversized marketing typography.

## Memorable element

The exact-match seal: a small saffron target mark used consistently on verified pins and place cards. Unresolved items never receive the seal or a map pin.

## Image needs

No external stock imagery. Use map data, color blocks, system icons, and source thumbnails only when a live backend provides a permitted remote URL.

## Constraints

- Expo SDK 57 and Expo Router.
- Android incoming `text/plain` share intent.
- Exact Google Place IDs only; no generic Maps search URLs.
- Fully usable demo mode without credentials.
- Accessible tap targets and readable contrast.
