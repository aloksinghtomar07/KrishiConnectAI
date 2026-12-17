import { CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import type {
  CropListing,
  Language,
  Order,
  UserAccount,
} from "../types/agri";
import { ROLE_LABELS, t } from "../utils/i18n";

interface AdminControlCenterProps {
  users: UserAccount[];
  listings: CropListing[];
  orders: Order[];
  language: Language;
  onToggleUserVerification: (userId: string) => void;
}

const AI_MONITORING_LOGS = [
  {
    id: "LOG-901",
    module: "Demand Forecasting Studio",
    cropRegion: "Tomato · Bhopal (7d)",
    metric: "MAPE 6.4%",
    status: "Nominal",
    timestamp: "2026-12-16 08:00",
  },
  {
    id: "LOG-902",
    module: "Price Prediction Engine",
    cropRegion: "Sharbati Wheat · Vidisha",
    metric: "R² 0.91",
    status: "Nominal",
    timestamp: "2026-12-16 07:30",
  },
  {
    id: "LOG-903",
    module: "Demand Forecasting Studio",
    cropRegion: "Red Onion · Nashik-Indore",
    metric: "MAPE 8.1%",
    status: "Drift Watch",
    timestamp: "2026-12-16 06:45",
  },
  {
    id: "LOG-904",
    module: "Route Consolidation Engine",
    cropRegion: "Sehore → Bhopal Corridor",
    metric: "22% Cost Reduction",
    status: "Nominal",
    timestamp: "2026-12-16 06:15",
  },
];

export function AdminControlCenter({
  users,
  listings,
  orders,
  language,
  onToggleUserVerification,
}: AdminControlCenterProps) {
  const validOrders = orders.filter(
    (o) => o.status !== "Cancelled" && o.status !== "Rejected"
  );
  const gmv = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalMiddlemanSaved = validOrders.reduce(
    (sum, o) => sum + o.middlemanSaved,
    0
  );
  const activeFarmersFpos = users.filter(
    (u) => u.role === "farmer" || u.role === "fpo"
  ).length;
  const activeBulkBuyers = users.filter((u) => u.role === "bulk_buyer").length;

  const completedOrActive = orders.filter(
    (o) => o.status !== "Cancelled" && o.status !== "Rejected"
  ).length;
  const fulfillmentRate =
    orders.length > 0 ? Math.round((completedOrActive / orders.length) * 100) : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0F172A]">
            {t(language, "adminTitle")}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Platform GMV, middleman savings impact, farmer/FPO KYC verification, and simulated AI model monitoring.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {listings.length} active listings · {orders.length} total orders
        </span>
      </div>

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Platform GMV</div>
          <div className="font-mono text-xl font-bold text-[#0F172A] mt-1 tabular-nums">
            ₹{gmv.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
          <div className="text-xs text-[#14532D]">Middleman Fees Saved</div>
          <div className="font-mono text-xl font-bold text-[#14532D] mt-1 tabular-nums">
            ₹{totalMiddlemanSaved.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Farmers & FPOs</div>
          <div className="font-mono text-xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {activeFarmersFpos}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Bulk Buyers (B2B)</div>
          <div className="font-mono text-xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {activeBulkBuyers}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Order Fulfillment Rate</div>
          <div className="font-mono text-xl font-bold text-[#16A34A] mt-1 tabular-nums">
            {fulfillmentRate}%
          </div>
        </div>
      </div>

      {/* User & FPO Verification Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            User & FPO KYC Verification Queue
          </h2>
          <span className="text-xs text-slate-500">
            {users.filter((u) => !u.verified).length} pending review
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Account Name</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3">Verification State</th>
                <th className="py-2.5 pl-3 text-right">Admin Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-[#0F172A]">{u.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {u.phone} · {u.email}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-700">
                    {ROLE_LABELS[u.role][language]}
                  </td>
                  <td className="py-3 px-3 text-slate-600">{u.district}</td>
                  <td className="py-3 px-3">
                    {u.verified ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#16A34A]">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#D97706]">
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        Pending KYC
                      </span>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleUserVerification(u.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        u.verified
                          ? "border border-slate-200 text-slate-700 hover:bg-slate-100"
                          : "bg-[#16A34A] text-white hover:bg-[#15803D]"
                      }`}
                    >
                      {u.verified ? "Revoke Verification" : "Approve & Verify"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* AI Model Accuracy & Monitoring Logs */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            AI Forecasting & Pricing Accuracy Logs
          </h2>
          <span className="text-xs font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
            {t(language, "simulatedBadge")}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-semibold text-slate-500">
                <th className="py-2 pr-3">Run ID</th>
                <th className="py-2 px-3">Model Module</th>
                <th className="py-2 px-3">Crop / Corridor</th>
                <th className="py-2 px-3">Validation Metric</th>
                <th className="py-2 px-3">State</th>
                <th className="py-2 pl-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {AI_MONITORING_LOGS.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-slate-700">
                    {log.id}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#0F172A]">{log.module}</td>
                  <td className="py-2.5 px-3 text-slate-600">{log.cropRegion}</td>
                  <td className="py-2.5 px-3 font-mono text-[#14532D] font-semibold">
                    {log.metric}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                      {log.status}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono text-slate-500">
                    {log.timestamp}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
