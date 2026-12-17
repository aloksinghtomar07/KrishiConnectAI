import { useState } from "react";
import {
  Check,
  Edit3,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { CROP_IMAGE_PRESETS } from "../data/seedData";
import type {
  BulkRFQ,
  CropCategory,
  CropListing,
  Language,
  Order,
  QualityGrade,
  UserAccount,
} from "../types/agri";
import { generatePricePrediction, validateListingInput } from "../utils/agriLogic";
import { t } from "../utils/i18n";
import { CropImage } from "./CropImage";

interface FarmerDashboardProps {
  currentUser: UserAccount;
  listings: CropListing[];
  orders: Order[];
  rfqs: BulkRFQ[];
  language: Language;
  onAddListing: (listing: Omit<CropListing, "id" | "rating" | "reviewCount">) => void;
  onUpdateListing: (listing: CropListing) => void;
  onDeleteListing: (listingId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: "Accepted" | "Rejected") => void;
  onNavigateTab: (tab: "forecast" | "pricing") => void;
}

const CATEGORIES: CropCategory[] = [
  "Vegetables",
  "Fruits",
  "Grains",
  "Pulses",
  "Spices",
];

const GRADES: QualityGrade[] = ["Grade A", "Grade B", "Organic Certified"];

export function FarmerDashboard({
  currentUser,
  listings,
  orders,
  rfqs,
  language,
  onAddListing,
  onUpdateListing,
  onDeleteListing,
  onUpdateOrderStatus,
  onNavigateTab,
}: FarmerDashboardProps) {
  const isFpoOrFarmer = currentUser.role === "fpo" || currentUser.role === "farmer";
  const myListings = isFpoOrFarmer
    ? listings.filter((l) => l.sellerId === currentUser.id)
    : listings;

  const incomingOrders = orders.filter((o) =>
    isFpoOrFarmer
      ? o.items.some((it) => it.sellerId === currentUser.id)
      : true
  );

  const totalEarnings = incomingOrders
    .filter((o) => o.status !== "Cancelled" && o.status !== "Rejected")
    .reduce((sum, o) => sum + o.produceSubtotal, 0);

  const totalStockKg = myListings.reduce((sum, l) => sum + l.stockKg, 0);
  const pendingOrdersCount = incomingOrders.filter((o) => o.status === "Pending").length;

  // Form Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cropName, setCropName] = useState("");
  const [category, setCategory] = useState<CropCategory>("Vegetables");
  const [stockKg, setStockKg] = useState("250");
  const [minBulkKg, setMinBulkKg] = useState("50");
  const [pricePerKg, setPricePerKg] = useState("22");
  const [bulkPricePerKg, setBulkPricePerKg] = useState("19");
  const [harvestDate, setHarvestDate] = useState("2026-12-16");
  const [location, setLocation] = useState(currentUser.location || "Sehore");
  const [grade, setGrade] = useState<QualityGrade>("Grade A");
  const [imageUrl, setImageUrl] = useState(CROP_IMAGE_PRESETS[0].url);
  const [memberFarmersCount, setMemberFarmersCount] = useState("15");
  const [formError, setFormError] = useState("");

  // Gemini insights state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiInsight, setAiInsight] = useState<{
    topInsight: string;
    recommendedAction: string;
    bulkOpportunity: string;
  } | null>(null);

  const tomatoPriceBench = generatePricePrediction("Tomato", "Bhopal", "Grade A");

  function openNewForm() {
    setEditingId(null);
    setCropName("");
    setCategory("Vegetables");
    setStockKg("250");
    setMinBulkKg("50");
    setPricePerKg("22");
    setBulkPricePerKg("19");
    setHarvestDate("2026-12-16");
    setLocation(currentUser.location || "Sehore");
    setGrade("Grade A");
    setImageUrl(CROP_IMAGE_PRESETS[0].url);
    setFormError("");
    setFormOpen(true);
  }

  function openEditForm(item: CropListing) {
    setEditingId(item.id);
    setCropName(item.cropName);
    setCategory(item.category);
    setStockKg(String(item.stockKg));
    setMinBulkKg(String(item.minBulkKg));
    setPricePerKg(String(item.pricePerKg));
    setBulkPricePerKg(String(item.bulkPricePerKg));
    setHarvestDate(item.harvestDate);
    setLocation(item.location);
    setGrade(item.grade);
    setImageUrl(item.imageUrl);
    setMemberFarmersCount(String(item.memberFarmersCount ?? 15));
    setFormError("");
    setFormOpen(true);
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSaveListing(e: React.FormEvent) {
    e.preventDefault();
    const err = validateListingInput({
      cropName,
      stockKg: Number(stockKg),
      pricePerKg: Number(pricePerKg),
      bulkPricePerKg: Number(bulkPricePerKg),
      harvestDate,
      location,
    });
    if (err) {
      setFormError(err);
      return;
    }

    if (editingId) {
      const existing = listings.find((l) => l.id === editingId);
      if (existing) {
        onUpdateListing({
          ...existing,
          cropName: cropName.trim(),
          category,
          stockKg: Number(stockKg),
          minBulkKg: Number(minBulkKg) || 50,
          pricePerKg: Number(pricePerKg),
          bulkPricePerKg: Number(bulkPricePerKg),
          harvestDate,
          location: location.trim(),
          grade,
          imageUrl,
          memberFarmersCount:
            existing.sellerRole === "fpo" ? Number(memberFarmersCount) || 15 : undefined,
        });
      }
    } else {
      const sellerRole = currentUser.role === "fpo" ? "fpo" : "farmer";
      onAddListing({
        sellerId: currentUser.id,
        sellerName: currentUser.fpoName || currentUser.name,
        sellerRole,
        cropName: cropName.trim(),
        category,
        stockKg: Number(stockKg),
        minBulkKg: Number(minBulkKg) || 50,
        pricePerKg: Number(pricePerKg),
        bulkPricePerKg: Number(bulkPricePerKg),
        harvestDate,
        location: location.trim(),
        distanceKm: 32,
        grade,
        imageUrl,
        isFpoConsolidated: sellerRole === "fpo",
        memberFarmersCount: sellerRole === "fpo" ? Number(memberFarmersCount) || 15 : undefined,
      });
    }
    setFormOpen(false);
  }

  async function handleFetchAiInsights() {
    setAiLoading(true);
    setAiError("");
    try {
      const res = await fetch("/api/ai/farmer-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sellerName: currentUser.name,
          location: currentUser.location,
          language,
          activeCrops: myListings.map((l) => ({
            crop: l.cropName,
            stockKg: l.stockKg,
            pricePerKg: l.pricePerKg,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || "Unable to fetch Gemini insights.");
      } else {
        setAiInsight(data);
      }
    } catch {
      setAiError("Network error contacting AI advisor.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {t(language, "farmerDashboardTitle")}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Active Seller: <strong>{currentUser.fpoName || currentUser.name}</strong> ({currentUser.location})
            {currentUser.role === "fpo" && ` · Collective FPO Inventory (${currentUser.memberCount ?? 148} member farmers)`}
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t(language, "addListingBtn")}</span>
        </button>
      </div>

      {/* AI Price/Demand Alert Banner */}
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <TrendingUp className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-xs font-bold text-amber-950">
              AI Price & Demand Alert · {t(language, "simulatedBadge")}
            </div>
            <p className="text-xs text-amber-900 mt-0.5">
              Tomato prices in Bhopal are projected to rise +{tomatoPriceBench.expectedGainPct}% (₹{tomatoPriceBench.currentReferencePrice}/kg → ₹{tomatoPriceBench.predicted7dPrice}/kg over 7 days). Recommended Window: <strong>{tomatoPriceBench.sellingWindow}</strong>.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab("pricing")}
            className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer"
          >
            Inspect Price Engine
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Crop Listings</div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {myListings.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Orders</div>
          <div className="font-mono text-2xl font-bold text-[#D97706] mt-1 tabular-nums">
            {pendingOrdersCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Farmgate Earnings</div>
          <div className="font-mono text-2xl font-bold text-[#14532D] mt-1 tabular-nums">
            ₹{totalEarnings.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Available Stock</div>
          <div className="font-mono text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {totalStockKg.toLocaleString("en-IN")} kg
          </div>
        </div>
      </div>

      {/* Crop Listing Manager (CRUD) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Produce Inventory & Listing Manager
          </h2>
          <span className="text-xs font-mono text-slate-500">{myListings.length} active lots</span>
        </div>

        {myListings.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <p className="text-sm font-semibold text-slate-700">No crop listings yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Click “Add Crop Listing” above to publish your harvest directly to buyers.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Crop</th>
                  <th className="py-2.5 px-3">Category & Grade</th>
                  <th className="py-2.5 px-3">Stock (kg)</th>
                  <th className="py-2.5 px-3">Retail / Bulk</th>
                  <th className="py-2.5 px-3">Harvest & Location</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {myListings.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-10 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                          <CropImage
                            src={item.imageUrl}
                            alt={item.cropName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <div className="font-semibold text-[#0F172A]">{item.cropName}</div>
                          <div className="text-[11px] text-slate-500">
                            {item.sellerName}
                            {item.isFpoConsolidated && ` · ${item.memberFarmersCount ?? 15} FPO Farmers`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {item.category} · {item.grade}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-[#0F172A] tabular-nums">
                      {item.stockKg.toLocaleString("en-IN")} kg
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums">
                      <span className="font-bold text-[#14532D]">₹{item.pricePerKg}</span> /{" "}
                      <span className="text-slate-600">₹{item.bulkPricePerKg} bulk</span>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      <span className="font-mono">{item.harvestDate}</span> · {item.location}
                    </td>
                    <td className="py-3 pl-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        aria-label={`Edit ${item.cropName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteListing(item.id)}
                        aria-label={`Delete ${item.cropName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Incoming Orders & AI Insights Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Incoming Retail & Bulk Orders
          </h2>
          {incomingOrders.length === 0 ? (
            <p className="text-xs text-slate-500">No incoming orders yet.</p>
          ) : (
            <div className="space-y-3">
              {incomingOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-4 border border-slate-200 rounded-xl space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {ord.id}
                      </span>
                      <span className="text-xs text-slate-500 ml-2">
                        {ord.buyerName} ({ord.buyerRole === "bulk_buyer" ? "Bulk B2B" : "Retail"})
                      </span>
                    </div>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                      {ord.status} · {ord.paymentStatus}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    {ord.items.map((it, i) => (
                      <span key={i}>
                        {i > 0 && ", "}
                        {it.quantityKg} kg {it.cropName}
                      </span>
                    ))}{" "}
                    · Farmgate Value: <strong className="font-mono text-[#14532D]">₹{ord.produceSubtotal}</strong>
                  </div>
                  {ord.status === "Pending" && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onUpdateOrderStatus(ord.id, "Accepted")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Accept Order</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateOrderStatus(ord.id, "Rejected")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AI Farmer Insights */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              AI Farmer Insights & Nearby Bulk Demand
            </h2>
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleFetchAiInsights}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#14532D] rounded-lg hover:bg-[#166534] cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>{aiLoading ? "Thinking..." : "Ask Gemini AI"}</span>
            </button>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
            <div className="font-semibold text-[#0F172A]">
              Active Nearby Bulk Buyer Requests ({rfqs.length})
            </div>
            {rfqs.slice(0, 3).map((r) => (
              <div key={r.id} className="flex justify-between text-slate-600 border-t border-slate-200/70 pt-1.5">
                <span>
                  {r.buyerOrg} · <strong>{r.cropName}</strong>
                </span>
                <span className="font-mono text-[#14532D]">
                  {r.quantityKg} kg @ ₹{r.targetPricePerKg}
                </span>
              </div>
            ))}
          </div>

          <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-1.5 text-xs">
            <div className="font-semibold text-[#14532D]">
              Local Demand & Recommended Farmgate Pricing
            </div>
            <p className="text-slate-700">
              High predicted demand in Bhopal & Indore for <strong>Tomatoes</strong> (₹{tomatoPriceBench.predicted7dPrice}/kg projected) and <strong>Sharbati Wheat</strong> (₹30/kg Grade-A).
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab("forecast")}
              className="text-xs font-semibold text-[#16A34A] hover:underline cursor-pointer"
            >
              Explore 7–30 Day Regional Forecast →
            </button>
          </div>

          {aiError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {aiError}
            </div>
          )}

          {aiInsight && (
            <div className="p-4 bg-white border border-emerald-300 rounded-xl space-y-2 text-xs">
              <div className="font-bold text-[#14532D]">Gemini AI Advisory</div>
              <p className="text-slate-700">{aiInsight.topInsight}</p>
              <p className="text-slate-700">
                <strong>Recommended Action:</strong> {aiInsight.recommendedAction}
              </p>
              <p className="text-slate-700">
                <strong>Bulk Opportunity:</strong> {aiInsight.bulkOpportunity}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Listing Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="listing-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 id="listing-modal-title" className="font-display text-base font-bold text-[#0F172A]">
                {editingId ? "Edit Crop Listing" : "Add New Crop Listing"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close listing form"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveListing} className="p-6 max-h-[80vh] overflow-y-auto space-y-3">
              {formError && (
                <div className="p-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="crop-name-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Crop Name
                  </label>
                  <input
                    id="crop-name-input"
                    type="text"
                    value={cropName}
                    onChange={(e) => setCropName(e.target.value)}
                    placeholder="e.g. Organic Spinach"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="crop-cat-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="crop-cat-input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CropCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="crop-stock-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Stock (kg)
                  </label>
                  <input
                    id="crop-stock-input"
                    type="number"
                    value={stockKg}
                    onChange={(e) => setStockKg(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="crop-price-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Retail Price (₹/kg)
                  </label>
                  <input
                    id="crop-price-input"
                    type="number"
                    value={pricePerKg}
                    onChange={(e) => setPricePerKg(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="crop-bulk-price-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Bulk Price (₹/kg)
                  </label>
                  <input
                    id="crop-bulk-price-input"
                    type="number"
                    value={bulkPricePerKg}
                    onChange={(e) => setBulkPricePerKg(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="crop-date-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Harvest Date
                  </label>
                  <input
                    id="crop-date-input"
                    type="date"
                    value={harvestDate}
                    onChange={(e) => setHarvestDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="crop-loc-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Farm Location
                  </label>
                  <input
                    id="crop-loc-input"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="crop-grade-input" className="block text-xs font-semibold text-slate-700 mb-1">
                    Quality Grade
                  </label>
                  <select
                    id="crop-grade-input"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value as QualityGrade)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {GRADES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {currentUser.role === "fpo" && (
                <div>
                  <label htmlFor="fpo-farmers-count" className="block text-xs font-semibold text-slate-700 mb-1">
                    Contributing Member Farmers (FPO Collective)
                  </label>
                  <input
                    id="fpo-farmers-count"
                    type="number"
                    value={memberFarmersCount}
                    onChange={(e) => setMemberFarmersCount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {/* Image Preset & Upload */}
              <div className="space-y-2 pt-1">
                <span className="block text-xs font-semibold text-slate-700">
                  Crop Photo (Choose Preset or Upload Image)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CROP_IMAGE_PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => setImageUrl(p.url)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                        imageUrl === p.url
                          ? "bg-[#14532D] text-white border-[#14532D]"
                          : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload Custom Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg cursor-pointer"
                >
                  {editingId ? "Save Changes" : "Publish Listing"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
