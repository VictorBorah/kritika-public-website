"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import EnquiryModal from "@/components/ui/EnquiryModal";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  IndianRupee,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";

interface PublicPaymentLinkInfo {
  channelProtocol?: "PG_CHECKOUT" | "PAYMENT_LINK" | string;
  linkId: string;
  cfLinkId?: string | null;
  orderId?: string | null;
  cfOrderId?: string | null;
  paymentSessionId?: string | null;
  shortUrl: string | null;
  amount: number;
  principalOutstanding: number;
  bounceTotal: number;
  linkScope: string;
  coveredBounceIds?: string[];
  isCombined?: boolean;
  needsAmountRefresh?: boolean;
  expiresAt?: string | null;
  linkStatus?: string;
  environment?: string | null;
}

interface PublicBounceChargeItem {
  bounceId: string;
  repaymentId: string;
  emiNumber?: number | null;
  assessmentMonth?: string | null;
  amount: number;
  outstandingAmount: number;
  bounceStatus: string;
  parentEmiPaid?: boolean;
  activePaymentLink?: PublicPaymentLinkInfo | null;
}

interface PublicRepaymentScheduleRow {
  repaymentId: string;
  loanId: string;
  emiNumber: number;
  scheduledDate?: string | null;
  scheduledAmount: number;
  principalComponent: number;
  interestComponent: number;
  amountPaid: number;
  outstandingAmount: number;
  emiStatus: string;
  isPaid: boolean;
  isSkipped: boolean;
  isAdvancePaidMandateSkipped: boolean;
  isDeferredSkipped: boolean;
  skipReason?: string | null;
  awaitingMandate: boolean;
  mandateStatus?: string;
  paidOn?: string | null;
  lateFeeApplied: number;
  unpaidBounceTotal: number;
  totalPayableNow: number;
  unpaidBounces: Array<{
    bounceId: string;
    assessmentMonth?: string | null;
    amount: number;
    outstandingAmount: number;
    bounceStatus: string;
    activePaymentLink?: PublicPaymentLinkInfo | null;
  }>;
  activePaymentLink?: PublicPaymentLinkInfo | null;
  activeBounceLink?: PublicPaymentLinkInfo | null;
  canPayNow: boolean;
  canPayBounceNow: boolean;
  isLockedByPreviousUnpaidEmi?: boolean;
}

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
  nextEmiRepaymentId?: string | null;
  nextEmiDueDate?: string | null;
  nextEmiAmount?: number | null;
  nextEmiNumber?: number | null;
  nextEmiBounceTotal?: number;
  nextEmiTotalPayable?: number | null;
  nextEmiPaymentLink?: PublicPaymentLinkInfo | null;
  nextEmiAwaitingMandate?: boolean;
  pendingBounceCharges?: PublicBounceChargeItem[];
  totalBounceOutstanding?: number;
  sanctionedAt?: string | null;
  disbursedAt?: string | null;
}

interface VerifiedCustomerLoansPayload {
  verified: boolean;
  portalToken?: string;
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

const PORTAL_SESSION_STORAGE_KEY = "kmf_check_loan_portal_session_v1";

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
  if (!value) return "-";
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
  const [portalToken, setPortalToken] = useState<string | null>(null);
  const [activeEnvironment, setActiveEnvironment] = useState<string | null>(null);

