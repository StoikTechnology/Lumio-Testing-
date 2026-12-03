import { C } from "@/shared/constants/theme";
import { Row } from "@/shared/ui/Row";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { useViewport } from "@/shared/hooks/useViewport";
import { calcPMT } from "@/shared/lib/finance";
import { createPortal } from "react-dom";
import { fmt } from "@/shared/lib/format";
import { Met } from "@/shared/ui/Met";
import { Card } from "@/shared/ui/Card";
import { SL } from "@/shared/ui/SL";
import { Opportunity } from "@/shared/modals/types";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassCard } from "@/shared/ui/glass/GlassCard";
import { AlertBox } from "@/shared/ui/AlertBox";

interface ComparisonModalProps {
  opp: Opportunity;
  onClose: () => void;
}

export default function ComparisonModal({
  opp,
  onClose,
}: ComparisonModalProps) {
  if (!opp) return null;

  const { isMobile } = useViewport();

  const currentBal = 47200;
  const newRate = parseFloat(opp.newRate) || 5.99;
  const term = 48;
  const newPMT = calcPMT(currentBal, newRate, term);
  const oldPMT = parseInt(opp.oldRepay.replace(/[^0-9]/g, ""));
  const monthSave = oldPMT - newPMT;

  return createPortal(
    <ModalShell
      onClose={onClose}
      zIndex={300}
      style={{
        maxWidth: isMobile ? 390 : 560,
        width: "100%",
        padding: isMobile ? "18px 14px" : 24,
        maxHeight: isMobile ? "calc(100dvh - 20px)" : "90vh",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 9,
              fontWeight: 800,
              letterSpacing: ".06em",
              color: C.rp,
              marginBottom: 4,
            }}
          >
            ANIKA AI COMPARISON
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: isMobile ? 15 : 16,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
              lineHeight: 1.25,
            }}
          >
            {opp.type}
          </div>
        </div>

        <button
          onClick={onClose}
          style={{
            width: 30,
            height: 30,
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,.34)",
            background: "rgba(255,255,255,.18)",
            cursor: "pointer",
            color: "rgba(62,45,105,.72)",
            fontSize: 20,
            lineHeight: 1,
            flexShrink: 0,
          }}
        >
          ×
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <GlassCard
          variant="tile"
          style={{
            borderRadius: 12,
            padding: "12px 14px",
            border: "1px solid rgba(248,113,113,.24)",
            background:
              "linear-gradient(180deg, rgba(255,245,245,.20), rgba(255,255,255,.08))",
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: C.dan,
              marginBottom: 8,
              textTransform: "uppercase",
              letterSpacing: ".05em",
            }}
          >
            Current loan
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 22,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
              marginBottom: 2,
            }}
          >
            {opp.oldRepay}
          </div>

          <div style={{ fontSize: 10, color: C.t3, marginBottom: 10 }}>
            Monthly repayment
          </div>

          <Row label="Lender" value={opp.subtitle.split("·")[0].trim()} />
          <Row
            label="Rate"
            value={`${parseFloat(opp.subtitle) || 7.49}% p.a.`}
          />
          <Row label="Term" value={`${term} months`} />
          <Row
            label="Remaining interest"
            value={fmt(oldPMT * term - currentBal)}
          />
        </GlassCard>

        <GlassCard
          variant="tile"
          style={{
            borderRadius: 12,
            padding: "12px 14px",
            border: "1px solid rgba(34,197,94,.24)",
            background:
              "linear-gradient(180deg, rgba(240,253,244,.22), rgba(255,255,255,.08))",
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              color: C.suc,
              marginBottom: 8,
              textTransform: "uppercase",
              letterSpacing: ".05em",
            }}
          >
            Potential new loan option
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 22,
              fontWeight: 800,
              color: C.suc,
              marginBottom: 2,
            }}
          >
            {opp.newRepay}
          </div>

          <div style={{ fontSize: 10, color: C.t3, marginBottom: 10 }}>
            Monthly repayment
          </div>

          <Row label="Lender" value={opp.lender} />
          <Row label="Rate" value={`${opp.newRate} p.a.`} />
          <Row label="Term" value={`${term} months`} />
          <Row
            label="Remaining interest"
            value={fmt(newPMT * term - currentBal)}
            vc={C.suc}
          />
        </GlassCard>
      </div>

      <Card gradient style={{ marginBottom: 14 }}>
        <SL>Savings breakdown</SL>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <Met
            label="Monthly saving"
            value={opp.saving}
            sub="Per month"
            v="g"
          />
          <Met
            label="Annual saving"
            value={opp.annualSaving}
            sub="Per year"
            v="g"
          />
          <Met
            label="Total saving"
            value={fmt(monthSave * term)}
            sub={`Over ${term} months`}
            v="g"
          />
        </div>

        <AlertBox
          v="suc"
          icon="ti-trending-up"
          title={`Approval probability: ${opp.prob}%`}
        >
          Based on Equifax 785, Illion 742, income $173,800 gross p.a. and
          current liabilities.
        </AlertBox>
      </Card>

      <Card style={{ marginBottom: 14 }}>
        <SL>Compare rates and repayments</SL>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              minWidth: isMobile ? 420 : "auto",
              borderCollapse: "collapse",
              fontSize: 11,
            }}
          >
            <thead>
              <tr style={{ background: "rgba(255,255,255,.18)" }}>
                {["", "Current", "New", "Saving"].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "7px 10px",
                      textAlign: "left",
                      fontSize: 9,
                      fontWeight: 800,
                      color: C.t4,
                      textTransform: "uppercase",
                      letterSpacing: ".05em",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {[
                ["Monthly repayment", opp.oldRepay, opp.newRepay, opp.saving],
                [
                  "Annual cost",
                  fmt(oldPMT * 12),
                  fmt(newPMT * 12),
                  fmt((oldPMT - newPMT) * 12),
                ],
                [
                  "Interest rate",
                  `${parseFloat(opp.subtitle) || 7.49}%`,
                  opp.newRate,
                  `-${(7.49 - newRate).toFixed(2)}%`,
                ],
                [
                  "Total interest",
                  fmt(oldPMT * term - currentBal),
                  fmt(newPMT * term - currentBal),
                  fmt(monthSave * term),
                ],
              ].map(([l, a, b, s], i) => (
                <tr
                  key={i}
                  style={{
                    borderBottom: "1px solid rgba(255,255,255,.20)",
                  }}
                >
                  <td style={{ padding: "7px 10px", color: C.t3 }}>{l}</td>
                  <td
                    style={{
                      padding: "7px 10px",
                      color: C.dan,
                      fontWeight: 700,
                    }}
                  >
                    {a}
                  </td>
                  <td
                    style={{
                      padding: "7px 10px",
                      color: C.suc,
                      fontWeight: 700,
                    }}
                  >
                    {b}
                  </td>
                  <td
                    style={{
                      padding: "7px 10px",
                      color: C.suc,
                      fontWeight: 800,
                    }}
                  >
                    {s}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {opp.warning && (
        <AlertBox v="warn" icon="ti-alert-triangle">
          {opp.warning}
        </AlertBox>
      )}

      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          gap: 8,
        }}
      >
        <OutlineButton
          onClick={onClose}
          style={{
            justifyContent: "center",
            width: isMobile ? "100%" : undefined,
            flex: isMobile ? undefined : 1,
          }}
        >
          Close
        </OutlineButton>

        <PrimaryButton
          style={{
            justifyContent: "center",
            fontSize: 12,
            padding: "9px 13px",
            width: isMobile ? "100%" : undefined,
            flex: isMobile ? undefined : 2,
          }}
        >
          <i className="ti ti-send" style={{ fontSize: 13 }} />
          Ask Lumio to review this option
        </PrimaryButton>
      </div>
    </ModalShell>,
    document.body,
  );
}
