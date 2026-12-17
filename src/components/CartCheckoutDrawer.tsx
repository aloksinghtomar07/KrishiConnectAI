import { useState } from "react";
import { CheckCircle2, Minus, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import type { CartItem, CropListing, Order, PaymentMethod, UserAccount } from "../types/agri";
import { calculateCartBreakdown } from "../utils/agriLogic";

interface CartCheckoutDrawerProps {
  isOpen: boolean;
  cart: CartItem[];
  listings: CropListing[];
  currentUser: UserAccount;
  onClose: () => void;
  onUpdateQty: (listingId: string, newQty: number) => void;
  onRemoveItem: (listingId: string) => void;
  onPlaceOrder: (payload: {
    paymentMethod: PaymentMethod;
    deliveryAddress: string;
    deliveryCity: string;
  }) => Order | null;
}

const CITIES = ["Bhopal", "Indore", "Vidisha", "Jabalpur", "Nagpur"];

export function CartCheckoutDrawer({
  isOpen,
  cart,
  listings,
  currentUser,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onPlaceOrder,
}: CartCheckoutDrawerProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [upiId, setUpiId] = useState("buyer@okicici");
  const [deliveryAddress, setDeliveryAddress] = useState(
    currentUser.location || "Arera Colony, Bhopal"
  );
  const [deliveryCity, setDeliveryCity] = useState("Bhopal");
  const [error, setError] = useState("");
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  if (!isOpen) return null;

  const breakdown = calculateCartBreakdown(cart, listings);

  function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (cart.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (!deliveryAddress.trim()) {
      setError("Please enter a valid delivery address.");
      return;
    }
    if (paymentMethod === "UPI" && !upiId.includes("@")) {
      setError("Enter a valid UPI ID (e.g. name@okaxis).");
      return;
    }
    const order = onPlaceOrder({
      paymentMethod,
      deliveryAddress: deliveryAddress.trim(),
      deliveryCity,
    });
    if (order) {
      setPlacedOrder(order);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
    >
      <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 id="cart-drawer-title" className="font-display text-base font-bold text-[#0F172A]">
              Farm-to-Door Cart & Checkout
            </h2>
            <p className="text-xs text-slate-500">
              {breakdown.uniqueSellerCount} farm source(s) · {breakdown.totalWeightKg} kg total
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPlacedOrder(null);
              onClose();
            }}
            aria-label="Close cart drawer"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {placedOrder ? (
            <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-[#14532D]">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
                <h3 className="font-display text-base font-bold">
                  Order {placedOrder.id} Confirmed
                </h3>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Your farmgate order has been dispatched to the seller(s) and queued for consolidated route assignment to{" "}
                <strong>{placedOrder.deliveryCity}</strong>.
              </p>
              <div className="p-3 bg-white border border-emerald-200 rounded-lg text-xs space-y-1 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Paid / Due:</span>
                  <span className="font-bold text-[#0F172A]">₹{placedOrder.totalAmount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Mode:</span>
                  <span>{placedOrder.paymentMethod} ({placedOrder.paymentStatus})</span>
                </div>
                <div className="flex justify-between text-[#16A34A]">
                  <span>Middleman Fee Saved:</span>
                  <span className="font-bold">₹{placedOrder.middlemanSaved}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  onClose();
                }}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#14532D] rounded-lg cursor-pointer"
              >
                Track Order in Marketplace
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">Your produce basket is empty</p>
              <p className="text-xs text-slate-500">
                Add fresh vegetables, grains, or bulk FPO lots directly from verified farms.
              </p>
            </div>
          ) : (
            <>
              {/* Line Items */}
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {cart.map((item) => {
                  const listing = listings.find((l) => l.id === item.listingId);
                  if (!listing) return null;
                  const unitPrice = item.isBulkMode ? listing.bulkPricePerKg : listing.pricePerKg;
                  const step = item.isBulkMode ? 25 : 1;
                  const minQty = item.isBulkMode ? listing.minBulkKg : 1;

                  return (
                    <div key={item.listingId} className="p-3.5 bg-white flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">
                          {listing.cropName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {listing.sellerName} · {listing.location} · ₹{unitPrice}/kg
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            aria-label={`Decrease quantity of ${listing.cropName}`}
                            onClick={() =>
                              onUpdateQty(item.listingId, Math.max(minQty, item.quantityKg - step))
                            }
                            className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono text-xs font-semibold w-14 text-center tabular-nums">
                            {item.quantityKg} kg
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity of ${listing.cropName}`}
                            onClick={() =>
                              onUpdateQty(
                                item.listingId,
                                Math.min(listing.stockKg, item.quantityKg + step)
                              )
                            }
                            className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-[#0F172A] tabular-nums">
                          ₹{Math.round(unitPrice * item.quantityKg)}
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${listing.cropName} from cart`}
                          onClick={() => onRemoveItem(item.listingId)}
                          className="mt-2 p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Transparent Price Breakdown */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Farmgate Produce Subtotal</span>
                  <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                    ₹{breakdown.produceSubtotal}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Consolidated Logistics Fee</span>
                  <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                    ₹{breakdown.logisticsFee}
                  </span>
                </div>
                <div className="flex justify-between text-[#16A34A]">
                  <span>Route Consolidation Discount</span>
                  <span className="font-mono font-semibold tabular-nums">
                    −₹{breakdown.consolidationDiscount}
                  </span>
                </div>
                <div className="flex justify-between text-[#14532D] pt-1.5 border-t border-slate-200 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                    ₹0 Middleman Commission Saved
                  </span>
                  <span className="font-mono tabular-nums">₹{breakdown.middlemanSaved} saved</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#0F172A] pt-2 border-t border-slate-200">
                  <span>Total Payable</span>
                  <span className="font-mono tabular-nums">₹{breakdown.totalAmount}</span>
                </div>
              </div>

              {/* Checkout Form */}
              <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3">
                {error && (
                  <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="checkout-city" className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery City Zone
                  </label>
                  <select
                    id="checkout-city"
                    value={deliveryCity}
                    onChange={(e) => setDeliveryCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="checkout-addr" className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Address
                  </label>
                  <input
                    id="checkout-addr"
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Street, Colony, Landmark"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Payment Method
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(["UPI", "Card", "COD"] as PaymentMethod[]).map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          paymentMethod === method
                            ? "bg-[#14532D] text-white border-[#14532D]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {method === "COD" ? "Cash (COD)" : method}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === "UPI" && (
                  <div>
                    <label htmlFor="checkout-upi" className="block text-xs font-semibold text-slate-700 mb-1">
                      UPI ID (Simulated Instant Pay)
                    </label>
                    <input
                      id="checkout-upi"
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors cursor-pointer"
                >
                  Confirm Order · ₹{breakdown.totalAmount}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
