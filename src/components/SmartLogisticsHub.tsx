import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  CloudSun,
  ExternalLink,
  Leaf,
  MapPin,
  Navigation,
  Sparkles,
  Truck,
} from "lucide-react";
import type {
  CropListing,
  Language,
  Order,
  OrderStatus,
  UserAccount,
} from "../types/agri";
import { optimizeLogisticsRoutes } from "../utils/agriLogic";
import { t } from "../utils/i18n";
import { getCityCoordinates, type NormalizedWeatherReport } from "../utils/weatherLogic";
import { projectLngLatToSvg, type RoadRouteResult } from "../utils/routingLogic";

interface SmartLogisticsHubProps {
  orders: Order[];
  listings: CropListing[];
  users: UserAccount[];
  currentUser: UserAccount;
  language: Language;
  onAssignDeliveryPartner: (orderId: string, partnerId: string) => void;
  onAdvanceOrderStatus: (orderId: string, nextStatus: OrderStatus) => void;
}

const REGION_CITIES = [
  { name: "Sehore", dx: -4, dy: 24 },
  { name: "Vidisha", dx: 26, dy: -12 },
  { name: "Bhopal", dx: 30, dy: 22 },
  { name: "Dewas", dx: -18, dy: -14 },
  { name: "Indore", dx: -20, dy: 22 },
  { name: "Nashik", dx: 0, dy: 22 },
  { name: "Jabalpur", dx: 0, dy: 22 },
  { name: "Nagpur", dx: 0, dy: 22 },
].map((c) => {
  const coords = getCityCoordinates(c.name);
  const pt = projectLngLatToSvg(coords.longitude, coords.latitude);
  return { ...c, x: pt.x, y: pt.y };
});

const NEXT_STATUS_MAP: Partial<Record<OrderStatus, OrderStatus>> = {
  Pending: "Assigned",
  Accepted: "Assigned",
  Assigned: "Picked Up from Farm",
  "Picked Up from Farm": "In Transit",
  "In Transit": "Delivered",
};

