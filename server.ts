import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  computeAverageModalPerKg,
  mapCropToAgmarknetCommodity,
  normalizeAgmarknetRecord,
  type AgmarknetRawRecord,
  type MandiApiResponse,
  type MandiPriceRecord,
} from "./src/utils/mandiLogic.ts";
import {
  getCityCoordinates,
  normalizeOpenMeteoResponse,
  type NormalizedWeatherReport,
  type OpenMeteoRawResponse,
} from "./src/utils/weatherLogic.ts";
import {
  buildOsrmCoordinateString,
  normalizeOsrmResponse,
  type OsrmApiRaw,
  type RoadRouteResult,
} from "./src/utils/routingLogic.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";

interface MandiCacheEntry {
  expiresAt: number;
  payload: MandiApiResponse;
}
const mandiCache = new Map<string, MandiCacheEntry>();

interface WeatherCacheEntry {
  expiresAt: number;
  payload: NormalizedWeatherReport;
}
const weatherCache = new Map<string, WeatherCacheEntry>();

interface RouteCacheEntry {
  expiresAt: number;
  payload: RoadRouteResult;
}
const routeCache = new Map<string, RouteCacheEntry>();

function hasDataGovKey(): boolean {
  const key = process.env.DATA_GOV_IN_API_KEY;
  return Boolean(key && key !== "MY_DATA_GOV_IN_API_KEY");
}

function hasEnamConfig(): boolean {
  const base = process.env.ENAM_API_BASE_URL;
  const token = process.env.ENAM_API_TOKEN;
  return Boolean(base && base.startsWith("https://") && token);
}

