import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Database,
  GitCompare,
  MapPin,
  PackageCheck,
  Search,
  Sparkles,
  Star,
  Truck,
  XCircle,
} from "lucide-react";
import { HERO_IMAGE_URL } from "../data/seedData";
import type {
  BulkRFQ,
  CropCategory,
  CropListing,
  Language,
  Order,
  UserAccount,
} from "../types/agri";
import { matchRfqToListings, validateRfqInput } from "../utils/agriLogic";
import { t } from "../utils/i18n";
import {
  getListingMandiComparison,
  mapCropToAgmarknetCommodity,
} from "../utils/mandiLogic";
import { CropImage } from "./CropImage";

interface MarketplaceViewProps {
  listings: CropListing[];
  rfqs: BulkRFQ[];
  orders: Order[];
  currentUser: UserAccount;
  language: Language;
  onAddToCart: (listing: CropListing, quantityKg: number, isBulkMode: boolean) => void;
  onOpenCompare: (cropName: string, isBulkMode: boolean) => void;
  onPostRfq: (rfq: Omit<BulkRFQ, "id" | "buyerId" | "buyerName" | "buyerOrg" | "status" | "matchedListingIds" | "createdAt">) => void;
  onCancelOrder: (orderId: string) => void;
  onSubmitReview: (orderId: string, rating: number, reviewText: string) => void;
  onNavigateTab: (tab: "forecast" | "pricing" | "logistics") => void;
}

const CATEGORIES: Array<"All" | CropCategory> = [
  "All",
  "Vegetables",
  "Fruits",
  "Grains",
  "Pulses",
  "Spices",
];

