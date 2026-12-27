"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import EnquiryModal from "@/components/ui/EnquiryModal";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  IndianRupee,
  KeyRound,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
} from "lucide-react";

interface ActiveLoanSummary {
  loanId: string;
  loanType: number;
  loanTypeLabel: string;
  planId: string;
  planName: string;
  branchName?: string | null;
  sanctionedAmount: number;
  disbursedAmount: number;
  emiAmount: number;
  tenureMonths: number;
  interestRate: number;
  interestRateType: string;
  repaymentStatus: string;
  mandateStatus: string;
  totalPaidAmount: number;
  outstandingAmount: number;
  totalEmis: number;
  paidEmisCount: number;
  remainingEmisCount: number;
  nextEmiDueDate?: string | null;
  nextEmiAmount?: number | null;
  nextEmiNumber?: number | null;
  sanctionedAt?: string | null;
  disbursedAt?: string | null;
}

interface VerifiedCustomerLoansPayload {
  verified: boolean;
  customer: {
    customerId: string | null;
    name: string;
    maskedAadhaar: string;
    maskedMobile: string;
    city?: string | null;
    state?: string | null;
  };
  loans: ActiveLoanSummary[];
}

function getClientBackendBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_CLIENT_API_URL;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, "").replace(/\/api\/v1$/i, "");
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname.toLowerCase();
    if (host.includes("kmflabz.space") || host.includes("staging") || host === "localhost" || host === "127.0.0.1") {
      return "https://staging.kmfcoreapi.in";
    }
  }
  return "https://kmfcoreapi.in";
}

function maskMobileFirstEightDigits(rawMobile: string): string {
  const digits = String(rawMobile || "").replace(/\D/g, "").slice(-10);
  if (digits.length < 2) return "********";
  return `********${digits.slice(-2)}`;
}

