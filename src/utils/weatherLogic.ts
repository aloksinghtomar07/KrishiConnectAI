import type { WeatherScenario } from "../types/agri";

export interface CityCoordinates {
  city: string;
  latitude: number;
  longitude: number;
  state: string;
}

export interface OpenMeteoRawResponse {
  latitude?: number;
  longitude?: number;
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_sum?: number[];
    precipitation_probability_max?: number[];
  };
}

export interface DailyWeatherPoint {
  date: string;
  weatherCode: number;
  conditionLabel: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationMm: number;
  precipProbabilityPct: number;
}

export interface NormalizedWeatherReport {
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  source: "open-meteo";
  fetchedAt: string;
  current: {
    temperatureC: number;
    humidityPct: number;
    precipitationMm: number;
    windSpeedKmh: number;
    weatherCode: number;
    conditionLabel: string;
  };
  daily: DailyWeatherPoint[];
  derivedScenario: Exclude<WeatherScenario, "Festive Peak">;
  transitRisk: "Low" | "Moderate" | "High";
  advisoryNote: string;
}

const CITY_COORDINATES: Record<string, CityCoordinates> = {
  bhopal: { city: "Bhopal", latitude: 23.2599, longitude: 77.4126, state: "Madhya Pradesh" },
  indore: { city: "Indore", latitude: 22.7196, longitude: 75.8577, state: "Madhya Pradesh" },
  vidisha: { city: "Vidisha", latitude: 23.5251, longitude: 77.8081, state: "Madhya Pradesh" },
  jabalpur: { city: "Jabalpur", latitude: 23.1815, longitude: 79.9864, state: "Madhya Pradesh" },
  nagpur: { city: "Nagpur", latitude: 21.1458, longitude: 79.0882, state: "Maharashtra" },
  sehore: { city: "Sehore", latitude: 23.2032, longitude: 77.0844, state: "Madhya Pradesh" },
  nashik: { city: "Nashik", latitude: 19.9975, longitude: 73.7898, state: "Maharashtra" },
  dewas: { city: "Dewas", latitude: 22.9676, longitude: 76.0534, state: "Madhya Pradesh" },
  sagar: { city: "Sagar", latitude: 23.8388, longitude: 78.7378, state: "Madhya Pradesh" },
  ujjain: { city: "Ujjain", latitude: 23.1765, longitude: 75.7885, state: "Madhya Pradesh" },
};

export function getCityCoordinates(cityName: string): CityCoordinates {
  const key = cityName.trim().toLowerCase();
  if (CITY_COORDINATES[key]) {
    return CITY_COORDINATES[key];
  }
  const partial = Object.values(CITY_COORDINATES).find((entry) =>
    key.includes(entry.city.toLowerCase())
  );
  return partial ?? CITY_COORDINATES.bhopal;
}

export function interpretWmoWeatherCode(code: number): string {
  if (code === 0) return "Clear Sky";
  if (code === 1 || code === 2) return "Partly Cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog / Mist";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 65) return "Rain";
  if (code >= 66 && code <= 67) return "Freezing Rain";
  if (code >= 80 && code <= 82) return "Rain Showers";
  if (code >= 95 && code <= 99) return "Thunderstorm";
  return "Variable Sky";
}

export function deriveWeatherScenario(
  daily: DailyWeatherPoint[],
  currentTempC: number
): Exclude<WeatherScenario, "Festive Peak"> {
  const peakMaxTemp = daily.reduce(
    (max, d) => Math.max(max, d.tempMaxC),
    currentTempC
  );
  const total7dRain = daily.reduce((sum, d) => sum + d.precipitationMm, 0);
  const hasStormOrHeavyRainCode = daily.some(
    (d) => d.weatherCode === 65 || d.weatherCode === 82 || d.weatherCode >= 95
  );

  if (total7dRain >= 35 || hasStormOrHeavyRainCode) {
    return "Heavy Monsoon";
  }
  if (peakMaxTemp >= 38 || currentTempC >= 38) {
    return "Heatwave";
  }
  return "Normal";
}

