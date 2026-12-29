---
name: Atlas
colors:
  ink: "#0c1030"
  land: "#232a63"
  border: "#3a438a"
  deck: "#1b2154"
  deck-raised: "#2a3275"
  line: "#4b56a6"
  yellow: "#ffd91a"
  white: "#ffffff"
  soft: "#c9d0ff"
  sea-foam: "#8fe3ff"
  patchwork: ["#e5267d", "#ff6a13", "#7b3ff2", "#00a88f", "#1f6bff", "#d92b2b"]
typography:
  family: Gabarito Variable (self-hosted)
  weights: [500, 700, 800, 900]
---

# Atlas design

**Idea.** Your country lights up as you travel it. Fun, nostalgic (a school political map, toy vehicles), dark and bold.

**Colour.** Midnight blue is unvisited. The six patchwork colours belong only to places that have been reached, and no two neighbours share one. Yellow means "act" or "you were here". White carries names. Colours are flat: no gradients, glows or glass.

**Type.** One family. The date shows month and year, never the day. It is the largest thing on screen, up to 5.5rem at weight 900. City names use 800 with an ink outline, so they read on any colour. Minor cities use 500.

**Routes.** An ink band with a patterned line inside. Pattern, not colour alone, tells them apart: car solid yellow, bus long yellow dashes, motorbike yellow dash-dot, bicycle yellow dots, on foot short yellow dashes, train white sleepers, plane white dots, ferry a pale blue wave. All of them live in `src/map/lines.ts`, and the trips list and trip form reuse them, so the list is also the key. Routes are impressions, never real roads: they bend past cities they skip and away from each other. Short routes claim their place first and are drawn on top; long ones go around.

**Hierarchy.** The trip being replayed is drawn at full strength with larger names. At rest that is the latest trip. Older trips step back but keep their pattern. Pointing at a city brings its routes forward. Routes fade out behind the date.

**Names.** Every visited city is named when zoomed into its country, on a leader line if it must move. Names slide clear of the vehicle's path; one still underneath disappears until it has passed, never the two ends of the journey. Major cities give way first. At world scale only the ends of the journey are named, or one city per country.

**Toys.** Vehicles are flat toys with one ink outline, drawn in code in `src/map/vehicles.ts`. The train is seen from above: engine and coaches stay coupled from the first moment and bend with the track. The rest are side-on. Cars and buses sit on the road at its angle, cyclists lean no more than about 50 degrees and motorbikes 30, and the road ends beneath the back wheel. The boat bobs, the walker walks. Each trip in the list carries its least usual vehicle.

**Motion.** One signature: on first arrival in a country, colour ripples outward from the arrival city, state by state. Supporting motion explains something: vehicles travel, cities pop on arrival, the date rolls, the camera moves only between countries. Ease out hard (`cubic-bezier(0.16, 1, 0.3, 1)`), no bounce. Nothing blocks input. With reduced motion, playback steps from stop to stop and the camera cuts.

**Layout.** The map is the page. No pop-ups for results: they and undo appear inside the panel in use. Errors are the exception: a white toast above the playback bar, clear of the panel, that fades after a few seconds, waits while pointed at, and can be closed. Recap title and date top left, three buttons top right, playback along the bottom: a calendar of all 12 months at equal width, one dot per journey, so busy and quiet months show at a glance. With several years it shows years instead. Forms and lists slide in at the right and the map reframes beside them. No stat tiles, badges or scores.

**Words.** Plain and short. Never "unlocked", "level" or "streak".

**Cities not visited.** Context only. At most four faint anchors per country; others brighten while a journey passes them, then fade out. State lines stay, state names never show.