async function fetchAgmarknetRecords(
  commodity: string,
  district: string | undefined,
  limit: number
): Promise<MandiPriceRecord[]> {
  const apiKey = process.env.DATA_GOV_IN_API_KEY!;
  const mappedCommodity = mapCropToAgmarknetCommodity(commodity);

  const queryOnce = async (withDistrict: boolean): Promise<MandiPriceRecord[]> => {
    const params = new URLSearchParams({
      "api-key": apiKey,
      format: "json",
      limit: String(limit),
      "filters[commodity]": mappedCommodity,
    });
    if (withDistrict && district) {
      params.set("filters[district]", district);
    }
    const url = `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}?${params.toString()}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      throw new Error(`Agmarknet API responded with HTTP ${response.status}`);
    }
    const json = (await response.json()) as { records?: AgmarknetRawRecord[] };
    const rawList = Array.isArray(json.records) ? json.records : [];
    return rawList
      .map((r, idx) => normalizeAgmarknetRecord(r, idx, "agmarknet"))
      .filter((r): r is MandiPriceRecord => r !== null);
  };

  const districtRecords = await queryOnce(Boolean(district));
  if (districtRecords.length > 0 || !district) {
    return districtRecords;
  }
  return queryOnce(false);
}

async function fetchEnamRecords(
  commodity: string,
  district: string | undefined
): Promise<MandiPriceRecord[]> {
  const baseUrl = process.env.ENAM_API_BASE_URL!;
  const token = process.env.ENAM_API_TOKEN!;
  const url = new URL(baseUrl);
  url.searchParams.set("commodity", mapCropToAgmarknetCommodity(commodity));
  if (district) url.searchParams.set("district", district);

  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`eNAM API responded with HTTP ${response.status}`);
  }
  const json = (await response.json()) as { records?: AgmarknetRawRecord[]; data?: AgmarknetRawRecord[] };
  const rawList = Array.isArray(json.records)
    ? json.records
    : Array.isArray(json.data)
      ? json.data
      : [];
  return rawList
    .map((r, idx) => normalizeAgmarknetRecord(r, idx, "enam"))
    .filter((r): r is MandiPriceRecord => r !== null);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function handleAiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : "Unknown AI service error";
  if (message === "GEMINI_API_KEY_MISSING") {
    res.status(503).json({
      error: "Gemini API key is not configured in Secrets. Add GEMINI_API_KEY in Settings > Secrets.",
      code: "GEMINI_API_KEY_MISSING",
    });
    return;
  }
  const status =
    message.includes("403") || message.includes("PERMISSION_DENIED")
      ? 403
      : message.includes("429") || message.includes("RESOURCE_EXHAUSTED")
        ? 429
        : 500;
  res.status(status).json({
    error: message,
    code: "GEMINI_API_ERROR",
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const geminiReady = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
    );
    res.json({
      status: "ok",
      hasGeminiKey: geminiReady,
      hasGeminiGrounding: geminiReady,
      hasDataGovKey: hasDataGovKey(),
      hasEnamConfig: hasEnamConfig(),
      hasOpenMeteo: true,
      hasOsrmRouting: true,
    });
  });

  app.get("/api/weather/forecast", async (req, res) => {
    const cityInput = String(req.query.city || "Bhopal").trim();
    const refresh = req.query.refresh === "1";
    const coords = getCityCoordinates(cityInput);
    const cacheKey = coords.city.toLowerCase();

    const cached = weatherCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const params = new URLSearchParams({
        latitude: String(coords.latitude),
        longitude: String(coords.longitude),
        current:
          "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
        daily:
          "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
        timezone: "Asia/Kolkata",
        forecast_days: "14",
      });
      const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        throw new Error(`Open-Meteo API responded with HTTP ${response.status}`);
      }
      const raw = (await response.json()) as OpenMeteoRawResponse;
      const report = normalizeOpenMeteoResponse(raw, coords);
      weatherCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        payload: report,
      });
      res.json(report);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch live weather from Open-Meteo.",
      });
    }
  });

  app.post("/api/logistics/route", async (req, res) => {
    const rawCities = Array.isArray(req.body?.cities)
      ? (req.body.cities as string[]).map((c) => String(c).trim()).filter(Boolean)
      : [];
    const refresh = Boolean(req.body?.refresh);
    if (rawCities.length < 2) {
      res.status(400).json({ error: "At least 2 cities are required to compute a road route." });
      return;
    }

    const { dedupedCities, coordParam } = buildOsrmCoordinateString(rawCities);
    if (dedupedCities.length < 2) {
      res.status(400).json({ error: "Route needs at least 2 distinct city stops." });
      return;
    }

    const cacheKey = dedupedCities.join(">").toLowerCase();
    const cached = routeCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${coordParam}?overview=simplified&geometries=geojson`;
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        throw new Error(`OSRM routing API responded with HTTP ${response.status}`);
      }
      const raw = (await response.json()) as OsrmApiRaw;
      const normalized = normalizeOsrmResponse(raw, dedupedCities);
      if (!normalized) {
        throw new Error("OSRM could not find a driving route for these stops.");
      }
      routeCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        payload: normalized,
      });
      res.json(normalized);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to compute driving route via OSRM.",
      });
    }
  });

  app.get("/api/mandi/prices", async (req, res) => {
    const commodity = String(req.query.commodity || "Tomato").trim();
    const district = req.query.district ? String(req.query.district).trim() : undefined;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));
    const refresh = req.query.refresh === "1";

    const dataGovActive = hasDataGovKey();
    const enamActive = hasEnamConfig();
    const sourcesActive: Array<"agmarknet" | "enam"> = [];
    if (dataGovActive) sourcesActive.push("agmarknet");
    if (enamActive) sourcesActive.push("enam");

    if (sourcesActive.length === 0) {
      const unconfiguredPayload: MandiApiResponse = {
        configured: false,
        sourcesActive: [],
        commodity: mapCropToAgmarknetCommodity(commodity),
        district,
        records: [],
        averageModalPerKg: null,
        fetchedAt: new Date().toISOString(),
        message:
          "Live Agmarknet / eNAM API credentials are not configured in Settings > Secrets. Add DATA_GOV_IN_API_KEY for live APMC mandi prices.",
      };
      res.json(unconfiguredPayload);
      return;
    }

    const cacheKey = `${mapCropToAgmarknetCommodity(commodity)}|${district || "all"}|${limit}`;
    const cached = mandiCache.get(cacheKey);
    if (!refresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const results = await Promise.allSettled([
        dataGovActive ? fetchAgmarknetRecords(commodity, district, limit) : Promise.resolve([]),
        enamActive ? fetchEnamRecords(commodity, district) : Promise.resolve([]),
      ]);

      const records: MandiPriceRecord[] = [];
      const errors: string[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") {
          records.push(...r.value);
        } else {
          errors.push(r.reason instanceof Error ? r.reason.message : "Upstream mandi fetch failed");
        }
      }

      if (records.length === 0 && errors.length > 0) {
        res.status(502).json({
          configured: true,
          sourcesActive,
          commodity: mapCropToAgmarknetCommodity(commodity),
          district,
          records: [],
          averageModalPerKg: null,
          fetchedAt: new Date().toISOString(),
          error: errors.join("; "),
        } satisfies MandiApiResponse);
        return;
      }

      const payload: MandiApiResponse = {
        configured: true,
        sourcesActive,
        commodity: mapCropToAgmarknetCommodity(commodity),
        district,
        records,
        averageModalPerKg: computeAverageModalPerKg(records),
        fetchedAt: new Date().toISOString(),
        message: errors.length > 0 ? `Partial feed warning: ${errors.join("; ")}` : undefined,
      };
      mandiCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60 * 1000, payload });
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        configured: true,
        sourcesActive,
        commodity: mapCropToAgmarknetCommodity(commodity),
        district,
        records: [],
        averageModalPerKg: null,
        fetchedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : "Failed to fetch live mandi prices",
      } satisfies MandiApiResponse);
    }
  });

  app.get("/api/mandi/benchmarks", async (req, res) => {
    const rawCommodities = String(req.query.commodities || "Tomato,Onion,Potato,Wheat,Soyabean,Mango");
    const list = rawCommodities
      .split(",")
      .map((s) => mapCropToAgmarknetCommodity(s.trim()))
      .filter(Boolean)
      .slice(0, 10);

    const dataGovActive = hasDataGovKey();
    const enamActive = hasEnamConfig();
    if (!dataGovActive && !enamActive) {
      res.json({ configured: false, benchmarks: {} });
      return;
    }

    const benchmarks: Record<string, number | null> = {};
    await Promise.all(
      list.map(async (commodity) => {
        const cacheKey = `${commodity}|all|10`;
        const cached = mandiCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          benchmarks[commodity] = cached.payload.averageModalPerKg;
          return;
        }
        try {
          const recs = dataGovActive ? await fetchAgmarknetRecords(commodity, undefined, 10) : [];
          const avg = computeAverageModalPerKg(recs);
          benchmarks[commodity] = avg;
          mandiCache.set(cacheKey, {
            expiresAt: Date.now() + 5 * 60 * 1000,
            payload: {
              configured: true,
              sourcesActive: ["agmarknet"],
              commodity,
              records: recs,
              averageModalPerKg: avg,
              fetchedAt: new Date().toISOString(),
            },
          });
        } catch {
          benchmarks[commodity] = null;
        }
      })
    );

    res.json({ configured: true, benchmarks });
  });

  function extractSearchCitations(steps: Array<Record<string, unknown>> | undefined) {
    const seen = new Set<string>();
    const sources: Array<{ url: string; title?: string }> = [];
    for (const step of steps ?? []) {
      if (step.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content as Array<Record<string, unknown>>) {
          if (block.type === "text" && Array.isArray(block.annotations)) {
            for (const ann of block.annotations as Array<Record<string, unknown>>) {
              if (ann.type === "url_citation" && typeof ann.url === "string" && !seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({
                  url: ann.url,
                  title: typeof ann.title === "string" ? ann.title : undefined,
                });
              }
            }
          }
        }
      }
    }
    return sources;
  }

  function safeParseJsonObject(rawText: string | undefined): Record<string, unknown> {
    const text = (rawText || "").trim();
    try {
      return JSON.parse(text || "{}");
    } catch {
      const match = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/(\{[\s\S]*\})/);
      if (match) {
        return JSON.parse(match[1]);
      }
      throw new Error("Unable to parse structured Gemini response.");
    }
  }

  app.post("/api/ai/forecast-advisory", async (req, res) => {
    try {
      const { crop, region, horizon, scenario, totalDemandKg, regionalSupplyKg, netGapKg, status, percentChange, recommendedHubs, liveWeatherSummary, language } = req.body ?? {};
      if (!crop || !region) {
        res.status(400).json({ error: "crop and region are required." });
        return;
      }

      const ai = getGeminiClient();
      const langLabel = language === "hi" ? "Hindi (Devanagari script, natural agricultural Hindi)" : "English";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `You are an agricultural market intelligence advisor for KrishiConnect AI in India. Respond strictly in ${langLabel}. Use live Google Search when helpful to check recent weather disruptions, crop arrivals, or mandi news in ${region}, India, while keeping demand/supply numbers grounded strictly in the provided data. Keep sentences practical, concise, and helpful for Indian farmers, FPOs, and bulk buyers.`,
        input: `Analyze this forecast:
- Crop: ${crop}
- Target City/Region: ${region}
- Horizon: ${horizon}
- Weather/Seasonal Scenario: ${scenario}
- Live Open-Meteo Telemetry: ${liveWeatherSummary || "Not provided"}
- Projected Demand: ${totalDemandKg} kg (${percentChange > 0 ? `+${percentChange}%` : `${percentChange}%`} vs baseline)
- Current Regional Supply: ${regionalSupplyKg} kg
- Net Gap: ${netGapKg} kg (${status})
- Nearby Sourcing Hubs: ${Array.isArray(recommendedHubs) ? recommendedHubs.join(", ") : "Sehore, Vidisha"}

Return a JSON recommendation with an executive summary headline, a plain-language advisory paragraph (max 2 sentences), 3 concrete action steps, and a short risk note.`,
        tools: [{ type: "google_search" }],
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              headline: { type: "string" },
              advisory: { type: "string" },
              actionSteps: { type: "array", items: { type: "string" } },
              riskNote: { type: "string" },
            },
            required: ["headline", "advisory", "actionSteps", "riskNote"],
          },
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      const sources = extractSearchCitations(
        interaction.steps as unknown as Array<Record<string, unknown>>
      );
      res.json({ ...parsed, sources });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post("/api/ai/price-advisory", async (req, res) => {
    try {
      const { crop, region, grade, currentReferencePrice, predicted7dPrice, predicted14dPrice, confidencePct, sellingWindow, expectedGainPct, language } = req.body ?? {};
      if (!crop || !region) {
        res.status(400).json({ error: "crop and region are required." });
        return;
      }

      const ai = getGeminiClient();
      const langLabel = language === "hi" ? "Hindi (Devanagari script, natural agricultural Hindi)" : "English";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `You are a farmgate pricing strategist for KrishiConnect AI. Respond strictly in ${langLabel}. Use Google Search when helpful to check recent Indian mandi arrivals or commodity price trends for ${crop} near ${region}, while being transparent about reference benchmarks vs AI projections.`,
        input: `Provide selling strategy advice for:
- Crop: ${crop} (${grade})
- Market Region: ${region}
- Current Reference Price: ₹${currentReferencePrice}/kg
- Predicted 7-Day Price: ₹${predicted7dPrice}/kg
- Predicted 14-Day Price: ₹${predicted14dPrice}/kg
- Model Confidence: ${confidencePct}%
- Signal: ${sellingWindow} (${expectedGainPct >= 0 ? `+${expectedGainPct}%` : `${expectedGainPct}%`})

Return a concise JSON pricing recommendation.`,
        tools: [{ type: "google_search" }],
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              strategySummary: { type: "string" },
              timingReason: { type: "string" },
              storageOrGradeTip: { type: "string" },
            },
            required: ["strategySummary", "timingReason", "storageOrGradeTip"],
          },
        },
      });

      const parsed = safeParseJsonObject(interaction.output_text);
      const sources = extractSearchCitations(
        interaction.steps as unknown as Array<Record<string, unknown>>
      );
      res.json({ ...parsed, sources });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post("/api/ai/cold-storage-hubs", async (req, res) => {
    try {
      const city = String(req.body?.city || "Bhopal").trim();
      const language = req.body?.language === "hi" ? "hi" : "en";
      const coords = getCityCoordinates(city);
      const ai = getGeminiClient();
      const langLabel = language === "hi" ? "Hindi (Devanagari script)" : "English";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `You are an agri-logistics locator for KrishiConnect AI. Respond concisely in ${langLabel} listing the best verified nearby agricultural cold storage facilities, Krishi Upaj Mandi hubs, or farm packhouses near ${coords.city}, ${coords.state}.`,
        input: `Find up to 4 real cold storage hubs, agricultural markets (Krishi Upaj Mandi), or produce packhouses near ${coords.city}, ${coords.state}, India suitable for staging perishable farm lots.`,
        tools: [
          {
            type: "google_maps",
            latitude: coords.latitude,
            longitude: coords.longitude,
          },
        ],
        store: false,
      });

      const placesByUrl = new Map<
        string,
        { name?: string; url: string }
      >();

      for (const step of (interaction.steps ?? []) as unknown as Array<Record<string, unknown>>) {
        if (step.type === "google_maps_result" && Array.isArray(step.result)) {
          for (const resItem of step.result as Array<Record<string, unknown>>) {
            if (Array.isArray(resItem.places)) {
              for (const place of resItem.places as Array<Record<string, unknown>>) {
                if (typeof place.url === "string") {
                  placesByUrl.set(place.url, {
                    name: typeof place.name === "string" ? place.name : undefined,
                    url: place.url,
                  });
                }
              }
            }
          }
        } else if (step.type === "model_output" && Array.isArray(step.content)) {
          for (const block of step.content as Array<Record<string, unknown>>) {
            if (block.type === "text" && Array.isArray(block.annotations)) {
              for (const ann of block.annotations as Array<Record<string, unknown>>) {
                if (ann.type === "place_citation" && typeof ann.url === "string" && !placesByUrl.has(ann.url)) {
                  placesByUrl.set(ann.url, {
                    name: typeof ann.name === "string" ? ann.name : undefined,
                    url: ann.url,
                  });
                } else if (ann.type === "url_citation" && typeof ann.url === "string" && !placesByUrl.has(ann.url)) {
                  placesByUrl.set(ann.url, {
                    name: typeof ann.title === "string" ? ann.title : undefined,
                    url: ann.url,
                  });
                }
              }
            }
          }
        }
      }

      res.json({
        city: coords.city,
        summaryText: interaction.output_text?.trim() || "",
        places: Array.from(placesByUrl.values()),
      });
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post("/api/ai/rfq-match", async (req, res) => {
    try {
      const { rfq, matches, language } = req.body ?? {};
      if (!rfq) {
        res.status(400).json({ error: "rfq payload is required." });
        return;
      }

      const ai = getGeminiClient();
      const langLabel = language === "hi" ? "Hindi (Devanagari script)" : "English";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `You are a B2B agricultural procurement matcher for KrishiConnect AI. Respond strictly in ${langLabel}.`,
        input: `Bulk Buyer RFQ:
- Buyer: ${rfq.buyerOrg} (${rfq.deliveryLocation})
- Requested: ${rfq.quantityKg} kg of ${rfq.cropName} at target ₹${rfq.targetPricePerKg}/kg by ${rfq.requiredByDate}
- Candidate Matches: ${JSON.stringify(matches ?? [])}

Explain the best supplier match or split-fulfillment plan in 2 concise sentences and give 2 negotiation/logistics tips.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              matchSummary: { type: "string" },
              logisticsTips: { type: "array", items: { type: "string" } },
            },
            required: ["matchSummary", "logisticsTips"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  app.post("/api/ai/farmer-insights", async (req, res) => {
    try {
      const { sellerName, location, activeCrops, language } = req.body ?? {};
      const ai = getGeminiClient();
      const langLabel = language === "hi" ? "Hindi (Devanagari script)" : "English";

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `You are an agritech advisor helping Indian farmers and FPOs maximize farmgate income without middlemen. Respond strictly in ${langLabel}.`,
        input: `Seller: ${sellerName} in ${location}.
Current Active Listings: ${JSON.stringify(activeCrops ?? [])}.
Provide 3 short, high-value actionable insights on pricing, crop demand in nearby cities (Bhopal, Indore, Nagpur), and bulk buyer readiness.`,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              topInsight: { type: "string" },
              recommendedAction: { type: "string" },
              bulkOpportunity: { type: "string" },
            },
            required: ["topInsight", "recommendedAction", "bulkOpportunity"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      res.json(parsed);
    } catch (err) {
      handleAiError(res, err);
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KrishiConnect AI server running at http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
