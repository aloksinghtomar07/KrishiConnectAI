import { useCallback, useEffect, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  CloudRain,
  Droplets,
  ExternalLink,
  Info,
  RefreshCw,
  Sparkles,
  Thermometer,
  Wind,
} from "lucide-react";
import type {
  ForecastCrop,
  ForecastHorizon,
  ForecastRegion,
  Language,
  WeatherScenario,
} from "../types/agri";
import { generateDemandForecast } from "../utils/agriLogic";
import { t } from "../utils/i18n";
import type { NormalizedWeatherReport } from "../utils/weatherLogic";

interface ForecastingStudioProps {
  language: Language;
}

const CROPS: ForecastCrop[] = [
  "Tomato",
  "Onion",
  "Potato",
  "Wheat",
  "Soybean",
  "Banana",
];
const REGIONS: ForecastRegion[] = [
  "Bhopal",
  "Indore",
  "Vidisha",
  "Jabalpur",
  "Nagpur",
];
const SCENARIOS: WeatherScenario[] = [
  "Normal",
  "Heatwave",
  "Heavy Monsoon",
  "Festive Peak",
];

export function ForecastingStudio({ language }: ForecastingStudioProps) {
  const [crop, setCrop] = useState<ForecastCrop>("Tomato");
  const [region, setRegion] = useState<ForecastRegion>("Bhopal");
  const [horizon, setHorizon] = useState<ForecastHorizon>("7d");
  const [scenario, setScenario] = useState<WeatherScenario>("Normal");
  const [autoSyncWeather, setAutoSyncWeather] = useState<boolean>(true);

  const [weatherReport, setWeatherReport] = useState<NormalizedWeatherReport | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [weatherError, setWeatherError] = useState<string>("");
  const [weatherDaysView, setWeatherDaysView] = useState<7 | 14>(7);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiReport, setAiReport] = useState<{
    headline: string;
    advisory: string;
    actionSteps: string[];
    riskNote: string;
    sources?: Array<{ url: string; title?: string }>;
  } | null>(null);

  const fetchWeather = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      setWeatherLoading(true);
      setWeatherError("");
      try {
        const params = new URLSearchParams({ city: region });
        if (forceRefresh) params.set("refresh", "1");
        const res = await fetch(`/api/weather/forecast?${params.toString()}`, {
          signal,
        });
        const data = await res.json();
        if (signal?.aborted) return;
        if (!res.ok) {
          setWeatherReport(null);
          setWeatherError(data.error || `Open-Meteo error (HTTP ${res.status})`);
        } else {
          const report = data as NormalizedWeatherReport;
          setWeatherReport(report);
          setWeatherError("");
          if (autoSyncWeather) {
            setScenario(report.derivedScenario);
          }
        }
      } catch (err) {
        if (signal?.aborted) return;
        setWeatherReport(null);
        setWeatherError(
          err instanceof Error ? err.message : "Network error fetching Open-Meteo weather."
        );
      } finally {
        if (!signal?.aborted) {
          setWeatherLoading(false);
        }
      }
    },
    [region, autoSyncWeather]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchWeather(false, controller.signal);
    return () => controller.abort();
  }, [fetchWeather]);

  const forecast = generateDemandForecast(crop, region, horizon, scenario);

  async function handleGenerateAiRecommendation() {
    setAiLoading(true);
    setAiError("");
    const liveWeatherSummary = weatherReport
      ? `${weatherReport.city}: ${weatherReport.current.temperatureC}°C, ${weatherReport.current.conditionLabel}, humidity ${weatherReport.current.humidityPct}%, wind ${weatherReport.current.windSpeedKmh} km/h, derived weather scenario=${weatherReport.derivedScenario}, transitRisk=${weatherReport.transitRisk}. ${weatherReport.advisoryNote}`
      : undefined;

    try {
      const res = await fetch("/api/ai/forecast-advisory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crop,
          region,
          horizon: horizon === "7d" ? "Weekly (7-Day)" : "Monthly (30-Day)",
          scenario,
          totalDemandKg: forecast.totalPredictedDemandKg,
          regionalSupplyKg: forecast.currentRegionalSupplyKg,
          netGapKg: forecast.netGapKg,
          status: forecast.status,
          percentChange: forecast.percentChange,
          recommendedHubs: forecast.recommendedHubs,
          liveWeatherSummary,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || "Failed to generate Gemini advisory.");
      } else {
        setAiReport(data);
      }
    } catch {
      setAiError("Network error calling Gemini forecast advisory.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header with Transparent Demo Disclaimer */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {t(language, "forecastTitle")}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare projected buyer demand against regional farmgate inventory to prevent shortages and spoilage.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg">
          <Info className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
          <span>Demo Forecasting Model (Simulated Historical & Seasonal Data)</span>
        </div>
      </div>

      {/* Controls Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label htmlFor="fc-crop" className="block text-xs font-semibold text-slate-700 mb-1">
            Select Crop
          </label>
          <select
            id="fc-crop"
            value={crop}
            onChange={(e) => {
              setCrop(e.target.value as ForecastCrop);
              setAiReport(null);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {CROPS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fc-region" className="block text-xs font-semibold text-slate-700 mb-1">
            Target City / Region
          </label>
          <select
            id="fc-region"
            value={region}
            onChange={(e) => {
              setRegion(e.target.value as ForecastRegion);
              setAiReport(null);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1">
            Forecast Horizon
          </span>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setHorizon("7d");
                setAiReport(null);
              }}
              className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                horizon === "7d" ? "bg-white text-[#14532D] shadow-xs" : "text-slate-600"
              }`}
            >
              Weekly (7-Day)
            </button>
            <button
              type="button"
              onClick={() => {
                setHorizon("30d");
                setAiReport(null);
              }}
              className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                horizon === "30d" ? "bg-white text-[#14532D] shadow-xs" : "text-slate-600"
              }`}
            >
              Monthly (30-Day)
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="fc-scenario" className="block text-xs font-semibold text-slate-700 mb-1">
            Weather / Seasonal Scenario
          </label>
          <select
            id="fc-scenario"
            value={scenario}
            onChange={(e) => {
              setAutoSyncWeather(false);
              setScenario(e.target.value as WeatherScenario);
              setAiReport(null);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {SCENARIOS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Live Open-Meteo Weather Telemetry Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Live Open-Meteo Weather Telemetry · {region}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time regional weather & 7–14 day precipitation/heat outlook powering demand and spoilage risk.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setWeatherDaysView(7)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  weatherDaysView === 7 ? "bg-white text-[#14532D] shadow-xs" : "text-slate-600"
                }`}
              >
                7-Day
              </button>
              <button
                type="button"
                onClick={() => setWeatherDaysView(14)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  weatherDaysView === 14 ? "bg-white text-[#14532D] shadow-xs" : "text-slate-600"
                }`}
              >
                14-Day
              </button>
            </div>
            {weatherReport && (
              <button
                type="button"
                onClick={() => {
                  setAutoSyncWeather(true);
                  setScenario(weatherReport.derivedScenario);
                  setAiReport(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  autoSyncWeather && scenario === weatherReport.derivedScenario
                    ? "bg-emerald-50 border-emerald-200 text-[#14532D]"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {autoSyncWeather && scenario === weatherReport.derivedScenario
                  ? `Synced: Live (${weatherReport.derivedScenario})`
                  : `Apply Live (${weatherReport.derivedScenario})`}
              </button>
            )}
            <button
              type="button"
              disabled={weatherLoading}
              onClick={() => fetchWeather(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${weatherLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh Weather</span>
            </button>
          </div>
        </div>

        {weatherLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-busy="true">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : weatherError ? (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-red-800">
            <span>
              <strong>Open-Meteo Weather Error:</strong> {weatherError}
            </span>
            <button
              type="button"
              onClick={() => fetchWeather(true)}
              className="px-2.5 py-1 bg-white border border-red-300 rounded font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : weatherReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                  <span>Current Temp</span>
                </div>
                <div className="font-mono text-lg font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {weatherReport.current.temperatureC}°C
                </div>
                <div className="text-[11px] text-slate-600">{weatherReport.current.conditionLabel}</div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Droplets className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>Humidity & Rain</span>
                </div>
                <div className="font-mono text-lg font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {weatherReport.current.humidityPct}%
                </div>
                <div className="text-[11px] font-mono text-slate-600">
                  Now: {weatherReport.current.precipitationMm} mm
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Surface Wind</span>
                </div>
                <div className="font-mono text-lg font-bold text-[#0F172A] mt-0.5 tabular-nums">
                  {weatherReport.current.windSpeedKmh} km/h
                </div>
                <div className="text-[11px] text-slate-600">
                  {weatherReport.city}, {weatherReport.state}
                </div>
              </div>

              <div
                className={`p-3 border rounded-lg ${
                  weatherReport.transitRisk === "High"
                    ? "bg-amber-50 border-amber-200"
                    : "bg-emerald-50/70 border-emerald-200"
                }`}
              >
                <div className="text-[11px] text-slate-600 flex items-center gap-1">
                  <CloudRain className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
                  <span>7-Day Agro Risk</span>
                </div>
                <div className="font-display text-base font-bold text-[#0F172A] mt-0.5">
                  {weatherReport.transitRisk} Risk
                </div>
                <div className="text-[11px] text-slate-700 line-clamp-2">
                  {weatherReport.advisoryNote}
                </div>
              </div>
            </div>

            {weatherReport.daily.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {weatherReport.daily.slice(0, weatherDaysView).map((day) => (
                  <div
                    key={day.date}
                    className="p-2.5 border border-slate-200 rounded-lg bg-slate-50/50 text-xs"
                  >
                    <div className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {day.date.slice(5)}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {day.conditionLabel}
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-[#14532D] mt-1 tabular-nums">
                      {day.tempMaxC}° / {day.tempMinC}°
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                      Rain: {day.precipitationMm} mm ({day.precipProbabilityPct}%)
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Projected Demand ({horizon === "7d" ? "7 Days" : "30 Days"})</div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {forecast.totalPredictedDemandKg.toLocaleString("en-IN")} kg
          </div>
          <div className="text-xs font-mono text-[#16A34A] mt-0.5">
            {forecast.percentChange >= 0 ? `+${forecast.percentChange}%` : `${forecast.percentChange}%`} vs baseline
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Current Regional Supply</div>
          <div className="font-mono text-2xl font-bold text-[#14532D] mt-1 tabular-nums">
            {forecast.currentRegionalSupplyKg.toLocaleString("en-IN")} kg
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Hubs: {forecast.recommendedHubs.join(", ")}
          </div>
        </div>

        <div
          className={`border rounded-xl p-4 ${
            forecast.status === "Shortage"
              ? "bg-amber-50 border-amber-200"
              : forecast.status === "Surplus"
                ? "bg-emerald-50 border-emerald-200"
                : "bg-white border-slate-200"
          }`}
        >
          <div className="text-xs text-slate-600 flex items-center gap-1.5">
            {forecast.status === "Shortage" ? (
              <AlertTriangle className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
            )}
            <span>Supply-Demand Balance: {forecast.status}</span>
          </div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {forecast.netGapKg >= 0 ? "+" : ""}
            {forecast.netGapKg.toLocaleString("en-IN")} kg
          </div>
          <div className="text-xs text-slate-600 mt-0.5">
            {forecast.status === "Shortage"
              ? "Shortage Gap Alert — Priority harvest recommended"
              : forecast.status === "Surplus"
                ? "Surplus Alert — Redirect lots to Indore / Nagpur"
                : "Regional stock matches projected consumption"}
          </div>
        </div>
      </div>

      {/* Chart & Gemini Advisory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Predicted Demand vs. Current Regional Supply ({crop} · {region})
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              {t(language, "simulatedBadge")}
            </span>
          </div>

          <div className="w-full h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={forecast.series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid #E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Area
                  type="monotone"
                  dataKey="predictedDemandKg"
                  name="Predicted Demand (kg)"
                  fill="#DCFCE7"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="regionalSupplyKg"
                  name="Regional Supply (kg)"
                  stroke="#D97706"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Plain-Language AI Recommendation Card */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Plain-Language AI Advisory
              </h2>
              <Sparkles className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
            </div>

            {/* Deterministic baseline summary always visible */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 leading-relaxed">
              <strong>Simulated Model Summary:</strong> {crop} demand in {region} under{" "}
              <em>{scenario}</em> conditions is projected at{" "}
              <strong className="font-mono">{forecast.totalPredictedDemandKg.toLocaleString("en-IN")} kg</strong>{" "}
              against <strong className="font-mono">{forecast.currentRegionalSupplyKg.toLocaleString("en-IN")} kg</strong>{" "}
              available supply ({forecast.status}). Nearby {forecast.recommendedHubs.join(" and ")}{" "}
              growers should prioritize Grade-A listings.
            </div>

            {aiError && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {aiError}
              </div>
            )}

            {aiReport && (
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2 text-xs">
                <div className="font-bold text-[#14532D]">{aiReport.headline}</div>
                <p className="text-slate-700 leading-relaxed">{aiReport.advisory}</p>
                <ul className="space-y-1 text-slate-700 list-disc pl-4">
                  {aiReport.actionSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-amber-800 pt-1 border-t border-emerald-200">
                  Risk Note: {aiReport.riskNote}
                </p>
                {aiReport.sources && aiReport.sources.length > 0 && (
                  <div className="pt-1.5 border-t border-emerald-200 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#14532D]">
                      Live Web Grounding Sources
                    </div>
                    <div className="flex flex-col gap-1">
                      {aiReport.sources.slice(0, 3).map((src, idx) => (
                        <a
                          key={idx}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#14532D] hover:underline truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{src.title || src.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerateAiRecommendation}
            className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#166534] rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>
              {aiLoading
                ? "Generating Gemini Recommendation..."
                : "Generate Live Gemini AI Advisory"}
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}
