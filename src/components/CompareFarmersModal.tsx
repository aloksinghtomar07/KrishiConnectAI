import { MapPin, Star, X } from "lucide-react";
import type { CropListing } from "../types/agri";

interface CompareFarmersModalProps {
  isOpen: boolean;
  cropQuery: string;
  listings: CropListing[];
  isBulkMode: boolean;
  onClose: () => void;
  onAddToCart: (listing: CropListing, quantityKg: number) => void;
}

export function CompareFarmersModal({
  isOpen,
  cropQuery,
  listings,
  isBulkMode,
  onClose,
  onAddToCart,
}: CompareFarmersModalProps) {
  if (!isOpen) return null;

  const normalized = cropQuery.toLowerCase().trim();
  const baseWord = normalized.split(" ").pop() || normalized;
  const comparable = listings
    .filter(
      (l) =>
        l.cropName.toLowerCase().includes(normalized) ||
        l.cropName.toLowerCase().includes(baseWord)
    )
    .sort((a, b) => {
      const pa = isBulkMode ? a.bulkPricePerKg : a.pricePerKg;
      const pb = isBulkMode ? b.bulkPricePerKg : b.pricePerKg;
      return pa - pb;
    });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-farmers-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-4xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 id="compare-farmers-title" className="font-display text-base font-bold text-[#0F172A]">
              Compare Farmers & FPOs — {cropQuery}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Side-by-side farmgate comparison ({isBulkMode ? "Bulk B2B Lots" : "Retail Packs"}) · Zero middleman markup
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close farmer comparison"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-x-auto">
          {comparable.length === 0 ? (
            <p className="text-sm text-slate-600 py-8 text-center">
              No matching growers found for comparison.
            </p>
          ) : (
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Grower / FPO</th>
                  <th className="py-2.5 px-3">Price / kg</th>
                  <th className="py-2.5 px-3">Available Stock</th>
                  <th className="py-2.5 px-3">Farm Distance</th>
                  <th className="py-2.5 px-3">Harvest Date</th>
                  <th className="py-2.5 px-3">Grade & Rating</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {comparable.map((item, idx) => {
                  const unitPrice = isBulkMode ? item.bulkPricePerKg : item.pricePerKg;
                  const addQty = isBulkMode ? item.minBulkKg : 5;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 pr-4">
                        <div className="font-semibold text-[#0F172A]">
                          {item.sellerName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item.sellerRole === "fpo"
                            ? `FPO Cooperative (${item.memberFarmersCount ?? 15} farmers)`
                            : "Verified Farmer"}
                          {idx === 0 && " · Lowest Farmgate Price"}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-[#14532D] tabular-nums">
                        ₹{unitPrice}/kg
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-700 tabular-nums">
                        {item.stockKg.toLocaleString("en-IN")} kg
                      </td>
                      <td className="py-3.5 px-3 text-slate-700">
                        <span className="inline-flex items-center gap-1 text-xs">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          {item.location} ({item.distanceKm} km)
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs text-slate-600 tabular-nums">
                        {item.harvestDate}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-700">
                        <div>{item.grade}</div>
                        <div className="inline-flex items-center gap-1 text-amber-700 font-mono">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                          {item.rating.toFixed(1)} ({item.reviewCount})
                        </div>
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onAddToCart(item, addQty);
                            onClose();
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg whitespace-nowrap cursor-pointer"
                        >
                          Add {addQty} kg
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
