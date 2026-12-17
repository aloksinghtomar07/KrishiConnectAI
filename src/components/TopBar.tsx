import { useState, useRef, useEffect } from "react";
import {
  Bell,
  Languages,
  RotateCcw,
  ShoppingBasket,
  Sprout,
  UserCheck,
  Menu,
  X,
} from "lucide-react";
import type {
  AppNotification,
  AppTab,
  Language,
  UserAccount,
  UserRole,
} from "../types/agri";
import { ROLE_LABELS, t } from "../utils/i18n";

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  currentUser: UserAccount;
  onSwitchRole: (role: UserRole) => void;
  language: Language;
  onToggleLanguage: () => void;
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  onNotificationClick: (notif: AppNotification) => void;
  cartCount: number;
  onOpenCart: () => void;
  onOpenAuth: (initialMode: "login" | "profile") => void;
  onResetDemo: () => void;
}

const ALL_ROLES: UserRole[] = [
  "consumer",
  "bulk_buyer",
  "farmer",
  "fpo",
  "delivery",
  "admin",
];

export function TopBar({
  activeTab,
  onSelectTab,
  currentUser,
  onSwitchRole,
  language,
  onToggleLanguage,
  notifications,
  onMarkAllRead,
  onNotificationClick,
  cartCount,
  onOpenCart,
  onOpenAuth,
  onResetDemo,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: "marketplace", label: t(language, "navMarketplace") },
    { id: "farmer", label: t(language, "navFarmer") },
    { id: "forecast", label: t(language, "navForecast") },
    { id: "pricing", label: t(language, "navPricing") },
    { id: "logistics", label: t(language, "navLogistics") },
    { id: "admin", label: t(language, "navAdmin") },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
        {/* Brand Zone */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab("marketplace")}
            className="flex items-center gap-1.5 sm:gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] rounded-md cursor-pointer"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#14532D] text-white flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              {t(language, "brandName")}
            </span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden xl:flex items-center gap-5 h-full"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`h-full px-1 text-[13px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? "border-[#16A34A] text-[#14532D] font-semibold"
                    : "border-transparent text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Utility & Role Switcher Zone */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <label htmlFor="role-switcher" className="sr-only">
            Switch Active Role
          </label>
          <select
            id="role-switcher"
            aria-label="Switch Active Role"
            value={currentUser.role}
            onChange={(e) => onSwitchRole(e.target.value as UserRole)}
            className="h-8 sm:h-9 px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#16A34A] cursor-pointer max-w-[82px] sm:max-w-[155px]"
          >
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r][language]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onOpenAuth("login")}
            aria-label={`Account and Sign In (${currentUser.name})`}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-semibold text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={`${currentUser.name} · Sign In / OTP / Profile`}
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-200" aria-hidden="true" />
            <span className="max-w-[80px] truncate">{currentUser.name.split(" ")[0]}</span>
            <span className="text-emerald-200 font-normal">· OTP</span>
          </button>

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label="Toggle language between English and Hindi"
            className="inline-flex items-center gap-1 h-8 sm:h-9 px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Languages className="hidden sm:inline w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{language === "en" ? "हिंदी" : "EN"}</span>
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 text-[10px] font-mono font-semibold bg-[#D97706] text-white rounded flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 bg-slate-50">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    {t(language, "notificationsTitle")}
                  </span>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-medium text-[#16A34A] hover:underline cursor-pointer"
                  >
                    {t(language, "markAllRead")}
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onNotificationClick(n);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                        n.read ? "opacity-75" : "bg-emerald-50/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          {n.title}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {n.timestamp}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                        {n.message}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Cart Button */}
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping cart (${cartCount} items)`}
            className="relative inline-flex items-center gap-1 h-8 sm:h-9 px-2 sm:px-2.5 text-xs font-semibold text-[#14532D] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBasket className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            <span className="font-mono tabular-nums">{cartCount}</span>
          </button>

          {/* Reset Demo Data */}
          <button
            type="button"
            onClick={onResetDemo}
            aria-label="Reset Demo Data"
            title={t(language, "resetDemo")}
            className="hidden sm:inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">{t(language, "resetDemo")}</span>
          </button>

          {/* Mobile Nav Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="xl:hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Tablet / Mobile compact navigation row */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2.5 text-xs font-semibold rounded-lg text-left transition-colors ${
                    isActive
                      ? "bg-[#14532D] text-white"
                      : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                onOpenAuth("login");
                setMobileMenuOpen(false);
              }}
              className="flex-1 py-2 text-xs font-semibold bg-[#14532D] text-white rounded-lg"
            >
              {t(language, "loginBtn")}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenAuth("profile");
                setMobileMenuOpen(false);
              }}
              className="flex-1 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg"
            >
              {t(language, "profileBtn")}
            </button>
            <button
              type="button"
              onClick={() => {
                onResetDemo();
                setMobileMenuOpen(false);
              }}
              className="py-2 px-3 text-xs font-medium border border-slate-200 text-slate-600 rounded-lg"
            >
              {t(language, "resetDemo")}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
