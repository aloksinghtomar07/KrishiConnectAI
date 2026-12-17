import { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Database, ExternalLink, Info, RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import type {
  ForecastCrop,
  ForecastRegion,
  Language,
  QualityGrade,
} from "../types/agri";
import { generatePricePrediction } from "../utils/agriLogic";
import { t } from "../utils/i18n";
import type { MandiApiResponse } from "../utils/mandiLogic";

interface PricePredictionEngineProps {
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
const GRADES: QualityGrade[] = ["Grade A", "Grade B", "Organic Certified"];

function formatSourceNames(sources: Array<"agmarknet" | "enam">): string {
  return sources
    .map((s) => (s === "agmarknet" ? "Agmarknet" : "eNAM"))
    .join(" + ");
}

export function PricePredictionEngine({ language }: PricePredictionEngineProps) {
  const [crop, setCrop] = useState<ForecastCrop>("Tomato");
  const [region, setRegion] = useState<ForecastRegion>("Bhopal");
  const [grade, setGrade] = useState<QualityGrade>("Grade A");

  const [mandiData, setMandiData] = useState<MandiApiResponse | null>(null);
  const [mandiLoading, setMandiLoading] = useState<boolean>(true);
  const [mandiError, setMandiError] = useState<string>("");

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiStrategy, setAiStrategy] = useState<{
    strategySummary: string;
    timingReason: string;
    storageOrGradeTip: string;
    sources?: Array<{ url: string; title?: string }>;
  } | null>(null);

  const fetchMandiFeed = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      setMandiLoading(true);
      setMandiError("");
      try {
        const params = new URLSearchParams({
          commodity: crop,
          district: region,
          limit: "15",
        });
        if (forceRefresh) {
          params.set("refresh", "1");
        }
        const res = await fetch(`/api/mandi/prices?${params.toString()}`, {
          signal,
        });
        const data = (await res.json()) as MandiApiResponse;
        if (signal?.aborted) return;
        if (!res.ok) {
          setMandiData(null);
          setMandiError(data.error || `Mandi API error (HTTP ${res.status})`);
        } else {
          setMandiData(data);
          setMandiError("");
        }
      } catch (err) {
        if (signal?.aborted) return;
        setMandiData(null);
        setMandiError(
          err instanceof Error
            ? err.message
            : "Network error reaching live mandi service."
        );
      } finally {
        if (!signal?.aborted) {
          setMandiLoading(false);
        }
      }
    },
    [crop, region]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchMandiFeed(false, controller.signal);
    return () => controller.abort();
  }, [fetchMandiFeed]);

  const isLiveMandiActive = Boolean(
    mandiData?.configured &&
      mandiData.averageModalPerKg &&
      mandiData.averageModalPerKg > 0 &&
      mandiData.records.length > 0
  );

  const liveReferencePricePerKg = isLiveMandiActive
    ? mandiData!.averageModalPerKg
    : null;

  const prediction = generatePricePrediction(
    crop,
    region,
    grade,
    liveReferencePricePerKg
  );

  const activeSourceLabel =
    mandiData && mandiData.sourcesActive.length > 0
      ? formatSourceNames(mandiData.sourcesActive)
      : "Agmarknet";

  async function handleGeneratePriceStrategy() {
    setAiLoading(true);
    setAiError("");
    try {
      const res = await fetch("/api/ai/price-advisory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crop,
          region,
          grade,
          currentReferencePrice: prediction.currentReferencePrice,
          predicted7dPrice: prediction.predicted7dPrice,
          predicted14dPrice: prediction.predicted14dPrice,
          confidencePct: prediction.confidencePct,
          sellingWindow: prediction.sellingWindow,
          expectedGainPct: prediction.expectedGainPct,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || "Unable to fetch price strategy.");
      } else {
        setAiStrategy(data);
      }
    } catch {
      setAiError("Network error calling AI pricing advisor.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {t(language, "pricingTitle")}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live APMC Agmarknet & eNAM benchmark feed combined with Gradient Boosting / Random Forest trajectory projections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mandiLoading ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 border border-slate-200 text-slate-700 rounded-lg">
              <Database className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Checking Live Agmarknet / eNAM Feed...</span>
            </div>
          ) : mandiError ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-50 border border-red-200 text-red-800 rounded-lg">
              <Info className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
              <span>Live Feed Unavailable · Simulated Fallback Active</span>
            </div>
          ) : isLiveMandiActive ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-[#14532D] rounded-lg">
              <Database className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
              <span>
                Live {activeSourceLabel} Feed ·{" "}
                {new Date(mandiData!.fetchedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg">
              <Info className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
              <span>{t(language, "simulatedBadge")}</span>
            </div>
          )}

          <button
            type="button"
            disabled={mandiLoading}
            onClick={() => fetchMandiFeed(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14532D] bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${mandiLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh Live Feed</span>
          </button>
        </div>
      </div>

      {/* Inputs */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="pr-crop" className="block text-xs font-semibold text-slate-700 mb-1">
            Select Crop
          </label>
          <select
            id="pr-crop"
            value={crop}
            onChange={(e) => {
              setCrop(e.target.value as ForecastCrop);
              setAiStrategy(null);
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
          <label htmlFor="pr-region" className="block text-xs font-semibold text-slate-700 mb-1">
            Market Region
          </label>
          <select
            id="pr-region"
            value={region}
            onChange={(e) => {
              setRegion(e.target.value as ForecastRegion);
              setAiStrategy(null);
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
          <label htmlFor="pr-grade" className="block text-xs font-semibold text-slate-700 mb-1">
            Quality Grade
          </label>
          <select
            id="pr-grade"
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value as QualityGrade);
              setAiStrategy(null);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Clear Visual Separation: Reference Market Price vs AI Predicted Price */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            Reference Market Price (Baseline)
          </div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            ₹{prediction.currentReferencePrice}/kg
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {isLiveMandiActive
              ? `Live ${activeSourceLabel} Modal · ${mandiData!.records.length} mandi lots`
              : `Simulated Mandi Benchmark · ${region}`}
          </div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-[#14532D]">
            AI Predicted (7d / 14d)
          </div>
          <div className="font-mono text-2xl font-bold text-[#14532D] mt-1 tabular-nums">
            ₹{prediction.predicted7dPrice} → ₹{prediction.predicted14dPrice}/kg
          </div>
          <div className="text-[11px] text-[#16A34A] font-mono mt-0.5">
            Range: ₹{prediction.minRange}–₹{prediction.maxRange}/kg
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">
            Model Confidence Score
          </div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {prediction.confidencePct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Gradient Boosting Ensemble {isLiveMandiActive ? "(Live-Anchored)" : "(Demo)"}
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-amber-900 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
            <span>Recommended Selling Window</span>
          </div>
          <div className="font-display text-lg font-bold text-[#0F172A] mt-1">
            {prediction.sellingWindow}
          </div>
          <div className="text-xs font-mono text-amber-900 mt-0.5">
            {prediction.expectedGainPct >= 0
              ? `+${prediction.expectedGainPct}% projected gain`
              : `${prediction.expectedGainPct}% projected dip`}
          </div>
        </div>
      </div>

      {/* Price Trajectory Chart & AI Strategy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Historical Reference Actuals vs. AI Predicted Trajectory (₹/kg)
          </h2>
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={prediction.trajectory} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="dayLabel" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} domain={["auto", "auto"]} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid #E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Line
                  type="monotone"
                  dataKey="historicalPrice"
                  name="Reference Actuals (₹/kg)"
                  stroke="#0F172A"
                  strokeWidth={2.5}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="predictedPrice"
                  name="AI Predicted Price (₹/kg)"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="upperBound"
                  name="Upper Bound (₹/kg)"
                  stroke="#D97706"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Cross-City Price Comparison Table */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Cross-City Price Comparison ({crop})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500">
                  <th className="py-2 pr-3">City</th>
                  <th className="py-2 px-2">Ref Price</th>
                  <th className="py-2 px-2">7d Pred</th>
                  <th className="py-2 px-2">Spread</th>
                  <th className="py-2 pl-2 text-right">Demand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prediction.cityComparison.map((row) => (
                  <tr key={row.city} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-[#0F172A]">{row.city}</td>
                    <td className="py-2.5 px-2 font-mono tabular-nums">₹{row.referencePrice}</td>
                    <td className="py-2.5 px-2 font-mono font-bold text-[#14532D] tabular-nums">
                      ₹{row.predicted7d}
                    </td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-[#16A34A]">
                      {row.spreadPct >= 0 ? `+${row.spreadPct}%` : `${row.spreadPct}%`}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-700">{row.demandLevel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleGeneratePriceStrategy}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#14532D] hover:bg-[#166534] rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>{aiLoading ? "Analyzing Price Window..." : "Get Gemini Selling Strategy"}</span>
            </button>
            {aiError && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {aiError}
              </div>
            )}
            {aiStrategy && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs space-y-1.5 text-slate-700">
                <p className="font-semibold text-[#14532D]">{aiStrategy.strategySummary}</p>
                <p>
                  <strong>Timing:</strong> {aiStrategy.timingReason}
                </p>
                <p>
                  <strong>Quality Tip:</strong> {aiStrategy.storageOrGradeTip}
                </p>
                {aiStrategy.sources && aiStrategy.sources.length > 0 && (
                  <div className="pt-1.5 border-t border-emerald-200 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-[#14532D]">
                      Live Web Grounding Sources
                    </div>
                    <div className="flex flex-col gap-1">
                      {aiStrategy.sources.slice(0, 3).map((src, idx) => (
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
        </section>
      </div>

      {/* Live APMC Mandi & eNAM Arrivals Feed */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Live APMC Mandi & eNAM Arrivals ({crop})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Official daily APMC modal rates from data.gov.in Agmarknet and partner eNAM auctions (converted from ₹/quintal to ₹/kg).
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 tabular-nums">
            {isLiveMandiActive
              ? `Avg Modal: ₹${mandiData!.averageModalPerKg}/kg · ${mandiData!.records.length} markets`
              : mandiData?.configured
                ? `Active Sources: ${activeSourceLabel}`
                : "Source Status: Demo Fallback"}
          </div>
        </div>

        {mandiLoading ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Loading live mandi arrivals">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-9 bg-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : mandiError ? (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-red-800">
              <strong className="font-semibold">Live Mandi API Error:</strong> {mandiError}
            </div>
            <button
              type="button"
              onClick={() => fetchMandiFeed(true)}
              className="px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-50 cursor-pointer"
            >
              Retry Feed
            </button>
          </div>
        ) : mandiData && !mandiData.configured ? (
          <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-amber-950 space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
              <span>Live Agmarknet / eNAM APIs Ready for Connection</span>
            </div>
            <p className="text-amber-900/90 leading-relaxed">
              {mandiData.message ||
                "Add DATA_GOV_IN_API_KEY (and optional institutional ENAM_API_BASE_URL + ENAM_API_TOKEN) in Settings > Secrets to stream live APMC mandi prices and eNAM arrivals here."}
            </p>
            <p className="text-[11px] font-mono text-amber-800">
              Current baseline & projections above use Simulated / Demo Market Data until credentials are configured.
            </p>
          </div>
        ) : mandiData && mandiData.records.length === 0 ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
            <p className="text-xs font-semibold text-slate-800">
              No live APMC arrivals reported today for {mandiData.commodity} in {region}.
            </p>
            <p className="text-[11px] text-slate-500">
              Try switching region or refreshing the live feed later in the mandi trading window.
            </p>
          </div>
        ) : mandiData && mandiData.records.length > 0 ? (
          <div className="overflow-x-auto">
            {mandiData.message && (
              <div className="mb-3 p-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                {mandiData.message}
              </div>
            )}
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-semibold text-slate-500">
                  <th className="py-2 pr-3">Market (Source)</th>
                  <th className="py-2 px-2">District / State</th>
                  <th className="py-2 px-2">Variety · Grade</th>
                  <th className="py-2 px-2">Min / Modal / Max (₹/kg)</th>
                  <th className="py-2 px-2">Arrivals</th>
                  <th className="py-2 pl-2 text-right">Arrival Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mandiData.records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-[#0F172A]">{rec.market}</div>
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wide rounded bg-slate-100 text-slate-700">
                        {rec.source === "enam" ? "eNAM" : "Agmarknet"}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-700">
                      {rec.district}, {rec.state}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600">
                      {rec.variety} · {rec.grade}
                    </td>
                    <td className="py-2.5 px-2 font-mono tabular-nums">
                      <div className="text-[#14532D] font-bold">
                        ₹{rec.minPricePerKg} / ₹{rec.modalPricePerKg} / ₹{rec.maxPricePerKg}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        ₹{rec.minPricePerQuintal}–₹{rec.maxPricePerQuintal}/qtl
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-slate-700">
                      {rec.arrivalsTonnes ? `${rec.arrivalsTonnes} t` : "—"}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-600">
                      {rec.arrivalDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}

