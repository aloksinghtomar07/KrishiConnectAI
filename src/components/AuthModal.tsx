import { useState } from "react";
import { KeyRound, ShieldCheck, User, X } from "lucide-react";
import type { Language, UserAccount, UserRole } from "../types/agri";
import { ROLE_LABELS } from "../utils/i18n";

interface AuthModalProps {
  isOpen: boolean;
  initialMode: "login" | "register" | "recover" | "profile";
  currentUser: UserAccount;
  users: UserAccount[];
  language: Language;
  onClose: () => void;
  onLoginSuccess: (user: UserAccount) => void;
  onRegisterUser: (user: UserAccount) => void;
  onUpdateProfile: (user: UserAccount) => void;
  onResetPassword: (identifier: string, newPassword: string) => boolean;
}

const ROLES: UserRole[] = [
  "farmer",
  "fpo",
  "consumer",
  "bulk_buyer",
  "delivery",
  "admin",
];

export function AuthModal({
  isOpen,
  initialMode,
  currentUser,
  users,
  language,
  onClose,
  onLoginSuccess,
  onRegisterUser,
  onUpdateProfile,
  onResetPassword,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register" | "otp" | "recover" | "profile">(initialMode);
  const [error, setError] = useState<string>("");
  const [infoMsg, setInfoMsg] = useState<string>("");

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState(currentUser.phone);
  const [loginPassword, setLoginPassword] = useState("password123");

  // Register state
  const [regName, setRegName] = useState("");
  const [regRole, setRegRole] = useState<UserRole>("farmer");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regLocation, setRegLocation] = useState("");
  const [regDistrict, setRegDistrict] = useState("");
  const [regExtra, setRegExtra] = useState("");

  // OTP state
  const [generatedOtp, setGeneratedOtp] = useState("482910");
  const [otpInput, setOtpInput] = useState("");
  const [otpPurpose, setOtpPurpose] = useState<"login" | "register" | "recover">("register");
  const [pendingUser, setPendingUser] = useState<UserAccount | null>(null);

  // Recover state
  const [recIdentifier, setRecIdentifier] = useState("");
  const [recNewPassword, setRecNewPassword] = useState("");
  const [recStep, setRecStep] = useState<"identify" | "verify">("identify");

  // Profile edit state
  const [profName, setProfName] = useState(currentUser.name);
  const [profPhone, setProfPhone] = useState(currentUser.phone);
  const [profLocation, setProfLocation] = useState(currentUser.location);
  const [profDistrict, setProfDistrict] = useState(currentUser.district);
  const [profOrg, setProfOrg] = useState(
    currentUser.fpoName || currentUser.organizationName || currentUser.vehicleInfo || ""
  );

  if (!isOpen) return null;

  function triggerOtp(purpose: "login" | "register" | "recover", userObj?: UserAccount) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedOtp(code);
    setOtpInput("");
    setOtpPurpose(purpose);
    if (userObj) setPendingUser(userObj);
    setError("");
    setInfoMsg(`Simulated SMS OTP sent: ${code}`);
    setMode("otp");
  }

  function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const id = loginIdentifier.trim().toLowerCase();
    if (!id || !loginPassword.trim()) {
      setError("Please enter both phone/email and password.");
      return;
    }
    const found = users.find(
      (u) => u.phone.toLowerCase() === id || u.email.toLowerCase() === id
    );
    if (!found) {
      setError("No account found with that phone number or email.");
      return;
    }
    if (found.password && found.password !== loginPassword) {
      setError("Incorrect password. Try password123 for demo accounts or use Password Recovery.");
      return;
    }
    triggerOtp("login", found);
  }

  function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!regName.trim() || !regPhone.trim() || !regEmail.trim() || !regPassword.trim() || !regLocation.trim()) {
      setError("Please fill all required registration fields.");
      return;
    }
    if (!/^\d{10}$/.test(regPhone.trim())) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    const duplicate = users.some(
      (u) => u.phone === regPhone.trim() || u.email.toLowerCase() === regEmail.trim().toLowerCase()
    );
    if (duplicate) {
      setError("An account with this phone or email already exists.");
      return;
    }

    const newUser: UserAccount = {
      id: `user-${Date.now()}`,
      name: regName.trim(),
      role: regRole,
      phone: regPhone.trim(),
      email: regEmail.trim(),
      password: regPassword,
      location: regLocation.trim(),
      district: regDistrict.trim() || regLocation.trim(),
      verified: regRole === "consumer" || regRole === "admin",
      otpVerified: true,
      fpoName: regRole === "fpo" ? regExtra.trim() || regName.trim() : undefined,
      organizationName: regRole === "bulk_buyer" ? regExtra.trim() || regName.trim() : undefined,
      vehicleInfo: regRole === "delivery" ? regExtra.trim() || "Light Commercial Vehicle" : undefined,
      rating: 4.8,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    triggerOtp("register", newUser);
  }

  function handleOtpVerify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setError("Enter the 6-digit numeric OTP.");
      return;
    }
    if (otpInput.trim() !== generatedOtp) {
      setError("OTP does not match. Check the simulated OTP code shown above.");
      return;
    }

    if (otpPurpose === "register" && pendingUser) {
      onRegisterUser(pendingUser);
      onClose();
    } else if (otpPurpose === "login" && pendingUser) {
      onLoginSuccess(pendingUser);
      onClose();
    } else if (otpPurpose === "recover") {
      setRecStep("verify");
      setMode("recover");
      setInfoMsg("OTP verified. Set your new password below.");
    }
  }

  function handleRecoverIdentify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const found = users.find(
      (u) =>
        u.phone.toLowerCase() === recIdentifier.trim().toLowerCase() ||
        u.email.toLowerCase() === recIdentifier.trim().toLowerCase()
    );
    if (!found) {
      setError("Account not found for recovery.");
      return;
    }
    triggerOtp("recover", found);
  }

  function handleRecoverSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (recNewPassword.trim().length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    const ok = onResetPassword(recIdentifier.trim(), recNewPassword.trim());
    if (!ok) {
      setError("Could not update password.");
      return;
    }
    setInfoMsg("Password updated! Sign in with your new password.");
    setLoginIdentifier(recIdentifier.trim());
    setLoginPassword(recNewPassword.trim());
    setRecStep("identify");
    setMode("login");
  }

  function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!profName.trim() || !profPhone.trim() || !profLocation.trim()) {
      setError("Name, phone, and location are required.");
      return;
    }
    const updated: UserAccount = {
      ...currentUser,
      name: profName.trim(),
      phone: profPhone.trim(),
      location: profLocation.trim(),
      district: profDistrict.trim() || profLocation.trim(),
      fpoName: currentUser.role === "fpo" ? profOrg.trim() : currentUser.fpoName,
      organizationName: currentUser.role === "bulk_buyer" ? profOrg.trim() : currentUser.organizationName,
      vehicleInfo: currentUser.role === "delivery" ? profOrg.trim() : currentUser.vehicleInfo,
    };
    onUpdateProfile(updated);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#16A34A]" aria-hidden="true" />
            <h2 id="auth-modal-title" className="font-display text-base font-bold text-[#0F172A]">
              {mode === "login" && "Account Sign In & 6-Digit OTP"}
              {mode === "register" && "Register New Account"}
              {mode === "otp" && "Verify 6-Digit OTP"}
              {mode === "recover" && "Password Recovery"}
              {mode === "profile" && "Profile & Location Settings"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        {mode !== "otp" && (
          <div className="flex border-b border-slate-200 px-6 bg-white gap-4 text-xs font-semibold">
            {(["login", "register", "recover", "profile"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setError("");
                  setInfoMsg("");
                  setMode(tab);
                }}
                className={`py-3 border-b-2 transition-colors capitalize cursor-pointer ${
                  mode === tab
                    ? "border-[#16A34A] text-[#14532D]"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                {tab === "recover" ? "Forgot Password" : tab}
              </button>
            ))}
          </div>
        )}

        <div className="p-6 max-h-[80vh] overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 text-xs font-medium text-[#14532D] bg-emerald-50 border border-emerald-200 rounded-lg">
              {infoMsg}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number or Email
                </label>
                <input
                  id="login-id"
                  type="text"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="9826011223 or email"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
                />
              </div>
              <div>
                <label htmlFor="login-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="login-pass"
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
                />
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-[11px] font-semibold text-slate-600 mb-2">
                  Quick Fill Demo Accounts (Password: password123):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {users.slice(0, 6).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setLoginIdentifier(u.phone);
                        setLoginPassword(u.password || "password123");
                      }}
                      className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded hover:border-[#16A34A] text-slate-700 cursor-pointer"
                    >
                      {ROLE_LABELS[u.role][language]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
              >
                Continue & Send 6-Digit OTP
              </button>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Mahesh Tiwari"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="reg-role" className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Role
                  </label>
                  <select
                    id="reg-role"
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r][language]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    10-Digit Mobile
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@domain.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                    City / Village
                  </label>
                  <input
                    id="reg-loc"
                    type="text"
                    value={regLocation}
                    onChange={(e) => setRegLocation(e.target.value)}
                    placeholder="e.g. Sehore"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="reg-dist" className="block text-xs font-semibold text-slate-700 mb-1">
                    District / State
                  </label>
                  <input
                    id="reg-dist"
                    type="text"
                    value={regDistrict}
                    onChange={(e) => setRegDistrict(e.target.value)}
                    placeholder="e.g. Sehore, MP"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {(regRole === "fpo" || regRole === "bulk_buyer" || regRole === "delivery") && (
                <div>
                  <label htmlFor="reg-extra" className="block text-xs font-semibold text-slate-700 mb-1">
                    {regRole === "fpo"
                      ? "FPO Cooperative Name"
                      : regRole === "bulk_buyer"
                        ? "Hotel / Business Name"
                        : "Vehicle Type & Capacity"}
                  </label>
                  <input
                    id="reg-extra"
                    type="text"
                    value={regExtra}
                    onChange={(e) => setRegExtra(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label htmlFor="reg-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors cursor-pointer"
              >
                Register & Verify OTP
              </button>
            </form>
          )}

          {mode === "otp" && (
            <form onSubmit={handleOtpVerify} className="space-y-4">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-xs font-semibold text-amber-900">
                  Simulated OTP Verification (Demo Sandbox)
                </p>
                <p className="text-xs text-amber-800 mt-1">
                  Enter the 6-digit verification code:{" "}
                  <span className="font-mono font-bold text-sm tracking-widest bg-white px-2 py-0.5 rounded border border-amber-300">
                    {generatedOtp}
                  </span>
                </p>
              </div>
              <div>
                <label htmlFor="otp-input" className="block text-xs font-semibold text-slate-700 mb-1">
                  6-Digit OTP Code
                </label>
                <input
                  id="otp-input"
                  type="text"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full px-4 py-2.5 text-center font-mono text-lg tracking-[0.35em] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  Verify & Continue
                </button>
                <button
                  type="button"
                  onClick={() => triggerOtp(otpPurpose, pendingUser ?? undefined)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Resend OTP
                </button>
              </div>
            </form>
          )}

          {mode === "recover" && (
            <div className="space-y-4">
              {recStep === "identify" ? (
                <form onSubmit={handleRecoverIdentify} className="space-y-4">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <KeyRound className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                    <span>Enter your registered mobile number or email to receive a reset OTP.</span>
                  </div>
                  <div>
                    <label htmlFor="rec-id" className="block text-xs font-semibold text-slate-700 mb-1">
                      Registered Mobile / Email
                    </label>
                    <input
                      id="rec-id"
                      type="text"
                      value={recIdentifier}
                      onChange={(e) => setRecIdentifier(e.target.value)}
                      placeholder="9826011223"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 text-sm font-semibold text-white bg-[#14532D] rounded-lg cursor-pointer"
                  >
                    Send Recovery OTP
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRecoverSave} className="space-y-4">
                  <div>
                    <label htmlFor="rec-new-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                      Set New Password
                    </label>
                    <input
                      id="rec-new-pass"
                      type="password"
                      value={recNewPassword}
                      onChange={(e) => setRecNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 text-sm font-semibold text-white bg-[#16A34A] rounded-lg cursor-pointer"
                  >
                    Save New Password
                  </button>
                </form>
              )}
            </div>
          )}

          {mode === "profile" && (
            <form onSubmit={handleProfileSave} className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center gap-2.5">
                  <User className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-[#0F172A]">{currentUser.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {ROLE_LABELS[currentUser.role][language]} ·{" "}
                      {currentUser.verified ? "Verified Account" : "Pending KYC Verification"}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs text-slate-600">{currentUser.rating.toFixed(1)} ★</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    id="prof-phone"
                    type="text"
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prof-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Location
                  </label>
                  <input
                    id="prof-loc"
                    type="text"
                    value={profLocation}
                    onChange={(e) => setProfLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="prof-dist" className="block text-xs font-semibold text-slate-700 mb-1">
                    District / Region
                  </label>
                  <input
                    id="prof-dist"
                    type="text"
                    value={profDistrict}
                    onChange={(e) => setProfDistrict(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {(currentUser.role === "fpo" ||
                currentUser.role === "bulk_buyer" ||
                currentUser.role === "delivery") && (
                <div>
                  <label htmlFor="prof-org" className="block text-xs font-semibold text-slate-700 mb-1">
                    Organization / Fleet Info
                  </label>
                  <input
                    id="prof-org"
                    type="text"
                    value={profOrg}
                    onChange={(e) => setProfOrg(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#14532D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Save Profile Changes
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