export function computeTransitRisk(
  derivedScenario: Exclude<WeatherScenario, "Festive Peak">,
  total7dRainMm: number,
  peakTempC: number
): { risk: "Low" | "Moderate" | "High"; advisoryNote: string } {
  if (derivedScenario === "Heavy Monsoon" || total7dRainMm >= 40) {
    return {
      risk: "High",
      advisoryNote:
        "Heavy rain expected in corridor—schedule covered/tarpaulin crates and buffer dispatch windows.",
    };
  }
  if (derivedScenario === "Heatwave" || peakTempC >= 38) {
    return {
      risk: "High",
      advisoryNote:
        "High daytime heat—prioritize early-morning pickup (5–8 AM) or cold-chain crates for perishables.",
    };
  }
  if (total7dRainMm >= 10 || peakTempC >= 33) {
    return {
      risk: "Moderate",
      advisoryNote:
        "Mild rain or warm afternoons—ventilate produce crates and confirm buyer dock timing.",
    };
  }
  return {
    risk: "Low",
    advisoryNote:
      "Favorable dry conditions—standard farmgate pickup and corridor transit windows apply.",
  };
}

export function normalizeOpenMeteoResponse(
  raw: OpenMeteoRawResponse,
  coords: CityCoordinates
): NormalizedWeatherReport {
  const currentTemp = Number(raw.current?.temperature_2m ?? 25);
  const currentHumidity = Number(raw.current?.relative_humidity_2m ?? 50);
  const currentPrecip = Number(raw.current?.precipitation ?? 0);
  const currentWind = Number(raw.current?.wind_speed_10m ?? 0);
  const currentCode = Number(raw.current?.weather_code ?? 0);

  const times = raw.daily?.time ?? [];
  const codes = raw.daily?.weather_code ?? [];
  const maxTemps = raw.daily?.temperature_2m_max ?? [];
  const minTemps = raw.daily?.temperature_2m_min ?? [];
  const precipSums = raw.daily?.precipitation_sum ?? [];
  const precipProbs = raw.daily?.precipitation_probability_max ?? [];

  const daily: DailyWeatherPoint[] = times.slice(0, 14).map((dateStr, idx) => {
    const code = Number(codes[idx] ?? 0);
    return {
      date: dateStr,
      weatherCode: code,
      conditionLabel: interpretWmoWeatherCode(code),
      tempMaxC: Math.round(Number(maxTemps[idx] ?? currentTemp) * 10) / 10,
      tempMinC: Math.round(Number(minTemps[idx] ?? currentTemp - 8) * 10) / 10,
      precipitationMm: Math.round(Number(precipSums[idx] ?? 0) * 10) / 10,
      precipProbabilityPct: Math.round(Number(precipProbs[idx] ?? 0)),
    };
  });

  const derivedScenario = deriveWeatherScenario(daily, currentTemp);
  const totalRain = daily.reduce((s, d) => s + d.precipitationMm, 0);
  const peakTemp = daily.reduce((m, d) => Math.max(m, d.tempMaxC), currentTemp);
  const { risk, advisoryNote } = computeTransitRisk(
    derivedScenario,
    totalRain,
    peakTemp
  );

  return {
    city: coords.city,
    state: coords.state,
    latitude: coords.latitude,
    longitude: coords.longitude,
    source: "open-meteo",
    fetchedAt: new Date().toISOString(),
    current: {
      temperatureC: Math.round(currentTemp * 10) / 10,
      humidityPct: Math.round(currentHumidity),
      precipitationMm: Math.round(currentPrecip * 10) / 10,
      windSpeedKmh: Math.round(currentWind * 10) / 10,
      weatherCode: currentCode,
      conditionLabel: interpretWmoWeatherCode(currentCode),
    },
    daily,
    derivedScenario,
    transitRisk: risk,
    advisoryNote,
  };
}
