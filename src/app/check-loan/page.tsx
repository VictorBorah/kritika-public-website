import type { Metadata } from "next";
import CheckLoanClient from "@/components/check-loan/CheckLoanClient";

export const metadata: Metadata = {
  title: "Check Loan | Kritika Micro Foundation",
  description:
    "Verify with your 12-digit Aadhaar number and registered mobile OTP to check your active Kritika Micro Foundation loan status and EMI details.",
};

export default function CheckLoanPage() {
  return <CheckLoanClient />;
}
