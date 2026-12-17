import { useEffect, useState } from "react";
import { AdminControlCenter } from "./components/AdminControlCenter";
import { AuthModal } from "./components/AuthModal";
import { CartCheckoutDrawer } from "./components/CartCheckoutDrawer";
import { CompareFarmersModal } from "./components/CompareFarmersModal";
import { FarmerDashboard } from "./components/FarmerDashboard";
import { ForecastingStudio } from "./components/ForecastingStudio";
import { MarketplaceView } from "./components/MarketplaceView";
import { PricePredictionEngine } from "./components/PricePredictionEngine";
import { SmartLogisticsHub } from "./components/SmartLogisticsHub";
import { TopBar } from "./components/TopBar";
import type {
  AppNotification,
  AppTab,
  BulkRFQ,
  CropListing,
  Order,
  OrderStatus,
  PaymentMethod,
  PersistedAppState,
  UserAccount,
  UserRole,
} from "./types/agri";
import { calculateCartBreakdown, matchRfqToListings } from "./utils/agriLogic";
import { ROLE_LABELS, t } from "./utils/i18n";
import { loadAppState, resetDemoState, saveAppState } from "./utils/storage";

export default function App() {
  const [state, setState] = useState<PersistedAppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<AppTab>("marketplace");
  const [cartOpen, setCartOpen] = useState(false);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: "login" | "profile";
  }>({ open: false, mode: "login" });
  const [compareState, setCompareState] = useState<{
    open: boolean;
    cropName: string;
    isBulkMode: boolean;
  }>({ open: false, cropName: "", isBulkMode: false });
  const [toastMessage, setToastMessage] = useState<string>("");

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  function showToast(msg: string) {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? "" : curr));
    }, 3200);
  }

  const currentUser =
    state.users.find((u) => u.id === state.currentUserId) ?? state.users[0];

  function handleSwitchRole(role: UserRole) {
    const matchedUser = state.users.find((u) => u.role === role);
    if (!matchedUser) return;
    setState((prev) => ({
      ...prev,
      currentUserId: matchedUser.id,
    }));
    if (role === "farmer" || role === "fpo") {
      setActiveTab("farmer");
    } else if (role === "delivery") {
      setActiveTab("logistics");
    } else if (role === "admin") {
      setActiveTab("admin");
    } else {
      setActiveTab("marketplace");
    }
    showToast(`Switched active role to ${ROLE_LABELS[role][state.language]} (${matchedUser.name})`);
  }

  function handleToggleLanguage() {
    setState((prev) => ({
      ...prev,
      language: prev.language === "en" ? "hi" : "en",
    }));
  }

  function handleResetDemo() {
    const fresh = resetDemoState();
    setState(fresh);
    setActiveTab("marketplace");
    showToast("Demo data reset to initial state.");
  }

  function handleAddToCart(
    listing: CropListing,
    quantityKg: number,
    isBulkMode: boolean
  ) {
    const clampedQty = Math.max(1, Math.min(listing.stockKg, quantityKg));
    setState((prev) => {
      const existing = prev.cart.find((c) => c.listingId === listing.id);
      const nextCart = existing
        ? prev.cart.map((c) =>
            c.listingId === listing.id
              ? {
                  ...c,
                  quantityKg: Math.min(listing.stockKg, c.quantityKg + clampedQty),
                  isBulkMode,
                }
              : c
          )
        : [...prev.cart, { listingId: listing.id, quantityKg: clampedQty, isBulkMode }];
      return { ...prev, cart: nextCart };
    });
    showToast(`Added ${clampedQty} kg ${listing.cropName} to cart.`);
  }

  function handleUpdateCartQty(listingId: string, newQty: number) {
    setState((prev) => ({
      ...prev,
      cart: prev.cart.map((c) =>
        c.listingId === listingId ? { ...c, quantityKg: newQty } : c
      ),
    }));
  }

  function handleRemoveCartItem(listingId: string) {
    setState((prev) => ({
      ...prev,
      cart: prev.cart.filter((c) => c.listingId !== listingId),
    }));
  }

  function handlePlaceOrder(payload: {
    paymentMethod: PaymentMethod;
    deliveryAddress: string;
    deliveryCity: string;
  }): Order | null {
    const breakdown = calculateCartBreakdown(state.cart, state.listings);
    if (breakdown.totalAmount <= 0) return null;

    const nowStamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const orderItems = state.cart
      .map((item) => {
        const l = state.listings.find((x) => x.id === item.listingId);
        if (!l) return null;
        const unitPrice = item.isBulkMode ? l.bulkPricePerKg : l.pricePerKg;
        return {
          listingId: l.id,
          cropName: l.cropName,
          sellerId: l.sellerId,
          sellerName: l.sellerName,
          sellerLocation: l.location,
          quantityKg: item.quantityKg,
          unitPricePerKg: unitPrice,
          lineTotal: Math.round(unitPrice * item.quantityKg),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const newOrder: Order = {
      id: `ORD-${Math.floor(4830 + Math.random() * 5000)}`,
      buyerId: currentUser.id,
      buyerName: currentUser.organizationName || currentUser.name,
      buyerRole: currentUser.role === "bulk_buyer" ? "bulk_buyer" : "consumer",
      items: orderItems,
      produceSubtotal: breakdown.produceSubtotal,
      logisticsFee: breakdown.logisticsFee,
      middlemanSaved: breakdown.middlemanSaved,
      totalAmount: breakdown.totalAmount,
      paymentMethod: payload.paymentMethod,
      paymentStatus: payload.paymentMethod === "COD" ? "Pending COD" : "Paid",
      status: "Pending",
      deliveryAddress: payload.deliveryAddress,
      deliveryCity: payload.deliveryCity,
      createdAt: nowStamp,
      timeline: [
        {
          status: "Pending",
          timestamp: nowStamp,
          note: `Order placed via ${payload.paymentMethod}`,
        },
      ],
    };

    setState((prev) => ({
      ...prev,
      orders: [newOrder, ...prev.orders],
      cart: [],
      listings: prev.listings.map((l) => {
        const bought = prev.cart.find((c) => c.listingId === l.id);
        return bought
          ? { ...l, stockKg: Math.max(0, l.stockKg - bought.quantityKg) }
          : l;
      }),
      notifications: [
        {
          id: `notif-${Date.now()}`,
          title: `New Order ${newOrder.id} Placed`,
          message: `${newOrder.buyerName} ordered ${breakdown.totalWeightKg} kg produce for ${payload.deliveryCity}.`,
          timestamp: "Just now",
          read: false,
          targetTab: "farmer",
        },
        ...prev.notifications,
      ],
    }));

    return newOrder;
  }

  function handlePostRfq(
    rfqInput: Omit<
      BulkRFQ,
      "id" | "buyerId" | "buyerName" | "buyerOrg" | "status" | "matchedListingIds" | "createdAt"
    >
  ) {
    const matches = matchRfqToListings(rfqInput, state.listings);
    const newRfq: BulkRFQ = {
      ...rfqInput,
      id: `rfq-${Date.now()}`,
      buyerId: currentUser.id,
      buyerName: currentUser.name,
      buyerOrg: currentUser.organizationName || currentUser.name,
      status: matches.length > 0 ? "Matched" : "Open",
      matchedListingIds: matches.slice(0, 3).map((m) => m.listing.id),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setState((prev) => ({
      ...prev,
      rfqs: [newRfq, ...prev.rfqs],
    }));
    showToast(`Bulk RFQ published with ${matches.length} matched supplier(s).`);
  }

  function handleCancelOrder(orderId: string) {
    const nowStamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: "Cancelled",
              paymentStatus: o.paymentStatus === "Paid" ? "Refunded" : o.paymentStatus,
              timeline: [
                ...o.timeline,
                { status: "Cancelled", timestamp: nowStamp, note: "Cancelled by buyer before dispatch" },
              ],
            }
          : o
      ),
    }));
    showToast(`Order ${orderId} cancelled.`);
  }

  function handleSubmitReview(orderId: string, rating: number, reviewText: string) {
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId ? { ...o, rating, reviewText } : o
      ),
    }));
    showToast("Thank you for rating the farmer!");
  }

  function handleAddListing(
    listingInput: Omit<CropListing, "id" | "rating" | "reviewCount">
  ) {
    const created: CropListing = {
      ...listingInput,
      id: `crop-${Date.now()}`,
      rating: 4.9,
      reviewCount: 1,
    };
    setState((prev) => ({
      ...prev,
      listings: [created, ...prev.listings],
    }));
    showToast(`Published ${created.cropName} (${created.stockKg} kg).`);
  }

  function handleUpdateListing(updated: CropListing) {
    setState((prev) => ({
      ...prev,
      listings: prev.listings.map((l) => (l.id === updated.id ? updated : l)),
    }));
    showToast(`Updated ${updated.cropName}.`);
  }

  function handleDeleteListing(listingId: string) {
    setState((prev) => ({
      ...prev,
      listings: prev.listings.filter((l) => l.id !== listingId),
      cart: prev.cart.filter((c) => c.listingId !== listingId),
    }));
    showToast("Listing deleted.");
  }

  function handleFarmerOrderAction(orderId: string, status: "Accepted" | "Rejected") {
    const nowStamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status,
              timeline: [
                ...o.timeline,
                { status, timestamp: nowStamp, note: `Updated by seller (${currentUser.name})` },
              ],
            }
          : o
      ),
    }));
    showToast(`Order ${orderId} marked ${status}.`);
  }

  function handleAssignDeliveryPartner(orderId: string, partnerId: string) {
    const partner = state.users.find((u) => u.id === partnerId);
    const nowStamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              deliveryPartnerId: partnerId || undefined,
              deliveryPartnerName: partner?.name,
              status: partnerId && (o.status === "Pending" || o.status === "Accepted") ? "Assigned" : o.status,
              timeline:
                partnerId && (o.status === "Pending" || o.status === "Accepted")
                  ? [
                      ...o.timeline,
                      {
                        status: "Assigned",
                        timestamp: nowStamp,
                        note: `Assigned to ${partner?.name}`,
                      },
                    ]
                  : o.timeline,
            }
          : o
      ),
    }));
  }

  function handleAdvanceOrderStatus(orderId: string, nextStatus: OrderStatus) {
    const nowStamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              paymentStatus:
                nextStatus === "Delivered" && o.paymentMethod === "COD"
                  ? "Paid"
                  : o.paymentStatus,
              timeline: [
                ...o.timeline,
                {
                  status: nextStatus,
                  timestamp: nowStamp,
                  note: `Route update by ${o.deliveryPartnerName || currentUser.name}`,
                },
              ],
            }
          : o
      ),
    }));
    showToast(`Order ${orderId} updated to "${nextStatus}".`);
  }

  function handleToggleUserVerification(userId: string) {
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId ? { ...u, verified: !u.verified } : u
      ),
    }));
  }

  function handleNotificationClick(notif: AppNotification) {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notif.id ? { ...n, read: true } : n
      ),
    }));
    if (notif.targetTab) {
      setActiveTab(notif.targetTab);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] overflow-x-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        currentUser={currentUser}
        onSwitchRole={handleSwitchRole}
        language={state.language}
        onToggleLanguage={handleToggleLanguage}
        notifications={state.notifications}
        onMarkAllRead={() =>
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.map((n) => ({ ...n, read: true })),
          }))
        }
        onNotificationClick={handleNotificationClick}
        cartCount={state.cart.length}
        onOpenCart={() => setCartOpen(true)}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        onResetDemo={handleResetDemo}
      />

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#14532D] text-white text-xs font-semibold rounded-lg shadow-lg border border-emerald-700"
        >
          {toastMessage}
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-6 sm:py-8">
        {activeTab === "marketplace" && (
          <MarketplaceView
            listings={state.listings}
            rfqs={state.rfqs}
            orders={state.orders}
            currentUser={currentUser}
            language={state.language}
            onAddToCart={handleAddToCart}
            onOpenCompare={(cropName, isBulkMode) =>
              setCompareState({ open: true, cropName, isBulkMode })
            }
            onPostRfq={handlePostRfq}
            onCancelOrder={handleCancelOrder}
            onSubmitReview={handleSubmitReview}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === "farmer" && (
          <FarmerDashboard
            currentUser={currentUser}
            listings={state.listings}
            orders={state.orders}
            rfqs={state.rfqs}
            language={state.language}
            onAddListing={handleAddListing}
            onUpdateListing={handleUpdateListing}
            onDeleteListing={handleDeleteListing}
            onUpdateOrderStatus={handleFarmerOrderAction}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === "forecast" && (
          <ForecastingStudio language={state.language} />
        )}

        {activeTab === "pricing" && (
          <PricePredictionEngine language={state.language} />
        )}

        {activeTab === "logistics" && (
          <SmartLogisticsHub
            orders={state.orders}
            listings={state.listings}
            users={state.users}
            currentUser={currentUser}
            language={state.language}
            onAssignDeliveryPartner={handleAssignDeliveryPartner}
            onAdvanceOrderStatus={handleAdvanceOrderStatus}
          />
        )}

        {activeTab === "admin" && (
          <AdminControlCenter
            users={state.users}
            listings={state.listings}
            orders={state.orders}
            language={state.language}
            onToggleUserVerification={handleToggleUserVerification}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <strong className="text-[#0F172A]">{t(state.language, "brandName")}</strong> ·{" "}
            {t(state.language, "tagline")}
          </div>
          <div>
            {t(state.language, "simulatedBadge")} · Persisted locally in browser storage
          </div>
        </div>
      </footer>

      <AuthModal
        key={`${authModal.open}-${authModal.mode}-${currentUser.id}`}
        isOpen={authModal.open}
        initialMode={authModal.mode}
        currentUser={currentUser}
        users={state.users}
        language={state.language}
        onClose={() => setAuthModal({ open: false, mode: "login" })}
        onLoginSuccess={(user) => {
          setState((prev) => ({ ...prev, currentUserId: user.id }));
          showToast(`Signed in as ${user.name}`);
        }}
        onRegisterUser={(newUser) => {
          setState((prev) => ({
            ...prev,
            users: [...prev.users, newUser],
            currentUserId: newUser.id,
          }));
          showToast(`Registered & verified ${newUser.name}`);
        }}
        onUpdateProfile={(updatedUser) => {
          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u.id === updatedUser.id ? updatedUser : u
            ),
          }));
          showToast("Profile updated.");
        }}
        onResetPassword={(identifier, newPass) => {
          const idLower = identifier.toLowerCase();
          const exists = state.users.some(
            (u) => u.phone.toLowerCase() === idLower || u.email.toLowerCase() === idLower
          );
          if (!exists) return false;
          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u.phone.toLowerCase() === idLower || u.email.toLowerCase() === idLower
                ? { ...u, password: newPass }
                : u
            ),
          }));
          return true;
        }}
      />

      <CompareFarmersModal
        isOpen={compareState.open}
        cropQuery={compareState.cropName}
        listings={state.listings}
        isBulkMode={compareState.isBulkMode}
        onClose={() => setCompareState({ open: false, cropName: "", isBulkMode: false })}
        onAddToCart={(listing, qty) =>
          handleAddToCart(listing, qty, compareState.isBulkMode)
        }
      />

      <CartCheckoutDrawer
        isOpen={cartOpen}
        cart={state.cart}
        listings={state.listings}
        currentUser={currentUser}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
  );
}
