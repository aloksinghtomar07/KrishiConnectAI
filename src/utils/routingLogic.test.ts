import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOsrmCoordinateString,
  normalizeOsrmResponse,
  projectLngLatToSvg,
} from "./routingLogic";

test("buildOsrmCoordinateString deduplicates consecutive identical hubs", () => {
  const result = buildOsrmCoordinateString([
    "Indore",
    "Sehore",
    "Bhopal",
    "Bhopal",
  ]);
  assert.deepEqual(result.dedupedCities, ["Indore", "Sehore", "Bhopal"]);
  assert.equal(result.coordParam.split(";").length, 3);
});

test("projectLngLatToSvg maps central Indian coordinates within SVG bounds", () => {
  const bhopal = projectLngLatToSvg(77.4126, 23.2599);
  assert.ok(bhopal.x > 55 && bhopal.x < 645);
  assert.ok(bhopal.y > 45 && bhopal.y < 415);
});

test("normalizeOsrmResponse converts meters/seconds to km/min and projects geometry", () => {
  const normalized = normalizeOsrmResponse(
    {
      code: "Ok",
      routes: [
        {
          distance: 188341.5,
          duration: 12609.8,
          legs: [
            { distance: 151853, duration: 10342, summary: "NH46" },
            { distance: 36488.5, duration: 2267.8, summary: "Sehore-Bhopal Rd" },
          ],
          geometry: {
            type: "LineString",
            coordinates: [
              [75.8577, 22.7196],
              [77.0844, 23.2032],
              [77.4126, 23.2599],
            ],
          },
        },
      ],
    },
    ["Indore", "Sehore", "Bhopal"]
  );

  assert.ok(normalized);
  assert.equal(normalized.totalDistanceKm, 188.3);
  assert.equal(normalized.totalDurationMinutes, 210);
  assert.equal(normalized.legs.length, 2);
  assert.equal(normalized.legs[0].fromCity, "Indore");
  assert.equal(normalized.legs[1].toCity, "Bhopal");
  assert.ok(normalized.svgPoints.includes(","));
});