function formatInr(amount: number | null | undefined): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDmyDate(value?: string | null): string {
  if (!value) return "—";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split("-");
    return `${d}-${m}-${y}`;
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.day}-${map.month}-${map.year}`;
}

export default function CheckLoanClient() {
  const [modalOpen, setModalOpen] = useState(false);
  const [inquiryTopic, setInquiryTopic] = useState("Loan Status Assistance");

  // 3 segmented 4-digit Aadhaar groups (Box 1 & Box 2 = first 8 masked digits, Box 3 = last 4 unmasked digits => 12 total)
  const [aadhaarSegments, setAadhaarSegments] = useState<[string, string, string]>(["", "", ""]);
  const segRefs = [
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
    useRef<HTMLInputElement | null>(null),
  ];

  // Press-and-hold "Unmask" state: reveals first 8 digits ONLY while pressed
  const [isUnmaskedPressed, setIsUnmaskedPressed] = useState(false);

  // Remote Lookup, OTP Send & Verify state
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatch, setSearchMatch] = useState<{
    aadhaar12: string;
    maskedMobile: string;
    activeLoanCount: number;
  } | null>(null);

  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [otpInput, setOtpInput] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpSuccessMsg, setOtpSuccessMsg] = useState<string | null>(null);
  const [verifiedLoanData, setVerifiedLoanData] = useState<VerifiedCustomerLoansPayload | null>(null);

  // Ensure mouse/touch release outside button always re-masks first 8 Aadhaar digits
  useEffect(() => {
    if (!isUnmaskedPressed) return;
    const handleRelease = () => setIsUnmaskedPressed(false);
    window.addEventListener("mouseup", handleRelease);
    window.addEventListener("touchend", handleRelease);
    window.addEventListener("touchcancel", handleRelease);
    window.addEventListener("blur", handleRelease);
    return () => {
      window.removeEventListener("mouseup", handleRelease);
      window.removeEventListener("touchend", handleRelease);
      window.removeEventListener("touchcancel", handleRelease);
      window.removeEventListener("blur", handleRelease);
    };
  }, [isUnmaskedPressed]);

  // 60-second Resend OTP countdown timer
  useEffect(() => {
    if (resendCountdown <= 0) return;
    const id = setInterval(() => {
      setResendCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [resendCountdown]);

  const handleOpenEnquiry = (topic?: string) => {
    setInquiryTopic(topic || "Loan Status Assistance");
    setModalOpen(true);
  };

  const resetDownstreamVerification = () => {
    setSearchMatch(null);
    setOtpChallengeId(null);
    setOtpSent(false);
    setResendCountdown(0);
    setOtpInput("");
    setOtpError(null);
    setOtpSuccessMsg(null);
    setVerifiedLoanData(null);
  };

  const handleSegmentChange = (idx: 0 | 1 | 2, rawValue: string) => {
    const clean = rawValue.replace(/\D/g, "");
    setSearchError(null);
    resetDownstreamVerification();

    if (clean.length > 4) {
      const full = clean.slice(0, 12);
      const next: [string, string, string] = [
        full.slice(0, 4),
        full.slice(4, 8),
        full.slice(8, 12),
      ];
      setAadhaarSegments(next);
      if (full.length >= 12) {
        segRefs[2].current?.focus();
      } else if (full.length >= 8) {
        segRefs[2].current?.focus();
      } else if (full.length >= 4) {
        segRefs[1].current?.focus();
      }
      return;
    }

    const updated: [string, string, string] = [...aadhaarSegments] as [string, string, string];
    updated[idx] = clean.slice(0, 4);
    setAadhaarSegments(updated);

    if (clean.length === 4 && idx < 2) {
      segRefs[idx + 1].current?.focus();
    }
  };

  const handleSegmentPaste = (e: React.ClipboardEvent<HTMLInputElement>, startIdx: 0 | 1 | 2) => {
    const pastedDigits = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pastedDigits) return;
    e.preventDefault();
    setSearchError(null);
    resetDownstreamVerification();

    if (pastedDigits.length > 4 || startIdx === 0) {
      const full = pastedDigits.slice(0, 12);
      setAadhaarSegments([full.slice(0, 4), full.slice(4, 8), full.slice(8, 12)]);
      const focusIdx = Math.min(2, Math.floor(Math.max(0, full.length - 1) / 4));
      segRefs[focusIdx].current?.focus();
      return;
    }

    const updated: [string, string, string] = [...aadhaarSegments] as [string, string, string];
    updated[startIdx] = pastedDigits.slice(0, 4);
    setAadhaarSegments(updated);
    if (pastedDigits.length === 4 && startIdx < 2) {
      segRefs[startIdx + 1].current?.focus();
    }
  };

  const handleSegmentKeyDown = (idx: 0 | 1 | 2, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && aadhaarSegments[idx].length === 0 && idx > 0) {
      e.preventDefault();
      segRefs[idx - 1].current?.focus();
    }
  };

  const handleSearchAadhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    resetDownstreamVerification();

    const fullAadhaar = aadhaarSegments.join("");
    if (aadhaarSegments.some((seg) => seg.length !== 4) || !/^\d{12}$/.test(fullAadhaar)) {
      setSearchError("Please enter a complete 12-digit numeric Aadhaar number (4 digits in each box).");
      return;
    }
    if (/^0{12}$/.test(fullAadhaar)) {
      setSearchError("Invalid Aadhaar number. Please check and enter a valid 12-digit Aadhaar number.");
      return;
    }

    setSearching(true);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(
        `${apiBase}/api/v1/public/loans/search-by-aadhaar?aadhaarNumber=${encodeURIComponent(fullAadhaar)}`,
        { method: "GET", headers: { Accept: "application/json" } }
      );
      const body = await res.json();
      setSearching(false);

      if (!res.ok || !body?.success || !body?.data) {
        setSearchError(body?.error || "No active loan found for the provided Aadhaar number.");
        return;
      }

      const rawMob = String(body.data.mobileNumber || "").replace(/\D/g, "");
      if (rawMob.length < 10) {
        setSearchError("Registered mobile number is invalid or unavailable for this loan account.");
        return;
      }

      const maskedMobile = maskMobileFirstEightDigits(rawMob);
      setSearchMatch({
        aadhaar12: fullAadhaar,
        maskedMobile,
        activeLoanCount: Number(body.data.activeLoanCount || 1),
      });
    } catch (err: any) {
      setSearching(false);
      setSearchError(err?.message || "Unable to connect to the loan verification server. Please try again.");
    }
  };

  const handleSendOtp = async () => {
    if (!searchMatch || sendingOtp) return;
    if (otpSent && resendCountdown > 0) return;

    setOtpError(null);
    setOtpSuccessMsg(null);
    setSendingOtp(true);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(`${apiBase}/api/v1/public/loans/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ aadhaarNumber: searchMatch.aadhaar12 }),
      });
      const body = await res.json();
      setSendingOtp(false);

      if (!res.ok || !body?.success || !body?.data) {
        if (typeof body?.retryAfterSeconds === "number" && body.retryAfterSeconds > 0) {
          setResendCountdown(body.retryAfterSeconds);
          setOtpSent(true);
        }
        setOtpError(body?.error || "Failed to send verification OTP SMS.");
        return;
      }

      setOtpChallengeId(body.data.challengeId || null);
      setOtpSent(true);
      setResendCountdown(Number(body.data.resendAfterSeconds || 60));
      setOtpInput("");
      setOtpSuccessMsg(`A 6-digit OTP has been sent to "${searchMatch.maskedMobile}".`);
    } catch (err: any) {
      setSendingOtp(false);
      setOtpError(err?.message || "Network error while sending OTP SMS.");
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchMatch || verifyingOtp) return;

    setOtpError(null);
    setOtpSuccessMsg(null);

    const cleanOtp = otpInput.replace(/\D/g, "");
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError("Please enter the 6-digit numeric OTP sent to your registered mobile number.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(`${apiBase}/api/v1/public/loans/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          aadhaarNumber: searchMatch.aadhaar12,
          challengeId: otpChallengeId,
          otp: cleanOtp,
        }),
      });
      const body = await res.json();
      setVerifyingOtp(false);

      if (!res.ok || !body?.success || !body?.data) {
        setOtpError(body?.error || "OTP verification failed. Please check the code and retry.");
        return;
      }

      setVerifiedLoanData(body.data);
      setOtpSuccessMsg("OTP verified successfully. Active loan details loaded.");
    } catch (err: any) {
      setVerifyingOtp(false);
      setOtpError(err?.message || "Unable to verify OTP. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-[#030508] text-slate-100 flex flex-col font-sans">
      <Navbar onOpenEnquiry={handleOpenEnquiry} />

      <main className="flex-1 pt-28 sm:pt-32 pb-20 relative overflow-hidden">
        {/* Ambient radial accents */}
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 w-[780px] h-[340px] bg-gradient-to-r from-emerald-500/10 via-cyan-500/10 to-violet-500/10 blur-3xl rounded-full" />

        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 space-y-6">
          {/* Breadcrumb */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-cyan-400 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Aadhaar &amp; OTP Secured Loan Portal</span>
            </div>
          </div>

          {/* Primary Heading & Aadhaar Search Card */}
          <div className="rounded-3xl bg-[#070C18]/90 backdrop-blur-xl border border-white/10 p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="space-y-2 text-center sm:text-left">
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight font-heading text-white">
                Check your loan
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                Verify your identity with your 12-digit Aadhaar number and registered mobile OTP to access your active loan account.
              </p>
            </div>

            <form onSubmit={handleSearchAadhaar} className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="block text-xs sm:text-sm font-bold text-slate-200 font-mono">
                  Enter your Aadhaar Number
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  First 8 digits masked • Last 4 digits visible
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* 3 Segregated 4-Digit Input Boxes (8 masked + 4 unmasked = 12 digits) */}
                <div className="flex-1 grid grid-cols-3 gap-2.5 sm:gap-3">
                  {([0, 1, 2] as const).map((idx) => {
                    const shouldMask = idx < 2 && !isUnmaskedPressed;
                    return (
                      <input
                        key={idx}
                        ref={segRefs[idx]}
                        type={shouldMask ? "password" : "text"}
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        value={aadhaarSegments[idx]}
                        onChange={(e) => handleSegmentChange(idx, e.target.value)}
                        onPaste={(e) => handleSegmentPaste(e, idx)}
                        onKeyDown={(e) => handleSegmentKeyDown(idx, e)}
                        placeholder={idx < 2 ? "••••" : "1234"}
                        aria-label={`Aadhaar digits group ${idx + 1}`}
                        className="w-full h-12 px-3 rounded-xl bg-[#030508] border border-white/15 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 text-center font-mono text-base sm:text-lg font-bold tracking-[0.22em] text-white outline-none transition"
                      />
                    );
                  })}
                </div>

                {/* Press-and-Hold Unmask Eye Button + Search Button */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onMouseDown={() => setIsUnmaskedPressed(true)}
                    onMouseUp={() => setIsUnmaskedPressed(false)}
                    onMouseLeave={() => setIsUnmaskedPressed(false)}
                    onTouchStart={(e) => {
                      e.preventDefault();
                      setIsUnmaskedPressed(true);
                    }}
                    onTouchEnd={() => setIsUnmaskedPressed(false)}
                    onTouchCancel={() => setIsUnmaskedPressed(false)}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        setIsUnmaskedPressed(true);
                      }
                    }}
                    onKeyUp={() => setIsUnmaskedPressed(false)}
                    onBlur={() => setIsUnmaskedPressed(false)}
                    className={`h-12 px-3.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 select-none transition cursor-pointer ${
                      isUnmaskedPressed
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                        : "bg-white/5 border-white/15 text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                    title="Press and hold to temporarily unmask all 12 Aadhaar digits"
                    aria-label="Unmask Aadhaar number while pressed"
                  >
                    {isUnmaskedPressed ? (
                      <Eye className="w-4 h-4 text-cyan-300" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-slate-400" />
                    )}
                    <span>Unmask</span>
                  </button>

                  <button
                    type="submit"
                    disabled={searching}
                    className="h-12 px-5 rounded-xl font-mono font-bold text-xs sm:text-sm text-[#030508] bg-gradient-to-r from-emerald-400 via-cyan-400 to-emerald-300 hover:brightness-110 transition shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {searching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{searching ? "Searching..." : "Search"}</span>
                  </button>
                </div>
              </div>
            </form>

            {searchError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{searchError}</span>
              </div>
            )}

            {/* Step 2: Registered Masked Mobile + Send OTP */}
            {searchMatch && !verifiedLoanData && (
              <div className="pt-4 border-t border-white/10 space-y-4 animate-in fade-in duration-200">
                <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                      <Phone className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                          Active Loan Record Located
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                          {searchMatch.activeLoanCount} Active Loan{searchMatch.activeLoanCount !== 1 ? "s" : ""}
                        </span>
                      </div>
                      <p className="text-sm text-slate-200">
                        OTP will be sent to the registered mobile number{" "}
                        <span className="font-mono font-bold text-cyan-300">
                          &quot;{searchMatch.maskedMobile}&quot;
                        </span>
                      </p>
                    </div>
                  </div>

                  {!otpSent && (
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                      className="h-11 px-5 rounded-xl font-mono font-bold text-xs text-white bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 transition shadow-md shadow-cyan-500/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {sendingOtp ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>{sendingOtp ? "Sending OTP..." : "Send OTP"}</span>
                    </button>
                  )}
                </div>

                {/* Step 3: 6-Digit Numeric OTP Entry + 60s Countdown + Verify OTP */}
                {otpSent && (
                  <form
                    onSubmit={handleVerifyOtp}
                    className="p-5 rounded-2xl bg-[#030508]/80 border border-cyan-400/25 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-mono font-bold text-cyan-300">
                        <KeyRound className="w-4 h-4" />
                        <span>Enter 6-Digit Verification OTP</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {resendCountdown > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-lg">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Resend in {resendCountdown}s</span>
                          </span>
                        ) : (
                          <span className="text-xs font-mono text-emerald-400">
                            Ready to resend OTP
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={resendCountdown > 0 || sendingOtp}
                          className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${sendingOtp ? "animate-spin" : ""}`} />
                          <span>Resend OTP</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => {
                          setOtpError(null);
                          setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                        }}
                        placeholder="Enter 6-digit OTP"
                        aria-label="Enter 6-digit numeric OTP"
                        className="flex-1 h-12 px-4 rounded-xl bg-[#070C18] border border-white/15 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 font-mono text-lg font-bold tracking-[0.35em] text-center text-white outline-none transition"
                      />
                      <button
                        type="submit"
                        disabled={verifyingOtp || otpInput.length !== 6}
                        className="h-12 px-6 rounded-xl font-mono font-bold text-xs sm:text-sm text-[#030508] bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 transition shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {verifyingOtp ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>{verifyingOtp ? "Verifying..." : "Verify OTP"}</span>
                      </button>
                    </div>
                  </form>
                )}

                {otpSuccessMsg && !verifiedLoanData && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>{otpSuccessMsg}</span>
                  </div>
                )}

                {otpError && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{otpError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Step 4: Verified Active Loan Details */}
            {verifiedLoanData && (
              <div className="pt-5 border-t border-white/10 space-y-5 animate-in fade-in duration-300">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <BadgeCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-sm font-bold text-white">
                        {verifiedLoanData.customer.name}
                      </p>
                      <p className="text-xs font-mono text-emerald-300">
                        Aadhaar {verifiedLoanData.customer.maskedAadhaar} • Mobile {verifiedLoanData.customer.maskedMobile}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetDownstreamVerification();
                      setSearchError(null);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-mono text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition cursor-pointer"
                  >
                    Search Another Loan
                  </button>
                </div>

                <div className="space-y-4">
                  {verifiedLoanData.loans.map((loan) => (
                    <div
                      key={loan.loanId}
                      className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base sm:text-lg font-black font-mono text-cyan-300">
                              {loan.loanId}
                            </span>
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 uppercase">
                              {loan.repaymentStatus}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/5 text-slate-300 border border-white/10">
                              {loan.loanTypeLabel}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {loan.planName}
                            {loan.branchName ? ` • ${loan.branchName}` : ""}
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <span className="text-[10px] font-mono uppercase text-slate-400 block">
                            Monthly EMI
                          </span>
                          <span className="text-lg font-black font-mono text-emerald-400">
                            {formatInr(loan.emiAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[10px] font-mono text-slate-400 block">
                            Sanctioned Amount
                          </span>
                          <span className="font-mono font-bold text-white mt-0.5 block">
                            {formatInr(loan.sanctionedAmount)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[10px] font-mono text-slate-400 block">
                            Tenure &amp; Rate
                          </span>
                          <span className="font-mono font-bold text-white mt-0.5 block">
                            {loan.tenureMonths}M • {loan.interestRate}% ({loan.interestRateType})
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[10px] font-mono text-slate-400 block">
                            Total Paid ({loan.paidEmisCount}/{loan.totalEmis || loan.tenureMonths})
                          </span>
                          <span className="font-mono font-bold text-emerald-400 mt-0.5 block">
                            {formatInr(loan.totalPaidAmount)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[10px] font-mono text-slate-400 block">
                            Outstanding Balance
                          </span>
                          <span className="font-mono font-bold text-amber-300 mt-0.5 block">
                            {formatInr(loan.outstandingAmount)}
                          </span>
                        </div>
                      </div>

                      {loan.nextEmiDueDate && (
                        <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-cyan-200 font-mono">
                            <Calendar className="w-4 h-4 text-cyan-400 shrink-0" />
                            <span>
                              Next EMI #{loan.nextEmiNumber} Due:{" "}
                              <strong className="text-white">{formatDmyDate(loan.nextEmiDueDate)}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono font-bold text-white">
                            <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{formatInr(loan.nextEmiAmount)}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />
      <EnquiryModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultInterest={inquiryTopic}
      />
    </div>
  );
}
