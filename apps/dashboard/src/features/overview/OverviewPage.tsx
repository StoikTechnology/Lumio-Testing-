import { ActiveApplication } from "@/features/overview/components/ActiveApplication";
import { CreditProfileCharts } from "@/features/overview/components/CreditProfileCharts";
import { ApplicationJourney } from "@/features/overview/components/ApplicationJourney";
import { AnikaMetricCards } from "@/features/overview/components/AnikaMetricCards";
import type { LoginMethod } from "@/auth/types";
import { useState } from "react";
import { useMember } from "@/shared/member/MemberContext";

export default function Overview({
  loginMethod,
  sessionTime,
}: {
  loginMethod: LoginMethod;
  sessionTime: string;
}) {
  const { member, justImported } = useMember();
  const [showImported, setShowImported] = useState(justImported);
  return (
    <div>
      {member && showImported && (
        <div role="status" className="member-example-notice" style={{ justifyContent: "space-between" }}>
          <span style={{ display: "flex", gap: 8 }}>
            <i className="ti ti-file-check" aria-hidden="true" />
            <span>
              {member.application
                ? `We've added your ${member.application.productLabel.toLowerCase()} application and everything you told us to your dashboard: My Loans, My Profile, Financial Position and My Documents.`
                : "We've added the details you gave us to My Profile and Financial Position."}
            </span>
          </span>
          <button type="button" onClick={() => setShowImported(false)} aria-label="Dismiss" style={{ border: 0, background: "transparent", color: "#4C1D95", cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</button>
        </div>
      )}
      <CreditProfileCharts />
      {/* ── Active loan + session ───────────────────────────────────── */}
      <ActiveApplication loginMethod={loginMethod} sessionTime={sessionTime} />
      {/* Application journey card */}
      <ApplicationJourney />
      {/* ── Anika + metrics ────────────────────────────────────────── */}
      <AnikaMetricCards />
    </div>
  );
}
