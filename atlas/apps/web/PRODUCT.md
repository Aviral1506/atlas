# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Delegated: React, TypeScript and Vite, as set out in SPEC.md. Data comes only through the AtlasStore interface in packages/data.

## Users
One person, on a laptop or desktop, looking back over years of their own travel. The data layer leaves room for several people later.

## Product Purpose
A world map of every city travelled to and every journey between them by car, train or plane. Success is reliving the travels: opening it and watching them unfold again in order. Adding a trip stays out of the way until wanted.

## Positioning
Works at the scale of cities and years, not streets and days. The history stays on the owner's device.

## Operating Context
Trips are entered by hand, often from memory with vague or missing dates. Google Timeline import comes later.

## Capabilities and Constraints
- Three main modes, always set explicitly per journey: car, train, plane. Other modes exist in the data.
- Dates are optional: a day, a month, a year, or nothing.
- The current day, month and year are prominent at the top of the screen. During playback the same spot shows the date being replayed (assistant's reading, not yet objected to).
- The map zooms so the current country fills most of the screen. It shows the world only for international flights or when the user zooms out. Most travel is within India.
- Zoomed into a country, it shows state or region lines and quietly marks major cities.
- A visited city lights up only when the car, train or plane reaches it. Its name appears at its location. There is no city detail view and no street-level zoom.
- State lines are stored for India and the UK only; add another country's when it is first visited. India uses its official map (geoBoundaries / DataMeet, CC BY 2.5 IN). UK data is CC BY 4.0. City data is GeoNames. All three need attribution.
- Travel data is kept separate from app code.
- Works offline after loading, with no accounts and no third-party scripts.

## Brand Commitments
Name: Atlas. Polished, fluid animation is a core requirement.
Fun and nostalgic. Dark theme with bold colours, laid out somewhat like Google Maps (this replaces the earlier "not like Google Maps" answer).
Confirmed as wrong: feeling like a dashboard or like a game. Generic AI-looking design is explicitly refused.

## Evidence on Hand
No real travel data yet. Demonstration trips must be labelled as samples and be removable.

## Product Principles
- The map and playback lead; everything else recedes.
- Never invent precision: vague dates look vague, and lines are not presented as real routes.
- No scores, streaks or achievement language.

## Accessibility & Inclusion
Keyboard usable, WCAG AA contrast, a reduced-motion alternative, and modes told apart by more than colour.