export function MarketplaceView({
  listings,
  rfqs,
  orders,
  currentUser,
  language,
  onAddToCart,
  onOpenCompare,
  onPostRfq,
  onCancelOrder,
  onSubmitReview,
  onNavigateTab,
}: MarketplaceViewProps) {
  const [isBulkMode, setIsBulkMode] = useState(currentUser.role === "bulk_buyer");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"All" | CropCategory>("All");
  const [maxPrice, setMaxPrice] = useState<number>(120);
  const [maxDistance, setMaxDistance] = useState<number>(300);
  const [freshAfterDate, setFreshAfterDate] = useState<string>("");
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});

  // RFQ state
  const [showRfqForm, setShowRfqForm] = useState(false);
  const [rfqCrop, setRfqCrop] = useState("Fresh Hybrid Tomatoes");
  const [rfqCategory, setRfqCategory] = useState<CropCategory>("Vegetables");
  const [rfqQty, setRfqQty] = useState("500");
  const [rfqPrice, setRfqPrice] = useState("14");
  const [rfqLocation, setRfqLocation] = useState("Bhopal");
  const [rfqDate, setRfqDate] = useState("2026-12-20");
  const [rfqError, setRfqError] = useState("");

  // Gemini RFQ match insight state
  const [aiRfqInsights, setAiRfqInsights] = useState<
    Record<string, { loading?: boolean; error?: string; matchSummary?: string; logisticsTips?: string[] }>
  >({});

  // Order review draft state
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; text: string }>>({});

  // Live APMC mandi benchmarks state
  const [benchmarksState, setBenchmarksState] = useState<{
    configured: boolean;
    loading: boolean;
    benchmarks: Record<string, number | null>;
  }>({
    configured: false,
    loading: true,
    benchmarks: {},
  });

  const commodityQuery = useMemo(() => {
    const unique = Array.from(
      new Set(listings.map((item) => mapCropToAgmarknetCommodity(item.cropName)))
    ).filter(Boolean);
    return unique.slice(0, 10).join(",");
  }, [listings]);

  useEffect(() => {
    if (!commodityQuery) {
      setBenchmarksState({ configured: false, loading: false, benchmarks: {} });
      return;
    }
    const controller = new AbortController();
    setBenchmarksState((prev) => ({ ...prev, loading: true }));
    fetch(`/api/mandi/benchmarks?commodities=${encodeURIComponent(commodityQuery)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Benchmark fetch failed");
        return (await res.json()) as {
          configured: boolean;
          benchmarks: Record<string, number | null>;
        };
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setBenchmarksState({
          configured: Boolean(data.configured),
          loading: false,
          benchmarks: data.benchmarks ?? {},
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setBenchmarksState({ configured: false, loading: false, benchmarks: {} });
      });

    return () => controller.abort();
  }, [commodityQuery]);

  const hasLiveBenchmarks =
    benchmarksState.configured &&
    Object.values(benchmarksState.benchmarks).some(
      (val) => typeof val === "number" && val > 0
    );

  const filteredListings = listings.filter((item) => {
    const unitPrice = isBulkMode ? item.bulkPricePerKg : item.pricePerKg;
    if (categoryFilter !== "All" && item.category !== categoryFilter) return false;
    if (unitPrice > maxPrice) return false;
    if (item.distanceKm > maxDistance) return false;
    if (freshAfterDate && item.harvestDate < freshAfterDate) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        item.cropName.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.sellerName.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  function handleRfqSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validateRfqInput({
      cropName: rfqCrop,
      quantityKg: Number(rfqQty),
      targetPricePerKg: Number(rfqPrice),
      deliveryLocation: rfqLocation,
      requiredByDate: rfqDate,
    });
    if (err) {
      setRfqError(err);
      return;
    }
    setRfqError("");
    onPostRfq({
      cropName: rfqCrop.trim(),
      category: rfqCategory,
      quantityKg: Number(rfqQty),
      targetPricePerKg: Number(rfqPrice),
      deliveryLocation: rfqLocation.trim(),
      requiredByDate: rfqDate,
    });
    setShowRfqForm(false);
  }

  async function handleGenerateAiMatch(rfq: BulkRFQ) {
    const candidates = matchRfqToListings(rfq, listings).slice(0, 3);
    setAiRfqInsights((prev) => ({ ...prev, [rfq.id]: { loading: true } }));
    try {
      const res = await fetch("/api/ai/rfq-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rfq,
          language,
          matches: candidates.map((c) => ({
            seller: c.listing.sellerName,
            location: c.listing.location,
            stockKg: c.listing.stockKg,
            bulkPricePerKg: c.listing.bulkPricePerKg,
            matchScore: c.matchScore,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiRfqInsights((prev) => ({
          ...prev,
          [rfq.id]: { loading: false, error: data.error || "AI matching failed." },
        }));
        return;
      }
      setAiRfqInsights((prev) => ({
        ...prev,
        [rfq.id]: {
          loading: false,
          matchSummary: data.matchSummary,
          logisticsTips: data.logisticsTips,
        },
      }));
    } catch {
      setAiRfqInsights((prev) => ({
        ...prev,
        [rfq.id]: { loading: false, error: "Network error contacting AI matcher." },
      }));
    }
  }

  return (
    <div className="space-y-8">
      {/* Storefront Hero Section */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-200 bg-[#14532D]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between text-white">
            <div className="space-y-4">
              <div className="text-xs font-medium text-emerald-200 tracking-wide">
                KrishiConnect AI · Direct Farm-to-Market Network
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-tight max-w-2xl">
                {t(language, "tagline")}
              </h1>
              <p className="text-sm sm:text-base text-emerald-50/90 max-w-xl leading-relaxed">
                {isBulkMode ? t(language, "bulkSubtitle") : t(language, "consumerSubtitle")}. Connect directly with verified Indian farmers & FPOs with transparent farmgate pricing and AI-optimized logistics.
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div
                className="flex flex-col sm:inline-flex sm:flex-row w-full sm:w-auto p-1 bg-black/25 border border-white/15 rounded-xl gap-1 sm:gap-0"
                role="tablist"
                aria-label="Marketplace Mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isBulkMode}
                  onClick={() => setIsBulkMode(false)}
                  className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    !isBulkMode
                      ? "bg-white text-[#14532D]"
                      : "text-emerald-100 hover:text-white"
                  }`}
                >
                  {t(language, "consumerMode")} (1–20 kg)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isBulkMode}
                  onClick={() => setIsBulkMode(true)}
                  className={`px-3 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isBulkMode
                      ? "bg-[#D97706] text-white"
                      : "text-emerald-100 hover:text-white"
                  }`}
                >
                  {t(language, "bulkMode")} (50–5,000 kg)
                </button>
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab("forecast")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white border border-white/25 rounded-xl hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Open AI Demand Studio</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[300px]">
            <CropImage
              src={HERO_IMAGE_URL}
              alt="Golden hour terraced Indian farmland harvest"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent lg:bg-gradient-to-r lg:from-[#14532D] lg:via-transparent lg:to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 lg:left-6 text-white text-xs">
              <div className="font-mono font-semibold text-amber-300">
                ₹0 Middleman Commission · Direct Farmgate Settlement
              </div>
              <div className="text-white/85 mt-0.5">
                Active Harvest Corridors: Sehore · Vidisha · Bhopal · Indore · Nashik
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label htmlFor="market-search" className="block text-xs font-semibold text-slate-600 mb-1">
              Search Crops, Farmers or Locations
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="market-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tomatoes, Sharbati Wheat, Sehore..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="market-max-price" className="block text-xs font-semibold text-slate-600 mb-1">
              Max Price: <span className="font-mono text-[#14532D]">₹{maxPrice}/kg</span>
            </label>
            <input
              id="market-max-price"
              type="range"
              min={10}
              max={150}
              step={5}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-[#16A34A] cursor-pointer"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="market-max-dist" className="block text-xs font-semibold text-slate-600 mb-1">
              Max Distance: <span className="font-mono text-[#14532D]">{maxDistance} km</span>
            </label>
            <input
              id="market-max-dist"
              type="range"
              min={25}
              max={300}
              step={25}
              value={maxDistance}
              onChange={(e) => setMaxDistance(Number(e.target.value))}
              className="w-full accent-[#16A34A] cursor-pointer"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="market-fresh-date" className="block text-xs font-semibold text-slate-600 mb-1">
              Harvested After
            </label>
            <input
              id="market-fresh-date"
              type="date"
              value={freshAfterDate}
              onChange={(e) => setFreshAfterDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? "bg-[#14532D] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-sans">
              <Database
                className={`w-3.5 h-3.5 ${
                  hasLiveBenchmarks ? "text-[#16A34A]" : "text-amber-600"
                }`}
                aria-hidden="true"
              />
              <span className={hasLiveBenchmarks ? "text-[#14532D] font-medium" : "text-slate-600"}>
                {benchmarksState.loading
                  ? "Checking APMC Mandi Benchmarks..."
                  : hasLiveBenchmarks
                    ? "Live Agmarknet APMC Benchmarks"
                    : t(language, "simulatedBadge")}
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              |
            </span>
            <span>Showing {filteredListings.length} verified lots</span>
          </div>
        </div>
      </section>

      {/* Produce Catalog Grid */}
      <section aria-label="Produce listings">
        {filteredListings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">No crops match your current filters</p>
            <p className="text-xs text-slate-500">
              Try raising the max price slider or clearing the harvest date filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setCategoryFilter("All");
                setMaxPrice(150);
                setMaxDistance(300);
                setFreshAfterDate("");
              }}
              className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#14532D] rounded-lg cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredListings.map((item) => {
              const unitPrice = isBulkMode ? item.bulkPricePerKg : item.pricePerKg;
              const defaultQty = isBulkMode ? item.minBulkKg : 5;
              const step = isBulkMode ? 25 : 1;
              const currentQty = qtyMap[item.id] ?? defaultQty;
              const commodityKey = mapCropToAgmarknetCommodity(item.cropName);
              const mandiModal = benchmarksState.configured
                ? (benchmarksState.benchmarks[commodityKey] ?? null)
                : null;
              const mandiComparison = getListingMandiComparison(unitPrice, mandiModal);

              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div>
                    <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                      <CropImage
                        src={item.imageUrl}
                        alt={item.cropName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 space-y-3">
                      <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {item.category} · {item.grade} · {item.sellerRole === "fpo" ? "FPO Lot" : "Direct Farm"}
                        </span>
                        <span className="font-mono text-amber-700 font-semibold shrink-0 inline-flex items-center gap-0.5">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                          {item.rating.toFixed(1)}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-[#0F172A]">
                          {item.cropName}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {item.description || `Fresh harvest from ${item.location}.`}
                        </p>
                      </div>

                      <div className="flex items-baseline justify-between pt-1">
                        <div>
                          <span className="font-mono text-xl font-bold text-[#14532D] tabular-nums">
                            ₹{unitPrice}
                          </span>
                          <span className="text-xs text-slate-500"> / kg</span>
                          {isBulkMode && (
                            <span className="ml-2 text-xs text-slate-400 line-through font-mono">
                              ₹{item.pricePerKg}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-600 tabular-nums">
                          Stock: {item.stockKg.toLocaleString("en-IN")} kg
                        </div>
                      </div>

                      {mandiComparison && (
                        <div
                          className={`text-[11px] font-mono tabular-nums ${
                            mandiComparison.savingsPerKg > 0
                              ? "text-[#14532D] font-semibold"
                              : "text-slate-600"
                          }`}
                        >
                          {mandiComparison.label}
                        </div>
                      )}

                      <div className="text-xs text-slate-500 flex items-center justify-between border-t border-slate-100 pt-2.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          {item.sellerName} ({item.location}, {item.distanceKm} km)
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        Harvested: {item.harvestDate} · {t(language, "middlemanSavedTag")}
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-2 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <label htmlFor={`qty-${item.id}`} className="sr-only">
                        Quantity in kg for {item.cropName}
                      </label>
                      <input
                        id={`qty-${item.id}`}
                        type="number"
                        min={isBulkMode ? item.minBulkKg : 1}
                        max={item.stockKg}
                        step={step}
                        value={currentQty}
                        onChange={(e) =>
                          setQtyMap((prev) => ({
                            ...prev,
                            [item.id]: Math.max(1, Number(e.target.value)),
                          }))
                        }
                        className="w-20 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg text-center tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => onAddToCart(item, currentQty, isBulkMode)}
                        className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {t(language, "addToCart")} ({currentQty} kg)
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCompare(item.cropName, isBulkMode)}
                      className="w-full py-2 px-3 text-xs font-semibold text-[#14532D] bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t(language, "compareFarmers")}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bulk Buyer Custom Requirement (RFQ) Board */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              {t(language, "rfqBoardTitle")}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hotels, restaurants, and grocery retailers post bulk procurement requirements for instant AI farmer/FPO matching.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRfqForm((prev) => !prev)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#D97706] hover:bg-[#B45309] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {showRfqForm ? "Close RFQ Form" : t(language, "postRfqBtn")}
          </button>
        </div>

        {showRfqForm && (
          <form
            onSubmit={handleRfqSubmit}
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
          >
            {rfqError && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {rfqError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label htmlFor="rfq-crop" className="block text-xs font-semibold text-slate-700 mb-1">
                  Required Crop
                </label>
                <input
                  id="rfq-crop"
                  type="text"
                  value={rfqCrop}
                  onChange={(e) => setRfqCrop(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="rfq-cat" className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="rfq-cat"
                  value={rfqCategory}
                  onChange={(e) => setRfqCategory(e.target.value as CropCategory)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {CATEGORIES.filter((c) => c !== "All").map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rfq-qty" className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity (kg)
                </label>
                <input
                  id="rfq-qty"
                  type="number"
                  value={rfqQty}
                  onChange={(e) => setRfqQty(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="rfq-price" className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Price (₹/kg)
                </label>
                <input
                  id="rfq-price"
                  type="number"
                  value={rfqPrice}
                  onChange={(e) => setRfqPrice(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="rfq-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Delivery City & Date
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="rfq-loc"
                    type="text"
                    value={rfqLocation}
                    onChange={(e) => setRfqLocation(e.target.value)}
                    className="w-1/2 px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    aria-label="Required by date"
                    type="date"
                    value={rfqDate}
                    onChange={(e) => setRfqDate(e.target.value)}
                    className="w-1/2 px-1.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#14532D] rounded-lg cursor-pointer"
              >
                Publish Requirement & Auto-Match Farmers
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {rfqs.map((rfq) => {
            const matches = matchRfqToListings(rfq, listings).slice(0, 2);
            const aiState = aiRfqInsights[rfq.id];

            return (
              <div key={rfq.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">
                      {rfq.buyerOrg} · Delivery: {rfq.deliveryLocation} · By {rfq.requiredByDate}
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#0F172A] mt-0.5">
                      {rfq.quantityKg} kg {rfq.cropName} @ Target ₹{rfq.targetPricePerKg}/kg
                    </h3>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                    {rfq.status}
                  </span>
                </div>

                {/* Instant AI Matches */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Top Matched Farmers / FPOs:
                  </div>
                  {matches.length === 0 ? (
                    <p className="text-xs text-slate-500">No active inventory matches yet.</p>
                  ) : (
                    matches.map((m) => (
                      <div
                        key={m.listing.id}
                        className="flex items-center justify-between gap-2 p-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0F172A] truncate">
                            {m.listing.sellerName} ({m.listing.location})
                          </div>
                          <div className="text-slate-500 font-mono">
                            {m.listing.stockKg} kg avail · ₹{m.listing.bulkPricePerKg}/kg · Match {m.matchScore}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onAddToCart(
                              m.listing,
                              Math.min(m.listing.stockKg, rfq.quantityKg),
                              true
                            )
                          }
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#16A34A] rounded-md whitespace-nowrap cursor-pointer"
                        >
                          Order Lot
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Gemini Match Rationale */}
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={aiState?.loading}
                    onClick={() => handleGenerateAiMatch(rfq)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                    <span>{aiState?.loading ? "Analyzing supplier fit..." : "Get Gemini AI Procurement Plan"}</span>
                  </button>
                  {aiState?.error && (
                    <p className="text-xs text-red-700 mt-1.5">{aiState.error}</p>
                  )}
                  {aiState?.matchSummary && (
                    <div className="mt-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-slate-700 space-y-1">
                      <p className="font-medium text-[#14532D]">{aiState.matchSummary}</p>
                      {aiState.logisticsTips?.map((tip, i) => (
                        <p key={i} className="text-[11px] text-slate-600">
                          • {tip}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Orders & Tracking Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              {t(language, "ordersTitle")}
            </h2>
            <p className="text-xs text-slate-500">
              Track live farmgate dispatch, cancel before pickup, or rate farmers after delivery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("logistics")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Route Map</span>
          </button>
        </div>

        <div className="space-y-4">
          {orders.map((ord) => {
            const canCancel = ord.status === "Pending" || ord.status === "Accepted";
            const draft = reviewDrafts[ord.id] ?? { rating: 5, text: "" };

            return (
              <div
                key={ord.id}
                className="border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sm font-bold text-[#0F172A]">
                      {ord.id}
                    </span>
                    <span className="text-xs text-slate-500 ml-2">
                      {ord.buyerName} · {ord.deliveryCity} · {ord.paymentMethod} ({ord.paymentStatus})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-[#14532D] tabular-nums">
                      ₹{ord.totalAmount}
                    </span>
                    <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-800">
                      {ord.status}
                    </span>
                  </div>
                </div>

                <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  {ord.items.map((it, idx) => (
                    <span key={idx}>
                      {it.quantityKg} kg {it.cropName} ({it.sellerName})
                    </span>
                  ))}
                  <span className="text-[#16A34A] font-medium">
                    · Middleman Saved: ₹{ord.middlemanSaved}
                  </span>
                </div>

                {/* Timeline */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1">
                  {ord.timeline.map((step, i) => (
                    <span key={i} className="inline-flex items-center gap-1">
                      <PackageCheck className="w-3 h-3 text-[#16A34A]" aria-hidden="true" />
                      <strong className="text-slate-700">{step.status}</strong> ({step.timestamp})
                      {i < ord.timeline.length - 1 && <span aria-hidden="true">→</span>}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => onCancelOrder(ord.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Cancel Order (Before Dispatch)</span>
                    </button>
                  )}

                  {ord.status === "Delivered" && !ord.rating && (
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <select
                        aria-label={`Rate order ${ord.id}`}
                        value={draft.rating}
                        onChange={(e) =>
                          setReviewDrafts((prev) => ({
                            ...prev,
                            [ord.id]: { ...draft, rating: Number(e.target.value) },
                          }))
                        }
                        className="px-2 py-1 text-xs border border-slate-300 rounded-md"
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r} ★
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Share freshness review..."
                        value={draft.text}
                        onChange={(e) =>
                          setReviewDrafts((prev) => ({
                            ...prev,
                            [ord.id]: { ...draft, text: e.target.value },
                          }))
                        }
                        className="flex-1 sm:w-56 px-2.5 py-1 text-xs border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onSubmitReview(
                            ord.id,
                            draft.rating,
                            draft.text.trim() || "Great farmgate quality."
                          )
                        }
                        className="px-3 py-1 text-xs font-semibold text-white bg-[#14532D] rounded-md cursor-pointer"
                      >
                        Submit Review
                      </button>
                    </div>
                  )}

                  {ord.rating && (
                    <div className="text-xs text-amber-700 font-medium">
                      Rated {ord.rating}/5 ★ — “{ord.reviewText}”
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
