# Laponia

Explore Alesjaure, Tjäktja and Sälka on one 20 × 30 km WebGL 2 map of Kungsleden. Use Node 22.12+ and run `npm ci` then `npm run dev`. For a standalone page, run `npm run build` and open `dist/Laponia.html`.

## Explore

Select a hut label or its button to fly to the buildings. **Overview** frames the corridor. The wave button moves to the Alesjaure lakeshore. Drag to orbit, right-drag to pan, double-click to focus and scroll or pinch to zoom.

The weather button cycles between live conditions and clear, rain and snow previews. [Open-Meteo](https://open-meteo.com/) conditions refresh every 15 minutes for the selected hut, using Alesjaure for the overview. Season is independent. Map settings control season, trails, roads and water.

## Geography and detail

Six adjoining 10 km sections use [Mapzen Terrarium](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) elevation data at 31.25 m mesh spacing. Close views extend the terrain 10 km beyond each edge with a 125 m mesh from the same elevation source. The skyline follows this terrain. Snow cover, haze and cloud shapes are illustrative. [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply mapped paths, roads, water and buildings via Overpass, including the [Tjäktja hut position](https://www.openstreetmap.org/node/1356403681). Orange follows mapped Kungsleden segments. Line widths are exaggerated.

Each site uses the same timber cabin and vegetation renderer. Nearby building outlines inform placement, rotation and dimensions, with illustrative layouts when data is missing. Architecture, plants and rocks are artistic approximations. This diorama is unsuitable for navigation.

[Cozy Water](https://github.com/LeanEntropy/cozywater) runs near the unfrozen Alesjaure lake when enabled and available. Other waters follow terrain using the regional renderer. Map settings show the active renderer. Winter shows ice.

## Local data

Before dev and build, `prepare.js` caches terrain, map extracts and 2K textures from Poly Haven [Mossy Rock](https://polyhaven.com/a/mossy_rock) and [Weathered Planks](https://polyhaven.com/a/weathered_planks) in the ignored scans directory. Cached assets are embedded in the build. Remove cached files to refresh them. Review data-provider terms and attribution before publishing.

`setup-water.js` tries to install Cozy Water 0.4.4 from npm or its GitHub release into a private directory sharing Three.js with the app. Restart dev or rebuild online to retry installation.

Run `npm test` for geometry, projection, map classification, terrain and shader checks. The adapter test uses a stub. Verify visual output in a WebGL 2 browser.

## Photographic references

The Three.js models use exterior photographs from the Swedish Tourist Association as visual references. No gallery photos are bundled.

- [Alesjaure](https://www.swedishtouristassociation.com/facilities/stf-alesjaure-mountain-cabin/images/) shows dark vertical boarding, red window surrounds, grey standing-seam roofs, clustered flues and plank approaches (gallery images 11985516 and 11985514).
- [Tjäktja](https://www.swedishtouristassociation.com/facilities/stf-tjaktja-mountain-cabin/images/) shows sparsely vegetated stony ground, a dark lodge and lighter timber outbuilding (11982244, 11982239 and 11982241).
- [Sälka](https://www.swedishtouristassociation.com/facilities/stf-salka-mountain-cabin/images/) shows long low buildings with pale shutters, narrow paired windows and picnic benches (7187017 and 7610930).

The references inform site-level details. They do not establish which façade belongs to every footprint. Door orientation, window counts, heights, deck lengths and furniture placement are inferred. Small outbuildings absent from the map extract are omitted.
