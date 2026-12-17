import test from "node:test";
import assert from "node:assert/strict";
import {
  computeTransitRisk,
  deriveWeatherScenario,
  getCityCoordinates,
  interpretWmoWeatherCode,
  normalizeOpenMeteoResponse,
} from "./weatherLogic";

test("getCityCoordinates resolves known MP & Maharashtra hubs and defaults cleanly", () => {
  const bhopal = getCityCoordinates("Bhopal");
  assert.equal(bhopal.city, "Bhopal");
  assert.ok(bhopal.latitude > 23 && bhopal.longitude > 77);

  const sehore = getCityCoordinates("sehore ");
  assert.equal(sehore.city, "Sehore");

  const fallback = getCityCoordinates("UnknownCity");
  assert.equal(fallback.city, "Bhopal");
});

test("interpretWmoWeatherCode translates standard WMO codes", () => {
  assert.equal(interpretWmoWeatherCode(0), "Clear Sky");
  assert.equal(interpretWmoWeatherCode(63), "Rain");
  assert.equal(interpretWmoWeatherCode(95), "Thunderstorm");
});

test("deriveWeatherScenario identifies Heatwave and Heavy Monsoon from telemetry", () => {
  const hotDays = [
    {
      date: "2026-05-10",
      weatherCode: 0,
      conditionLabel: "Clear Sky",
      tempMaxC: 41.2,
      tempMinC: 27,
      precipitationMm: 0,
      precipProbabilityPct: 5,
    },
  ];
  assert.equal(deriveWeatherScenario(hotDays, 39), "Heatwave");

  const rainyDays = [
    {
      date: "2026-07-15",
      weatherCode: 65,
      conditionLabel: "Rain",
      tempMaxC: 28,
      tempMinC: 22,
      precipitationMm: 45,
      precipProbabilityPct: 90,
    },
  ];
  assert.equal(deriveWeatherScenario(rainyDays, 26), "Heavy Monsoon");
});

test("normalizeOpenMeteoResponse builds structured report with transit risk", () => {
  const coords = getCityCoordinates("Indore");
  const report = normalizeOpenMeteoResponse(
    {
      current: {
        temperature_2m: 24.4,
        relative_humidity_2m: 58,
        precipitation: 0,
        weather_code: 1,
        wind_speed_10m: 11.2,
      },
      daily: {
        time: ["2026-12-17", "2026-12-18"],
        weather_code: [1, 0],
        temperature_2m_max: [27.5, 28.0],
        temperature_2m_min: [13.2, 14.0],
        precipitation_sum: [0, 0],
        precipitation_probability_max: [5, 0],
      },
    },
    coords
  );

  assert.equal(report.city, "Indore");
  assert.equal(report.current.temperatureC, 24.4);
  assert.equal(report.current.conditionLabel, "Partly Cloudy");
  assert.equal(report.derivedScenario, "Normal");
  assert.equal(report.transitRisk, "Low");
  assert.equal(report.daily.length, 2);

  const highRisk = computeTransitRisk("Heatwave", 0, 41);
  assert.equal(highRisk.risk, "High");
});