export function SmartLogisticsHub({
  orders,
  listings,
  users,
  currentUser,
  language,
  onAssignDeliveryPartner,
  onAdvanceOrderStatus,
}: SmartLogisticsHubProps) {
  const deliveryPartners = users.filter((u) => u.role === "delivery");
  const routes = optimizeLogisticsRoutes(orders, listings, deliveryPartners);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(routes[0]?.id ?? "");

  const activeRoute =
    routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

  const [routeWeather, setRouteWeather] = useState<{
    loading: boolean;
    error: string;
    report: NormalizedWeatherReport | null;
  }>({
    loading: false,
    error: "",
    report: null,
  });

  const [osrmState, setOsrmState] = useState<{
    loading: boolean;
    error: string;
    route: RoadRouteResult | null;
  }>({
    loading: false,
    error: "",
    route: null,
  });

  const [hubLocator, setHubLocator] = useState<{
    loading: boolean;
    error: string;
    summaryText: string;
    places: Array<{ name?: string; url: string }>;
  }>({
    loading: false,
    error: "",
    summaryText: "",
    places: [],
  });

  const targetCity = activeRoute?.targetCity;
  const stopCitiesKey = useMemo(
    () => (activeRoute ? activeRoute.stops.map((s) => s.city).join("|") : ""),
    [activeRoute]
  );

  useEffect(() => {
    setHubLocator({ loading: false, error: "", summaryText: "", places: [] });
  }, [targetCity]);

  useEffect(() => {
    if (!targetCity) {
      setRouteWeather({ loading: false, error: "", report: null });
      return;
    }
    const controller = new AbortController();
    setRouteWeather((prev) => ({ ...prev, loading: true, error: "" }));
    fetch(`/api/weather/forecast?city=${encodeURIComponent(targetCity)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Weather fetch failed");
        return data as NormalizedWeatherReport;
      })
      .then((report) => {
        if (controller.signal.aborted) return;
        setRouteWeather({ loading: false, error: "", report });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setRouteWeather({
          loading: false,
          error: err instanceof Error ? err.message : "Open-Meteo unavailable",
          report: null,
        });
      });
    return () => controller.abort();
  }, [targetCity]);

  useEffect(() => {
    const cities = stopCitiesKey ? stopCitiesKey.split("|") : [];
    if (cities.length < 2) {
      setOsrmState({ loading: false, error: "", route: null });
      return;
    }
    const controller = new AbortController();
    setOsrmState((prev) => ({ ...prev, loading: true, error: "" }));
    fetch("/api/logistics/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cities }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "OSRM route error");
        return data as RoadRouteResult;
      })
      .then((route) => {
        if (controller.signal.aborted) return;
        setOsrmState({ loading: false, error: "", route });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOsrmState({
          loading: false,
          error: err instanceof Error ? err.message : "OSRM routing unavailable",
          route: null,
        });
      });
    return () => controller.abort();
  }, [stopCitiesKey]);

  async function handleFindColdStorageHubs() {
    if (!targetCity) return;
    setHubLocator({ loading: true, error: "", summaryText: "", places: [] });
    try {
      const res = await fetch("/api/ai/cold-storage-hubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: targetCity, language }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHubLocator({
          loading: false,
          error: data.error || "Unable to locate hubs.",
          summaryText: "",
          places: [],
        });
      } else {
        setHubLocator({
          loading: false,
          error: "",
          summaryText: data.summaryText || "",
          places: Array.isArray(data.places) ? data.places : [],
        });
      }
    } catch {
      setHubLocator({
        loading: false,
        error: "Network error reaching Gemini Maps grounding.",
        summaryText: "",
        places: [],
      });
    }
  }

  const totalCostSaved = routes.reduce(
    (sum, r) => sum + Math.max(0, r.unbundledFee - r.consolidatedFee),
    0
  );
  const totalCo2Saved = routes.reduce((sum, r) => sum + r.co2SavedKg, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {t(language, "logisticsTitle")}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-farmer pickup consolidation & corridor dispatch · Active Partner View:{" "}
            <strong>{currentUser.name}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[#14532D] font-semibold">
            Consolidated Savings: ₹{totalCostSaved.toLocaleString("en-IN")}
          </div>
          <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 font-semibold inline-flex items-center gap-1">
            <Leaf className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>{totalCo2Saved} kg CO₂ Saved</span>
          </div>
        </div>
      </div>

      {/* Interactive Regional Map + Route Cluster Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Regional Corridor & Consolidation Map
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {routes.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRouteId(r.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    activeRoute?.id === r.id
                      ? "bg-[#14532D] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200/70"
                  }`}
                >
                  {r.targetCity} ({r.orderIds.length} orders)
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl bg-slate-50 overflow-hidden">
            <svg
              viewBox="0 0 700 460"
              className="w-full h-auto block"
              role="img"
              aria-label="Interactive regional farm-to-market route map"
            >
              {/* Subtle corridor grid */}
              <defs>
                <pattern id="agri-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path
                    d="M 40 0 L 0 0 0 40"
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="700" height="460" fill="url(#agri-grid)" />

              {/* Background highway network lines */}
              {[
                ["Nashik", "Indore"],
                ["Indore", "Dewas"],
                ["Dewas", "Sehore"],
                ["Sehore", "Bhopal"],
                ["Bhopal", "Vidisha"],
                ["Bhopal", "Jabalpur"],
                ["Bhopal", "Nagpur"],
              ].map(([aName, bName]) => {
                const a = REGION_CITIES.find((c) => c.name === aName);
                const b = REGION_CITIES.find((c) => c.name === bName);
                if (!a || !b) return null;
                return (
                  <line
                    key={`${aName}-${bName}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#CBD5E1"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                );
              })}

              {/* Base city anchors */}
              {REGION_CITIES.map((city) => (
                <g key={city.name}>
                  <circle cx={city.x} cy={city.y} r="4" fill="#94A3B8" />
                  <text
                    x={city.x + city.dx}
                    y={city.y + city.dy}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="#334155"
                    stroke="#F8FAFC"
                    strokeWidth="3.5"
                    paintOrder="stroke"
                  >
                    {city.name}
                  </text>
                </g>
              ))}

              {/* Active route polyline (Live OSRM GeoJSON path when available, fallback to stop line) */}
              {osrmState.route?.svgPoints ? (
                <polyline
                  fill="none"
                  stroke="#16A34A"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={osrmState.route.svgPoints}
                />
              ) : activeRoute && activeRoute.stops.length > 1 ? (
                <polyline
                  fill="none"
                  stroke="#16A34A"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={activeRoute.stops
                    .map((s) => {
                      const c = getCityCoordinates(s.city);
                      const pt = projectLngLatToSvg(c.longitude, c.latitude);
                      return `${pt.x},${pt.y}`;
                    })
                    .join(" ")}
                />
              ) : null}

              {/* Active route stop markers */}
              {activeRoute?.stops.map((stop, idx) => {
                const coords = getCityCoordinates(stop.city);
                const pt = projectLngLatToSvg(coords.longitude, coords.latitude);
                const offsetX =
                  stop.type === "hub" ? -12 : stop.type === "dropoff" ? 10 : 0;
                const offsetY =
                  stop.type === "hub" ? -8 : stop.type === "dropoff" ? 6 : 0;
                const cx = pt.x + offsetX;
                const cy = pt.y + offsetY;
                const fill =
                  stop.type === "pickup"
                    ? "#16A34A"
                    : stop.type === "hub"
                      ? "#D97706"
                      : "#14532D";
                return (
                  <g key={stop.id}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={stop.type === "dropoff" ? 12 : 10.5}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth="2.5"
                    />
                    <text
                      x={cx}
                      y={cy + 3.5}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#16A34A] inline-block" /> Farm Pickup Node
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#D97706] inline-block" /> Multi-Farm Consolidation Hub
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#14532D] inline-block" /> Buyer City Drop-off
            </span>
          </div>
        </section>

        {/* Stop-by-Stop Checklist & Savings */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {activeRoute ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0F172A]">
                    {activeRoute.clusterName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeRoute.deliveryPartnerName} · {activeRoute.vehicleType}
                  </p>
                </div>
                <span className="px-2.5 py-1 text-xs font-mono font-semibold rounded bg-emerald-50 text-[#14532D]">
                  {activeRoute.status}
                </span>
              </div>

              {/* Consolidation Metrics */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{osrmState.route ? "Live OSRM Road & ETA" : "Distance & ETA"}</span>
                  </div>
                  <div className="font-mono font-bold text-sm text-[#0F172A] mt-1 tabular-nums">
                    {osrmState.route
                      ? `${osrmState.route.totalDistanceKm} km · ${osrmState.route.totalDurationMinutes} min`
                      : `${activeRoute.totalDistanceKm} km · ${activeRoute.estimatedMinutes} min`}
                  </div>
                  {osrmState.route && (
                    <div className="text-[10px] font-mono text-[#16A34A] mt-0.5">
                      Real NH/SH Highway Routing ({osrmState.route.legs.length} legs)
                    </div>
                  )}
                </div>
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg">
                  <div className="text-slate-600 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" /> Cost vs Unbundled
                  </div>
                  <div className="font-mono font-bold text-sm text-[#14532D] mt-1 tabular-nums">
                    ₹{activeRoute.consolidatedFee}{" "}
                    <span className="text-xs font-normal text-slate-500 line-through">
                      ₹{activeRoute.unbundledFee}
                    </span>
                  </div>
                </div>
              </div>

              {osrmState.route && osrmState.route.legs.length > 0 && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] space-y-1">
                  <div className="font-semibold text-slate-700">OSRM Driving Legs</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-slate-600 tabular-nums">
                    {osrmState.route.legs.map((leg, i) => (
                      <span key={i}>
                        {leg.fromCity} → {leg.toCity}: {leg.distanceKm} km ({leg.durationMinutes}m)
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Corridor Weather (Open-Meteo) */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                    <CloudSun className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                    <span>Corridor Weather · {activeRoute.targetCity} (Open-Meteo)</span>
                  </span>
                  {routeWeather.report && (
                    <span className="font-mono font-semibold text-[#14532D] tabular-nums">
                      {routeWeather.report.current.temperatureC}°C · {routeWeather.report.transitRisk} Risk
                    </span>
                  )}
                </div>
                {routeWeather.loading ? (
                  <p className="text-[11px] text-slate-500">Checking live Open-Meteo telemetry...</p>
                ) : routeWeather.error ? (
                  <p className="text-[11px] text-red-700">{routeWeather.error}</p>
                ) : routeWeather.report ? (
                  <p className="text-[11px] text-slate-600">
                    {routeWeather.report.current.conditionLabel} · Rain{" "}
                    {routeWeather.report.current.precipitationMm} mm · Wind{" "}
                    {routeWeather.report.current.windSpeedKmh} km/h. {routeWeather.report.advisoryNote}
                  </p>
                ) : null}
              </div>

              {/* Stop Sequence */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">
                  Optimized Stop-by-Stop Route Sequence
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {activeRoute.stops.map((stop, idx) => (
                    <div
                      key={stop.id}
                      className="p-3 bg-white flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                            stop.type === "pickup"
                              ? "bg-[#16A34A]"
                              : stop.type === "hub"
                                ? "bg-[#D97706]"
                                : "bg-[#14532D]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F172A] truncate">
                            {stop.label}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {stop.city} · Load: {stop.loadKg} kg
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 ${
                          stop.completed ? "text-[#16A34A]" : "text-slate-400"
                        }`}
                      >
                        {stop.completed ? "Done" : "Pending"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gemini Maps Grounding: Nearby Cold Storage & Mandi Hubs */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  disabled={hubLocator.loading}
                  onClick={handleFindColdStorageHubs}
                  className="w-full py-2 px-3 text-xs font-semibold text-[#14532D] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                  <span>
                    {hubLocator.loading
                      ? `Locating ${activeRoute.targetCity} Cold Storage...`
                      : `Locate Cold-Storage & Mandi Hubs (${activeRoute.targetCity})`}
                  </span>
                </button>
                {hubLocator.error && (
                  <p className="text-xs text-red-700">{hubLocator.error}</p>
                )}
                {(hubLocator.summaryText || hubLocator.places.length > 0) && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                    {hubLocator.summaryText && (
                      <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                        {hubLocator.summaryText}
                      </p>
                    )}
                    {hubLocator.places.length > 0 && (
                      <div className="flex flex-col gap-1 pt-1 border-t border-slate-200">
                        {hubLocator.places.map((p, i) => (
                          <a
                            key={i}
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#14532D] hover:underline truncate"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{p.name || p.url}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 py-8 text-center">
              No active delivery routes scheduled.
            </p>
          )}
        </section>
      </div>

      {/* Delivery Partner Execution Console */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Delivery Partner Route Execution & Live Dispatch Updates
            </h2>
            <p className="text-xs text-slate-500">
              Assign drivers and advance orders through Assigned → Picked Up from Farm → In Transit → Delivered.
            </p>
          </div>
          <Truck className="w-5 h-5 text-[#14532D]" aria-hidden="true" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Order & Buyer</th>
                <th className="py-2.5 px-3">Pickup Origin → City</th>
                <th className="py-2.5 px-3">Assigned Partner</th>
                <th className="py-2.5 px-3">Current Status</th>
                <th className="py-2.5 pl-3 text-right">Advance Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {orders
                .filter((o) => o.status !== "Cancelled" && o.status !== "Rejected")
                .map((ord) => {
                  const nextStatus = NEXT_STATUS_MAP[ord.status];
                  return (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4">
                        <div className="font-mono font-bold text-[#0F172A]">{ord.id}</div>
                        <div className="text-slate-500">{ord.buyerName}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          {ord.items.map((i) => i.sellerLocation).join(", ")} →{" "}
                          <strong>{ord.deliveryCity}</strong>
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Assign delivery partner for ${ord.id}`}
                          value={ord.deliveryPartnerId || ""}
                          onChange={(e) => onAssignDeliveryPartner(ord.id, e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="">Unassigned</option>
                          {deliveryPartners.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-1 rounded bg-slate-100 font-semibold text-slate-800">
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {nextStatus ? (
                          <button
                            type="button"
                            onClick={() => onAdvanceOrderStatus(ord.id, nextStatus)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg whitespace-nowrap cursor-pointer"
                          >
                            Mark “{nextStatus}”
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Completed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