  // Entire Repayment Schedule modal & Cashfree Payment Link state (schedule hidden by default)
  const [scheduleModalLoanId, setScheduleModalLoanId] = useState<string | null>(null);
  const [scheduleRows, setScheduleRows] = useState<PublicRepaymentScheduleRow[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [activeGatewayLink, setActiveGatewayLink] = useState<{
    loanId: string;
    label: string;
    link: PublicPaymentLinkInfo;
  } | null>(null);
  const [verifyingLinkId, setVerifyingLinkId] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<{
    type: "success" | "info" | "error";
    message: string;
  } | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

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

  const cashfreeInstancesRef = useRef<{ sandbox?: any; production?: any }>({});
  const [cashfreeSdkReady, setCashfreeSdkReady] = useState(false);

  const getCashfreeSdkInstance = (envHint?: string | null) => {
    if (typeof window === "undefined" || typeof window.Cashfree !== "function") return null;
    const mode: "sandbox" | "production" =
      String(envHint || activeEnvironment || "production").toLowerCase() === "sandbox"
        ? "sandbox"
        : "production";
    if (!cashfreeInstancesRef.current[mode]) {
      cashfreeInstancesRef.current[mode] = window.Cashfree({ mode });
    }
    return cashfreeInstancesRef.current[mode];
  };

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.Cashfree === "function") {
      setCashfreeSdkReady(true);
    }
  }, []);

  // Direct Checkout Link Mode (?pay_link=ORD_... shared from LMS Repayment Ledger / EMI Details)
  const [directPayLinkId, setDirectPayLinkId] = useState<string | null>(null);
  const [directPayLoading, setDirectPayLoading] = useState(false);
  const [directPayError, setDirectPayError] = useState<string | null>(null);
  const [directPayVerifying, setDirectPayVerifying] = useState(false);
  const [directPayCheckoutBusy, setDirectPayCheckoutBusy] = useState(false);
  const [directPayFeedback, setDirectPayFeedback] = useState<{
    type: "success" | "info" | "error";
    message: string;
  } | null>(null);
  const [directPayData, setDirectPayData] = useState<{
    channelProtocol: string;
    linkId: string;
    orderId: string;
    paymentSessionId: string | null;
    shortUrl: string | null;
    amount: number;
    linkScope: string;
    linkStatus: string;
    expiresAt: string | null;
    environment: string;
    loanId: string;
    repaymentId: string | null;
    emiNumber: number | null;
    dueDate: string | null;
    planName: string | null;
    borrowerDisplay: string;
  } | null>(null);

  const verifyDirectCheckoutLink = async (linkIdRef: string) => {
    setDirectPayVerifying(true);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(
        `${apiBase}/api/v1/public/loans/pay/${encodeURIComponent(linkIdRef)}/verify`,
        { method: "POST" }
      );
      const body = await res.json();
      if (!res.ok || !body?.success || !body?.data) {
        setDirectPayFeedback({
          type: "error",
          message: body?.error || "Unable to verify payment status right now.",
        });
        return;
      }
      setDirectPayData((prev) =>
        prev
          ? {
              ...prev,
              linkStatus: body.data.linkStatus,
            }
          : prev
      );
      if (body.data.paid) {
        setDirectPayFeedback({
          type: "success",
          message: "Payment confirmed via Cashfree! Your installment has been settled cleanly.",
        });
      } else {
        setDirectPayFeedback({
          type: "info",
          message: `Current payment link status: ${body.data.linkStatus}. Click Pay Now via Cashfree to complete payment.`,
        });
      }
    } catch (err: any) {
      setDirectPayFeedback({
        type: "error",
        message: err?.message || "Network error while verifying payment status.",
      });
    } finally {
      setDirectPayVerifying(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const payLinkParam = params.get("pay_link");
    if (!payLinkParam || !payLinkParam.trim()) return;
    const cleanRef = payLinkParam.trim();
    setDirectPayLinkId(cleanRef);
    setDirectPayLoading(true);
    setDirectPayError(null);

    const apiBase = getClientBackendBaseUrl();
    fetch(`${apiBase}/api/v1/public/loans/pay/${encodeURIComponent(cleanRef)}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok || !j?.success || !j?.data) {
          setDirectPayError(j?.error || "Payment link not found or expired.");
          return;
        }
        setDirectPayData(j.data);
        if (j.data.environment) setActiveEnvironment(j.data.environment);
        if (String(j.data.linkStatus || "").toUpperCase() === "PAID") {
          setDirectPayFeedback({
            type: "success",
            message: "This payment link has already been paid and settled.",
          });
        } else if (params.get("verify_link_id") || params.get("order_id")) {
          verifyDirectCheckoutLink(cleanRef);
        }
      })
      .catch((err: any) => {
        setDirectPayError(err?.message || "Unable to load payment link details.");
      })
      .finally(() => {
        setDirectPayLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLaunchDirectPayCheckout = async () => {
    if (!directPayData) return;
    if (String(directPayData.linkStatus || "").toUpperCase() === "PAID") return;

    const isPgCheckout =
      directPayData.channelProtocol === "PG_CHECKOUT" || Boolean(directPayData.paymentSessionId);
    if (isPgCheckout && directPayData.paymentSessionId) {
      const cf = getCashfreeSdkInstance(directPayData.environment);
      if (!cf) {
        setDirectPayFeedback({
          type: "error",
          message: "Cashfree Checkout SDK is still loading. Please wait a second and click Pay Now again.",
        });
        return;
      }
      setDirectPayCheckoutBusy(true);
      setDirectPayFeedback({
        type: "info",
        message: `Opening Cashfree Checkout for ${formatInr(directPayData.amount)}...`,
      });
      try {
        const result = await cf.checkout({
          paymentSessionId: directPayData.paymentSessionId,
          redirectTarget: "_modal",
        });
        if (result?.error) {
          setDirectPayFeedback({
            type: "info",
            message: "Payment checkout was closed or not completed. Click Pay Now via Cashfree to retry.",
          });
        } else if (result?.paymentDetails) {
          await verifyDirectCheckoutLink(directPayData.orderId || directPayData.linkId);
        }
      } catch (err: any) {
        setDirectPayFeedback({
          type: "error",
          message: err?.message || "Unable to launch Cashfree Checkout.",
        });
      } finally {
        setDirectPayCheckoutBusy(false);
      }
      return;
    }

    if (directPayData.shortUrl && typeof window !== "undefined") {
      window.open(directPayData.shortUrl, "_blank", "noopener,noreferrer");
    }
  };

  const persistPortalSession = (token: string | null, payload: VerifiedCustomerLoansPayload | null, envName: string | null) => {
    if (typeof window === "undefined") return;
    try {
      if (!token || !payload) {
        window.sessionStorage.removeItem(PORTAL_SESSION_STORAGE_KEY);
        return;
      }
      window.sessionStorage.setItem(
        PORTAL_SESSION_STORAGE_KEY,
        JSON.stringify({
          portalToken: token,
          verifiedLoanData: payload,
          activeEnvironment: envName,
          savedAtMs: Date.now(),
        })
      );
    } catch {
      // ignore storage errors
    }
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
    setPortalToken(null);
    setActiveEnvironment(null);
    setScheduleModalLoanId(null);
    setScheduleRows([]);
    setScheduleError(null);
    setActiveGatewayLink(null);
    setPaymentFeedback(null);
    persistPortalSession(null, null, null);
  };

  // Handle ESC key and body scroll lock for Repayment Schedule modal
  useEffect(() => {
    if (!scheduleModalLoanId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setScheduleModalLoanId(null);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "auto";
    };
  }, [scheduleModalLoanId]);

  const verifyPaymentLinkById = async (linkId: string, tokenOverride?: string | null) => {
    const token = tokenOverride || portalToken;
    if (!token || !linkId) return;
    setVerifyingLinkId(linkId);
    setPaymentFeedback(null);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(`${apiBase}/api/v1/public/loans/payment-links/${encodeURIComponent(linkId)}/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const body = await res.json();
      setVerifyingLinkId(null);

      if (!res.ok || !body?.success || !body?.data) {
        setPaymentFeedback({
          type: "error",
          message: body?.error || "Unable to verify Cashfree payment status right now.",
        });
        return;
      }

      if (body.data.loan) {
        setVerifiedLoanData((prev) => {
          if (!prev) return prev;
          const updatedLoans = prev.loans.map((l) =>
            l.loanId === body.data.loan.loanId ? body.data.loan : l
          );
          const nextPayload = { ...prev, loans: updatedLoans };
          persistPortalSession(token, nextPayload, body.environment || activeEnvironment);
          return nextPayload;
        });
      }
      if (Array.isArray(body.data.schedule) && (!scheduleModalLoanId || scheduleModalLoanId === body.data.loanId)) {
        setScheduleRows(body.data.schedule);
      }

      if (body.data.paid) {
        setActiveGatewayLink(null);
        setPaymentFeedback({
          type: "success",
          message: body.data.discrepancyLogged
            ? "Payment confirmed on Cashfree and logged for reconciliation."
            : "Payment confirmed via Cashfree! That EMI is settled and its e-Mandate debit for the month has been automatically skipped.",
        });
      } else {
        setPaymentFeedback({
          type: "info",
          message: `Cashfree payment link status is currently ${body.data.linkStatus || "ACTIVE"}. Complete payment on the Cashfree page and click Verify again.`,
        });
      }
    } catch (err: any) {
      setVerifyingLinkId(null);
      setPaymentFeedback({
        type: "error",
        message: err?.message || "Network error while verifying payment status.",
      });
    }
  };

  // Restore verified session on Cashfree Payment Link return_url redirect (?verify_link_id=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(PORTAL_SESSION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      // 45-min JWT expiry match
      if (!parsed?.portalToken || !parsed?.verifiedLoanData || Date.now() - Number(parsed.savedAtMs || 0) > 44 * 60 * 1000) {
        window.sessionStorage.removeItem(PORTAL_SESSION_STORAGE_KEY);
        return;
      }
      setPortalToken(parsed.portalToken);
      setVerifiedLoanData(parsed.verifiedLoanData);
      if (parsed.activeEnvironment) setActiveEnvironment(parsed.activeEnvironment);

      const params = new URLSearchParams(window.location.search);
      const returnLinkId = params.get("verify_link_id") || params.get("order_id") || params.get("link_id");
      if (returnLinkId) {
        params.delete("verify_link_id");
        params.delete("order_id");
        const cleanQs = params.toString();
        const nextUrl = `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ""}`;
        window.history.replaceState({}, "", nextUrl);
        verifyPaymentLinkById(returnLinkId, parsed.portalToken);
      }
    } catch {
      // ignore invalid session payload
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

      const token = body.data.portalToken || null;
      const envName = body.environment || null;
      setPortalToken(token);
      setActiveEnvironment(envName);
      setVerifiedLoanData(body.data);
      persistPortalSession(token, body.data, envName);
      setOtpSuccessMsg("OTP verified successfully. Active loan details loaded.");
    } catch (err: any) {
      setVerifyingOtp(false);
      setOtpError(err?.message || "Unable to verify OTP. Please try again.");
    }
  };

  const buildPublicReturnUrl = () => {
    if (typeof window === "undefined") return undefined;
    return `${window.location.origin}/check-loan/`;
  };

  const handleOpenScheduleModal = async (loan: ActiveLoanSummary) => {
    if (!portalToken) return;
    setScheduleModalLoanId(loan.loanId);
    setScheduleError(null);
    setLoadingSchedule(true);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(`${apiBase}/api/v1/public/loans/${encodeURIComponent(loan.loanId)}/schedule`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${portalToken}`,
        },
      });
      const body = await res.json();
      setLoadingSchedule(false);
      if (!res.ok || !body?.success || !body?.data) {
        setScheduleError(body?.error || "Unable to load full repayment schedule.");
        return;
      }
      setScheduleRows(Array.isArray(body.data.schedule) ? body.data.schedule : []);
      if (body.data.loan) {
        setVerifiedLoanData((prev) => {
          if (!prev) return prev;
          const updatedLoans = prev.loans.map((l) =>
            l.loanId === body.data.loan.loanId ? body.data.loan : l
          );
          const nextPayload = { ...prev, loans: updatedLoans };
          persistPortalSession(portalToken, nextPayload, body.environment || activeEnvironment);
          return nextPayload;
        });
      }
    } catch (err: any) {
      setLoadingSchedule(false);
      setScheduleError(err?.message || "Network error while loading repayment schedule.");
    }
  };

  const launchPaymentGateway = async (
    loanId: string,
    label: string,
    link: PublicPaymentLinkInfo,
    openLinkInNewTab = true
  ) => {
    setActiveGatewayLink({ loanId, label, link });

    const isPgCheckout = link.channelProtocol === "PG_CHECKOUT" || Boolean(link.paymentSessionId);
    if (isPgCheckout && link.paymentSessionId) {
      const cf = getCashfreeSdkInstance(link.environment);
      if (!cf) {
        setPaymentFeedback({
          type: "error",
          message: "Cashfree Checkout SDK is still loading. Please wait a second and click Launch Cashfree Checkout.",
        });
        return;
      }

      setPaymentFeedback({
        type: "info",
        message: `Opening Cashfree Payment Gateway for ${label} (${formatInr(link.amount)})...`,
      });

      try {
        const result = await cf.checkout({
          paymentSessionId: link.paymentSessionId,
          redirectTarget: "_modal",
        });

        // Strict 3-state handling per Cashfree Web SDK v3 guidelines
        if (result?.error) {
          setPaymentFeedback({
            type: "info",
            message: "Payment checkout was closed or not completed. Click Launch Cashfree Checkout or Pay Now to try again.",
          });
          return;
        }
        if (result?.redirect) {
          return;
        }
        if (result?.paymentDetails) {
          await verifyPaymentLinkById(link.orderId || link.linkId);
        }
      } catch (err: any) {
        setPaymentFeedback({
          type: "error",
          message: err?.message || "Unable to open Cashfree Payment Gateway.",
        });
      }
      return;
    }

    if (link.shortUrl) {
      setPaymentFeedback({
        type: "info",
        message: `Cashfree Payment Gateway ready for ${label} (${formatInr(link.amount)}). Complete payment in Cashfree and click Verify Payment.`,
      });
      if (openLinkInNewTab && typeof window !== "undefined") {
        try {
          window.open(link.shortUrl, "_blank", "noopener,noreferrer");
        } catch {
          // Fallback button in activeGatewayLink banner remains clickable without popup blocking
        }
      }
    }
  };

  const handlePayEmiNow = async (
    loanId: string,
    repaymentId: string,
    emiNumber?: number | null,
    existingLink?: PublicPaymentLinkInfo | null
  ) => {
    if (!portalToken) return;
    const label = emiNumber ? `EMI #${emiNumber}` : "EMI Installment";

    // If an active order session or hosted link matching current balance exists, launch directly
    if (
      existingLink &&
      !existingLink.needsAmountRefresh &&
      (existingLink.paymentSessionId || existingLink.shortUrl)
    ) {
      await launchPaymentGateway(loanId, label, existingLink, true);
      return;
    }

    setBusyActionId(repaymentId);
    setPaymentFeedback(null);
    setScheduleError(null);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(
        `${apiBase}/api/v1/public/loans/${encodeURIComponent(loanId)}/emis/${encodeURIComponent(repaymentId)}/payment-link`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${portalToken}`,
          },
          body: JSON.stringify({ returnUrl: buildPublicReturnUrl() }),
        }
      );
      const body = await res.json();
      setBusyActionId(null);
      if (!res.ok || !body?.success || !body?.data) {
        const msg = body?.error || "Unable to initialize Cashfree payment order for this EMI.";
        setPaymentFeedback({ type: "error", message: msg });
        if (scheduleModalLoanId) setScheduleError(msg);
        return;
      }

      const createdLink: PublicPaymentLinkInfo = body.data;
      const targetLoan = verifiedLoanData?.loans.find((l) => l.loanId === loanId);
      if (targetLoan) {
        handleOpenScheduleModalIfOpen(loanId, createdLink, repaymentId);
      }
      await launchPaymentGateway(loanId, label, createdLink, true);
    } catch (err: any) {
      setBusyActionId(null);
      setPaymentFeedback({
        type: "error",
        message: err?.message || "Network error while initializing Cashfree payment order.",
      });
    }
  };

  const handleOpenScheduleModalIfOpen = (loanId: string, createdLink: PublicPaymentLinkInfo, repaymentId: string) => {
    setScheduleRows((prev) =>
      prev.map((row) => (row.repaymentId === repaymentId ? { ...row, activePaymentLink: createdLink } : row))
    );
    setVerifiedLoanData((prev) => {
      if (!prev) return prev;
      const updated = prev.loans.map((l) =>
        l.loanId === loanId && l.nextEmiRepaymentId === repaymentId
          ? { ...l, nextEmiPaymentLink: createdLink }
          : l
      );
      const nextPayload = { ...prev, loans: updated };
      persistPortalSession(portalToken, nextPayload, activeEnvironment);
      return nextPayload;
    });
  };

  const handlePayBounceNow = async (
    loanId: string,
    bounceId: string,
    label = "Bounce Charge",
    existingLink?: PublicPaymentLinkInfo | null
  ) => {
    if (!portalToken) return;
    if (existingLink && (existingLink.paymentSessionId || existingLink.shortUrl)) {
      await launchPaymentGateway(loanId, label, existingLink, true);
      return;
    }

    setBusyActionId(bounceId);
    setPaymentFeedback(null);
    setScheduleError(null);
    try {
      const apiBase = getClientBackendBaseUrl();
      const res = await fetch(
        `${apiBase}/api/v1/public/loans/${encodeURIComponent(loanId)}/bounces/${encodeURIComponent(bounceId)}/payment-link`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${portalToken}`,
          },
          body: JSON.stringify({ returnUrl: buildPublicReturnUrl() }),
        }
      );
      const body = await res.json();
      setBusyActionId(null);
      if (!res.ok || !body?.success || !body?.data) {
        const msg = body?.error || "Unable to create Cashfree payment order for bounce charge.";
        setPaymentFeedback({ type: "error", message: msg });
        return;
      }
      await launchPaymentGateway(loanId, label, body.data, true);
      if (scheduleModalLoanId === loanId) {
        const loanObj = verifiedLoanData?.loans.find((l) => l.loanId === loanId);
        if (loanObj) handleOpenScheduleModal(loanObj);
      }
    } catch (err: any) {
      setBusyActionId(null);
      setPaymentFeedback({
        type: "error",
        message: err?.message || "Network error while generating bounce charge payment order.",
      });
    }
  };

  const handleCopyLinkUrl = async (link: PublicPaymentLinkInfo) => {
    const val = link.shortUrl || link.orderId || link.linkId;
    if (!val) return;
    try {
      await navigator.clipboard?.writeText(val);
      setCopiedLinkId(link.linkId);
      setTimeout(() => setCopiedLinkId((prev) => (prev === link.linkId ? null : prev)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="min-h-screen bg-[#030508] text-slate-100 flex flex-col font-sans">
      <Script
        src="https://sdk.cashfree.com/js/v3/cashfree.js"
        strategy="afterInteractive"
        onLoad={() => setCashfreeSdkReady(true)}
      />
      <Navbar onOpenEnquiry={handleOpenEnquiry} />

      <main className="flex-1 pt-32 sm:pt-36 pb-20 relative overflow-hidden">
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

          {/* Direct Shared Payment Link Checkout (?pay_link=ORD_...) */}
          {directPayLinkId && (
            <div className="rounded-3xl bg-[#070C18]/95 backdrop-blur-xl border border-cyan-500/30 p-6 sm:p-8 shadow-2xl space-y-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-0.5 rounded-full mb-2">
                    <CreditCard className="w-3 h-3" />
                    <span>Cashfree Hosted Payment Link</span>
                    {directPayData?.environment && (
                      <span className="uppercase opacity-80">• {directPayData.environment}</span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight font-heading text-white">
                    {directPayData
                      ? `${directPayData.linkScope === "BOUNCE_ONLY" ? "Bounce Charge Payment" : `EMI #${directPayData.emiNumber || "-"} Payment`} - ${directPayData.loanId}`
                      : "Loading Payment Link..."}
                  </h2>
                  {directPayData && (
                    <p className="text-xs sm:text-sm text-slate-400 mt-1">
                      Borrower: <span className="text-slate-200 font-semibold">{directPayData.borrowerDisplay}</span>
                      {directPayData.planName ? ` • ${directPayData.planName}` : ""}
                      {directPayData.dueDate ? ` • Due ${directPayData.dueDate}` : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDirectPayLinkId(null);
                    setDirectPayData(null);
                    setDirectPayError(null);
                    setDirectPayFeedback(null);
                    if (typeof window !== "undefined") {
                      const u = new URL(window.location.href);
                      u.searchParams.delete("pay_link");
                      u.searchParams.delete("verify_link_id");
                      window.history.replaceState({}, "", `${u.pathname}${u.search}`);
                    }
                  }}
                  className="text-xs font-mono text-slate-400 hover:text-white inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Full Aadhaar Login</span>
                </button>
              </div>

              {directPayLoading && (
                <div className="flex items-center gap-2 text-xs text-cyan-300 font-mono py-4">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Fetching Cashfree checkout details for {directPayLinkId}...</span>
                </div>
              )}

              {directPayError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{directPayError}</span>
                </div>
              )}

              {directPayFeedback && (
                <div
                  className={`rounded-xl border p-3.5 text-xs flex items-center gap-2 ${
                    directPayFeedback.type === "success"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : directPayFeedback.type === "error"
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                        : "bg-cyan-500/10 border-cyan-500/30 text-cyan-200"
                  }`}
                >
                  {directPayFeedback.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : directPayFeedback.type === "error" ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 shrink-0" />
                  )}
                  <span>{directPayFeedback.message}</span>
                </div>
              )}

              {directPayData && !directPayLoading && (
                <div className="rounded-2xl bg-[#030508] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-slate-400">
                      Order ID: <span className="text-slate-200">{directPayData.orderId}</span>
                    </div>
                    <div className="text-lg sm:text-xl font-bold text-emerald-400 font-mono">
                      {formatInr(directPayData.amount)}
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          directPayData.linkStatus === "PAID"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : directPayData.linkStatus === "EXPIRED" || directPayData.linkStatus === "CANCELLED"
                              ? "bg-rose-500/15 text-rose-400"
                              : "bg-cyan-500/15 text-cyan-300"
                        }`}
                      >
                        {directPayData.linkStatus}
                      </span>
                      {directPayData.expiresAt && (
                        <span>Expires: {new Date(directPayData.expiresAt).toLocaleString("en-IN")}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      disabled={
                        directPayCheckoutBusy ||
                        !cashfreeSdkReady ||
                        directPayData.linkStatus !== "ACTIVE"
                      }
                      onClick={handleLaunchDirectPayCheckout}
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-xl font-mono font-bold text-xs bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      {directPayCheckoutBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CreditCard className="w-4 h-4" />
                      )}
                      <span>
                        {directPayData.linkStatus === "PAID"
                          ? "Already Paid"
                          : "Pay Now via Cashfree"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={directPayVerifying}
                      onClick={() => verifyDirectCheckoutLink(directPayData.orderId || directPayData.linkId)}
                      className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-mono font-bold border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${directPayVerifying ? "animate-spin" : ""}`} />
                      <span>Verify Status</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Primary Heading & Aadhaar Search Card */}
          <div className="rounded-3xl bg-[#070C18]/90 backdrop-blur-xl border border-white/10 p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="space-y-1.5 text-center sm:text-left">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight font-heading text-white">
                Check your loan
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Verify your identity with your 12-digit Aadhaar number and registered mobile OTP to access your active loan account.
              </p>
            </div>

            <form onSubmit={handleSearchAadhaar} className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-200 font-mono">
                  Enter your Aadhaar Number
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  First 8 digits masked • Last 4 digits visible
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {/* 3 Segregated 4-Digit Input Boxes (8 masked + 4 unmasked = 12 digits) */}
                <div className="flex-1 grid grid-cols-3 gap-2 sm:gap-2.5">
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
                        className="w-full h-10 px-3 rounded-xl bg-[#030508] border border-white/15 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 text-center font-mono text-sm font-semibold tracking-widest placeholder:tracking-normal text-white outline-none transition"
                      />
                    );
                  })}
                </div>

                {/* Press-and-Hold Unmask Eye Button + Search Button */}
                <div className="flex items-center gap-2 shrink-0">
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
                    className={`h-10 px-3.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 select-none transition cursor-pointer ${
                      isUnmaskedPressed
                        ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                        : "bg-white/5 border-white/15 text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                    title="Press and hold to temporarily unmask all 12 Aadhaar digits"
                    aria-label="Unmask Aadhaar number while pressed"
                  >
                    {isUnmaskedPressed ? (
                      <Eye className="w-3.5 h-3.5 text-cyan-300" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>Unmask</span>
                  </button>

                  <button
                    type="submit"
                    disabled={searching}
                    className="h-10 px-4 rounded-xl font-mono font-bold text-xs text-[#030508] bg-gradient-to-r from-emerald-400 via-cyan-400 to-emerald-300 hover:brightness-110 transition shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {searching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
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
                      <p className="text-xs sm:text-sm text-slate-200">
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
                      className="h-10 px-4 rounded-xl font-mono font-bold text-xs text-white bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 transition shadow-md shadow-cyan-500/20 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {sendingOtp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{sendingOtp ? "Sending OTP..." : "Send OTP"}</span>
                    </button>
                  )}
                </div>

                {/* Step 3: 6-Digit Numeric OTP Entry + 60s Countdown + Verify OTP */}
                {otpSent && (
                  <form
                    onSubmit={handleVerifyOtp}
                    className="p-4 sm:p-5 rounded-2xl bg-[#030508]/80 border border-cyan-400/25 space-y-3.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-cyan-300">
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Enter 6-Digit Verification OTP</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {resendCountdown > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-lg">
                            <Clock className="w-3 h-3" />
                            <span>Resend in {resendCountdown}s</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-mono text-emerald-400">
                            Ready to resend OTP
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={resendCountdown > 0 || sendingOtp}
                          className="h-8 px-3 rounded-lg text-xs font-mono font-semibold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <RefreshCw className={`w-3 h-3 ${sendingOtp ? "animate-spin" : ""}`} />
                          <span>Resend OTP</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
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
                        className="flex-1 h-10 px-3.5 rounded-xl bg-[#070C18] border border-white/15 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 font-mono text-sm font-semibold tracking-[0.2em] placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 text-center text-white outline-none transition"
                      />
                      <button
                        type="submit"
                        disabled={verifyingOtp || otpInput.length !== 6}
                        className="h-10 px-4 rounded-xl font-mono font-bold text-xs text-[#030508] bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 transition shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {verifyingOtp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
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
                            <span className="text-base font-bold font-mono text-cyan-300">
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
                          <span className="text-[11px] font-mono uppercase text-slate-400 block">
                            Monthly EMI
                          </span>
                          <span className="text-base sm:text-lg font-bold font-mono text-emerald-400">
                            {formatInr(loan.emiAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[11px] font-mono text-slate-400 block">
                            Sanctioned Amount
                          </span>
                          <span className="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 block">
                            {formatInr(loan.sanctionedAmount)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[11px] font-mono text-slate-400 block">
                            Tenure &amp; Rate
                          </span>
                          <span className="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 block">
                            {loan.tenureMonths}M • {loan.interestRate}% ({loan.interestRateType})
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[11px] font-mono text-slate-400 block">
                            Total Paid ({loan.paidEmisCount}/{loan.totalEmis || loan.tenureMonths})
                          </span>
                          <span className="text-xs sm:text-sm font-mono font-bold text-emerald-400 mt-0.5 block">
                            {formatInr(loan.totalPaidAmount)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-[#030508]/60 border border-white/5">
                          <span className="text-[11px] font-mono text-slate-400 block">
                            Outstanding Balance
                          </span>
                          <span className="text-xs sm:text-sm font-mono font-bold text-amber-300 mt-0.5 block">
                            {formatInr(loan.outstandingAmount)}
                          </span>
                        </div>
                      </div>

                      {paymentFeedback && (
                        <div
                          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                            paymentFeedback.type === "success"
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                              : paymentFeedback.type === "error"
                                ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                                : "bg-cyan-500/10 border-cyan-400/30 text-cyan-200"
                          }`}
                        >
                          {paymentFeedback.type === "success" ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : paymentFeedback.type === "error" ? (
                            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          ) : (
                            <CreditCard className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                          )}
                          <span>{paymentFeedback.message}</span>
                        </div>
                      )}

                      {activeGatewayLink && activeGatewayLink.loanId === loan.loanId && (
                        <div className="p-3.5 rounded-xl bg-gradient-to-r from-cyan-500/15 via-emerald-500/10 to-cyan-500/10 border border-cyan-400/35 space-y-2.5 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-mono font-bold text-cyan-200">
                              <CreditCard className="w-4 h-4 text-cyan-400 shrink-0" />
                              <span>
                                Cashfree Gateway Ready • {activeGatewayLink.label} •{" "}
                                <strong className="text-white">{formatInr(activeGatewayLink.link.amount)}</strong>
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              {activeGatewayLink.link.paymentSessionId ? (
                                <button
                                  type="button"
                                  disabled={!cashfreeSdkReady}
                                  onClick={() =>
                                    launchPaymentGateway(
                                      activeGatewayLink.loanId,
                                      activeGatewayLink.label,
                                      activeGatewayLink.link,
                                      true
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>Launch Cashfree Checkout</span>
                                </button>
                              ) : activeGatewayLink.link.shortUrl ? (
                                <a
                                  href={activeGatewayLink.link.shortUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Open Cashfree Checkout</span>
                                </a>
                              ) : null}
                              <button
                                type="button"
                                onClick={() =>
                                  verifyPaymentLinkById(activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                                }
                                disabled={
                                  verifyingLinkId === (activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                                }
                                className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-white/10 hover:bg-white/15 text-white border border-white/15 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    verifyingLinkId === (activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                                      ? "animate-spin"
                                      : ""
                                  }`}
                                />
                                <span>Verify Payment Status</span>
                              </button>
                            </div>
                          </div>
                          {activeGatewayLink.link.isCombined && (
                            <p className="text-[11px] font-mono text-amber-300">
                              Includes Principal EMI ({formatInr(activeGatewayLink.link.principalOutstanding)}) + Unpaid Bounce Charge ({formatInr(activeGatewayLink.link.bounceTotal)}).
                            </p>
                          )}
                        </div>
                      )}

                      {loan.nextEmiDueDate && (
                        <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-400/25 space-y-3 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-cyan-200 font-mono">
                              <Calendar className="w-4 h-4 text-cyan-400 shrink-0" />
                              <span>
                                Next EMI #{loan.nextEmiNumber} Due:{" "}
                                <strong className="text-white">{formatDmyDate(loan.nextEmiDueDate)}</strong>
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap font-mono font-bold text-white">
                              <span className="inline-flex items-center gap-1">
                                <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                                {formatInr(loan.nextEmiTotalPayable ?? loan.nextEmiAmount)}
                              </span>
                              {(loan.nextEmiBounceTotal || 0) > 0 && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                  Principal {formatInr(loan.nextEmiAmount)} + Bounce {formatInr(loan.nextEmiBounceTotal)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Active Payment Link for Next Upcoming EMI (or On-Demand Pay Now button) */}
                          {!loan.nextEmiAwaitingMandate && loan.nextEmiRepaymentId && (
                            <div className="pt-2.5 border-t border-cyan-400/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              {loan.nextEmiPaymentLink && !loan.nextEmiPaymentLink.needsAmountRefresh ? (
                                <>
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-300">
                                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {loan.nextEmiPaymentLink.isCombined
                                          ? "Active Combined Payment Session (EMI + Bounce Charge)"
                                          : loan.nextEmiPaymentLink.shortUrl
                                            ? "Active Payment Link Available"
                                            : "Active Cashfree Order Session Ready"}
                                      </span>
                                    </div>
                                    {loan.nextEmiPaymentLink.shortUrl ? (
                                      <a
                                        href={loan.nextEmiPaymentLink.shortUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() =>
                                          launchPaymentGateway(
                                            loan.loanId,
                                            `EMI #${loan.nextEmiNumber}`,
                                            loan.nextEmiPaymentLink!,
                                            false
                                          )
                                        }
                                        className="block truncate font-mono text-[11px] text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
                                      >
                                        {loan.nextEmiPaymentLink.shortUrl}
                                      </a>
                                    ) : (
                                      <span className="block truncate font-mono text-[11px] text-cyan-300">
                                        Order ID: {loan.nextEmiPaymentLink.orderId || loan.nextEmiPaymentLink.linkId}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => handleCopyLinkUrl(loan.nextEmiPaymentLink!)}
                                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 inline-flex items-center gap-1 cursor-pointer"
                                      title="Copy Payment Reference"
                                    >
                                      {copiedLinkId === loan.nextEmiPaymentLink.linkId ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      <span>{copiedLinkId === loan.nextEmiPaymentLink.linkId ? "Copied" : "Copy"}</span>
                                    </button>
                                    {loan.nextEmiPaymentLink.shortUrl ? (
                                      <a
                                        href={loan.nextEmiPaymentLink.shortUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() =>
                                          launchPaymentGateway(
                                            loan.loanId,
                                            `EMI #${loan.nextEmiNumber}`,
                                            loan.nextEmiPaymentLink!,
                                            false
                                          )
                                        }
                                        className="px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 shadow-sm shadow-cyan-500/20"
                                      >
                                        <CreditCard className="w-3.5 h-3.5" />
                                        <span>Pay via Cashfree</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handlePayEmiNow(
                                            loan.loanId,
                                            loan.nextEmiRepaymentId!,
                                            loan.nextEmiNumber,
                                            loan.nextEmiPaymentLink
                                          )
                                        }
                                        className="px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 shadow-sm shadow-cyan-500/20 cursor-pointer"
                                      >
                                        <CreditCard className="w-3.5 h-3.5" />
                                        <span>Pay via Cashfree</span>
                                      </button>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <span className="text-[11px] font-mono text-slate-300">
                                    {loan.nextEmiPaymentLink?.needsAmountRefresh
                                      ? "Bounce charge added - refresh & pay combined EMI + Bounce link via Cashfree."
                                      : "Pay this upcoming EMI in advance via Cashfree (UPI, Card, Netbanking)."}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePayEmiNow(loan.loanId, loan.nextEmiRepaymentId!, loan.nextEmiNumber)
                                    }
                                    disabled={busyActionId === loan.nextEmiRepaymentId}
                                    className="px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                                  >
                                    {busyActionId === loan.nextEmiRepaymentId ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <CreditCard className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {busyActionId === loan.nextEmiRepaymentId ? "Preparing Gateway..." : "Pay Now"}
                                    </span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Standalone Unpaid Bounce Charges on Paid Past EMIs */}
                      {Array.isArray(loan.pendingBounceCharges) &&
                        loan.pendingBounceCharges.filter((b) => b.parentEmiPaid).length > 0 && (
                          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono font-bold text-rose-300 uppercase tracking-wider">
                                Pending Bounce Charges
                              </span>
                              <span className="text-[11px] font-mono text-rose-200">
                                Separate Bounce Links Available
                              </span>
                            </div>
                            <div className="space-y-2">
                              {loan.pendingBounceCharges
                                .filter((b) => b.parentEmiPaid)
                                .map((b) => (
                                  <div
                                    key={b.bounceId}
                                    className="p-2.5 rounded-lg bg-[#030508]/60 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                  >
                                    <div className="space-y-0.5">
                                      <div className="font-mono font-bold text-white">
                                        Bounce Fee {b.emiNumber ? `(EMI #${b.emiNumber})` : ""} •{" "}
                                        <span className="text-rose-300">{formatInr(b.outstandingAmount)}</span>
                                      </div>
                                      {b.activePaymentLink?.shortUrl && (
                                        <a
                                          href={b.activePaymentLink.shortUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="block truncate font-mono text-[11px] text-cyan-300 underline"
                                        >
                                          {b.activePaymentLink.shortUrl}
                                        </a>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePayBounceNow(
                                          loan.loanId,
                                          b.bounceId,
                                          `Bounce Fee (EMI #${b.emiNumber || ""})`,
                                          b.activePaymentLink
                                        )
                                      }
                                      disabled={busyActionId === b.bounceId}
                                      className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-rose-500 hover:bg-rose-400 text-white transition inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                                    >
                                      {busyActionId === b.bounceId ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <CreditCard className="w-3.5 h-3.5" />
                                      )}
                                      <span>
                                        {b.activePaymentLink?.shortUrl ? "Pay Bounce via Cashfree" : "Pay Bounce Charge"}
                                      </span>
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                      {/* Action Footer: See entire repayment schedule (Modal trigger, hidden by default) */}
                      <div className="pt-1 flex items-center justify-between gap-3 flex-wrap">
                        <span className="text-[11px] font-mono text-slate-400">
                          Remaining installments: <strong className="text-slate-200">{loan.remainingEmisCount}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenScheduleModal(loan)}
                          className="px-4 py-2 rounded-xl text-xs font-mono font-bold bg-white/5 hover:bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 hover:border-cyan-400/60 transition inline-flex items-center gap-2 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>See entire repayment schedule</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Full Repayment Schedule Modal (Hidden by Default) */}
      {scheduleModalLoanId && verifiedLoanData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="entire-repayment-schedule-title"
          onClick={() => setScheduleModalLoanId(null)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-[#070C18] border border-white/15 text-slate-100 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const modalLoan = verifiedLoanData.loans.find((l) => l.loanId === scheduleModalLoanId) || null;
              return (
                <>
                  {/* Modal Header */}
                  <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#050912]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2
                          id="entire-repayment-schedule-title"
                          className="text-base sm:text-lg font-bold font-heading text-white"
                        >
                          Repayment Schedule - {scheduleModalLoanId}
                        </h2>
                        {activeEnvironment && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-indigo-500/15 text-indigo-300 border border-indigo-400/30">
                            {activeEnvironment}
                          </span>
                        )}
                      </div>
                      {modalLoan && (
                        <p className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                          {modalLoan.planName} • {modalLoan.tenureMonths}M Tenure • Paid {modalLoan.paidEmisCount}/{modalLoan.totalEmis} • Outstanding{" "}
                          <span className="text-amber-300 font-bold">{formatInr(modalLoan.outstandingAmount)}</span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {modalLoan && (
                        <button
                          type="button"
                          onClick={() => handleOpenScheduleModal(modalLoan)}
                          disabled={loadingSchedule}
                          className="px-3 py-1.5 rounded-xl text-xs font-mono bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${loadingSchedule ? "animate-spin" : ""}`} />
                          <span className="hidden sm:inline">Refresh</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setScheduleModalLoanId(null)}
                        aria-label="Close repayment schedule modal"
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Modal Body */}
                  <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
                    {paymentFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                          paymentFeedback.type === "success"
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                            : paymentFeedback.type === "error"
                              ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                              : "bg-cyan-500/10 border-cyan-400/30 text-cyan-200"
                        }`}
                      >
                        {paymentFeedback.type === "success" ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : paymentFeedback.type === "error" ? (
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        ) : (
                          <CreditCard className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                        )}
                        <span>{paymentFeedback.message}</span>
                      </div>
                    )}

                    {activeGatewayLink && activeGatewayLink.loanId === scheduleModalLoanId && (
                      <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-500/15 via-emerald-500/10 to-cyan-500/10 border border-cyan-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="space-y-1 min-w-0">
                          <div className="font-mono font-bold text-cyan-200">
                            Cashfree Checkout Ready • {activeGatewayLink.label} •{" "}
                            <span className="text-white">{formatInr(activeGatewayLink.link.amount)}</span>
                          </div>
                          {activeGatewayLink.link.shortUrl ? (
                            <a
                              href={activeGatewayLink.link.shortUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block truncate font-mono text-[11px] text-cyan-300 underline"
                            >
                              {activeGatewayLink.link.shortUrl}
                            </a>
                          ) : (
                            <div className="font-mono text-[11px] text-cyan-300 truncate">
                              Order ID: {activeGatewayLink.link.orderId || activeGatewayLink.link.linkId}
                            </div>
                          )}
                          {activeGatewayLink.link.isCombined && (
                            <p className="text-[11px] font-mono text-amber-300">
                              Combined Payment: Principal {formatInr(activeGatewayLink.link.principalOutstanding)} + Bounce Fee {formatInr(activeGatewayLink.link.bounceTotal)}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCopyLinkUrl(activeGatewayLink.link)}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-mono bg-white/10 hover:bg-white/15 text-white border border-white/15 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {copiedLinkId === activeGatewayLink.link.linkId ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedLinkId === activeGatewayLink.link.linkId ? "Copied" : "Copy"}</span>
                          </button>
                          {activeGatewayLink.link.paymentSessionId ? (
                            <button
                              type="button"
                              disabled={!cashfreeSdkReady}
                              onClick={() =>
                                launchPaymentGateway(
                                  activeGatewayLink.loanId,
                                  activeGatewayLink.label,
                                  activeGatewayLink.link,
                                  true
                                )
                              }
                              className="px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Launch Cashfree</span>
                            </button>
                          ) : activeGatewayLink.link.shortUrl ? (
                            <a
                              href={activeGatewayLink.link.shortUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Proceed to Cashfree</span>
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              verifyPaymentLinkById(activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                            }
                            disabled={
                              verifyingLinkId === (activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                            }
                            className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/35 transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                verifyingLinkId === (activeGatewayLink.link.orderId || activeGatewayLink.link.linkId)
                                  ? "animate-spin"
                                  : ""
                              }`}
                            />
                            <span>Verify Status</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {scheduleError && (
                      <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{scheduleError}</span>
                      </div>
                    )}

                    {loadingSchedule ? (
                      <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs font-mono">
                        <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
                        <span>Loading full tenure repayment schedule...</span>
                      </div>
                    ) : scheduleRows.length === 0 ? (
                      <div className="py-12 text-center text-slate-400 text-xs font-mono">
                        No repayment schedule rows found for this loan yet.
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 overflow-hidden bg-[#030508]/60">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] font-mono uppercase tracking-wider text-slate-400">
                                <th className="py-3 px-3.5">EMI #</th>
                                <th className="py-3 px-3.5">Due Date</th>
                                <th className="py-3 px-3.5">EMI Amount</th>
                                <th className="py-3 px-3.5">Bounce Fee</th>
                                <th className="py-3 px-3.5">Paid</th>
                                <th className="py-3 px-3.5">Status</th>
                                <th className="py-3 px-3.5">Payment Link / Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {(() => {
                                const firstUnpaidPayableRow =
                                  scheduleRows.find(
                                    (r) =>
                                      !r.isPaid &&
                                      !r.isDeferredSkipped &&
                                      !r.awaitingMandate &&
                                      r.outstandingAmount > 0
                                  ) || null;

                                return scheduleRows.map((row) => {
                                  const isUnlockedSequentialEmi =
                                    !row.isPaid &&
                                    !row.isDeferredSkipped &&
                                    !row.awaitingMandate &&
                                    row.outstandingAmount > 0 &&
                                    firstUnpaidPayableRow?.repaymentId === row.repaymentId &&
                                    row.canPayNow;
                                  const isLockedSequentialEmi =
                                    !row.isPaid &&
                                    !row.isDeferredSkipped &&
                                    !row.awaitingMandate &&
                                    row.outstandingAmount > 0 &&
                                    !isUnlockedSequentialEmi;

                                  const badgeClass = row.isPaid
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : row.isDeferredSkipped
                                      ? "bg-slate-500/15 text-slate-300 border-slate-500/30"
                                      : row.emiStatus === "overdue" || row.unpaidBounceTotal > 0
                                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                        : row.emiStatus === "due"
                                          ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                          : "bg-cyan-500/15 text-cyan-300 border-cyan-400/30";

                                  const statusText = row.isAdvancePaidMandateSkipped
                                    ? "Paid (Advance • Skipped)"
                                    : row.isPaid
                                      ? "Paid"
                                      : row.isDeferredSkipped
                                        ? "Skipped / Deferred"
                                        : row.emiStatus === "overdue"
                                          ? "Overdue"
                                          : row.emiStatus === "due"
                                            ? "Due"
                                            : row.emiStatus === "partially_paid"
                                              ? "Part Paid"
                                              : "Upcoming";

                                  return (
                                    <tr key={row.repaymentId} className="hover:bg-white/[0.025] transition">
                                      <td className="py-3 px-3.5 font-mono font-bold text-white whitespace-nowrap">
                                        #{row.emiNumber}
                                      </td>
                                      <td className="py-3 px-3.5 font-mono text-slate-300 whitespace-nowrap">
                                        {formatDmyDate(row.scheduledDate)}
                                      </td>
                                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                                        <div className="font-bold text-white">{formatInr(row.scheduledAmount)}</div>
                                        {!row.isPaid && row.outstandingAmount !== row.scheduledAmount && (
                                          <div className="text-[10px] text-amber-300">
                                            Bal: {formatInr(row.outstandingAmount)}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                                        {row.unpaidBounceTotal > 0 ? (
                                          <span className="text-rose-300 font-bold">
                                            {formatInr(row.unpaidBounceTotal)}
                                          </span>
                                        ) : (
                                          <span className="text-slate-500">-</span>
                                        )}
                                      </td>
                                      <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                                        <div className={row.amountPaid > 0 ? "text-emerald-300 font-bold" : "text-slate-500"}>
                                          {formatInr(row.amountPaid)}
                                        </div>
                                        {row.paidOn && (
                                          <div className="text-[10px] text-slate-400">{formatDmyDate(row.paidOn)}</div>
                                        )}
                                      </td>
                                      <td className="py-3 px-3.5 whitespace-nowrap">
                                        <span
                                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${badgeClass}`}
                                        >
                                          {statusText}
                                        </span>
                                      </td>
                                      <td className="py-3 px-3.5">
                                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                          {isUnlockedSequentialEmi &&
                                            row.activePaymentLink &&
                                            !row.activePaymentLink.needsAmountRefresh &&
                                            row.activePaymentLink.shortUrl && (
                                              <a
                                                href={row.activePaymentLink.shortUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={() =>
                                                  launchPaymentGateway(
                                                    row.loanId,
                                                    `EMI #${row.emiNumber}`,
                                                    row.activePaymentLink!,
                                                    false
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:text-cyan-200 underline whitespace-nowrap"
                                                title={row.activePaymentLink.shortUrl}
                                              >
                                                <Link2 className="w-3 h-3 shrink-0" />
                                                <span>
                                                  {row.activePaymentLink.isCombined ? "Combined Link" : "Active Link"}
                                                </span>
                                              </a>
                                            )}

                                          {isUnlockedSequentialEmi && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handlePayEmiNow(
                                                  row.loanId,
                                                  row.repaymentId,
                                                  row.emiNumber,
                                                  row.activePaymentLink
                                                )
                                              }
                                              disabled={busyActionId === row.repaymentId}
                                              className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-gradient-to-r from-emerald-400 to-cyan-400 text-[#030508] hover:brightness-110 transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                                            >
                                              {busyActionId === row.repaymentId ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <CreditCard className="w-3.5 h-3.5" />
                                              )}
                                              <span>
                                                {busyActionId === row.repaymentId
                                                  ? "Creating..."
                                                  : `Pay Now (${formatInr(row.totalPayableNow)})`}
                                              </span>
                                            </button>
                                          )}

                                          {isLockedSequentialEmi && (
                                            <button
                                              type="button"
                                              disabled
                                              title={`Pay EMI #${firstUnpaidPayableRow?.emiNumber || ""} first to unlock this installment`}
                                              className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-white/5 text-slate-500 border border-white/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-not-allowed opacity-55"
                                            >
                                              <Lock className="w-3 h-3 shrink-0" />
                                              <span>Pay Now ({formatInr(row.totalPayableNow)})</span>
                                            </button>
                                          )}

                                          {row.canPayBounceNow && row.unpaidBounces[0] && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handlePayBounceNow(
                                                  row.loanId,
                                                  row.unpaidBounces[0].bounceId,
                                                  `Bounce Charge (EMI #${row.emiNumber})`,
                                                  row.activeBounceLink || row.unpaidBounces[0].activePaymentLink
                                                )
                                              }
                                              disabled={busyActionId === row.unpaidBounces[0].bounceId}
                                              className="px-3 py-1.5 rounded-lg font-mono font-bold text-[11px] bg-rose-500 hover:bg-rose-400 text-white transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                                            >
                                              {busyActionId === row.unpaidBounces[0].bounceId ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <CreditCard className="w-3.5 h-3.5" />
                                              )}
                                              <span>Pay Bounce ({formatInr(row.unpaidBounceTotal)})</span>
                                            </button>
                                          )}

                                          {row.isPaid && !row.canPayBounceNow && (
                                            <span className="text-[11px] font-mono text-emerald-400">
                                              {row.isAdvancePaidMandateSkipped ? "Paid • Mandate Skipped" : "Settled"}
                                            </span>
                                          )}

                                          {row.awaitingMandate && !row.isPaid && !row.isDeferredSkipped && (
                                            <span className="text-[11px] font-mono text-amber-300">
                                              Awaiting e-Mandate
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                });
                              })()}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <Footer />
      <EnquiryModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultInterest={inquiryTopic}
      />
    </div>
  );
}
