import { useMemo, useState } from "react";
import { C } from "@/shared/constants/theme";
import { calcPMT } from "@/shared/lib/finance";
import { fmt } from "@/shared/lib/format";
import type { Vehicle } from "@/features/marketplace/types";
import { CUSTOMER } from "@/features/marketplace/constants";
import { fmtW, toWeekly } from "@/features/marketplace/utils";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassBadge, GlassButton, GlassCard } from "@/shared/ui/glass";

interface FinanceModalProps {
  vehicle: Vehicle;
  onClose: () => void;
  onApply: (vehicle: Vehicle) => void;
}

export default function FinanceModal({
  vehicle,
  onClose,
  onApply,
}: FinanceModalProps) {
  const [deposit, setDeposit] = useState(10000);
  const [term, setTerm] = useState(60);
  const [balloon, setBalloon] = useState(vehicle.finance.balloon);

  const rate = vehicle.finance.rate;
  const loanAmt = vehicle.price - deposit;
  const balloonAmt = Math.round((loanAmt * balloon) / 100);

  const pmt = useMemo(() => {
    if (loanAmt <= 0) return 0;
    const pv = loanAmt - balloonAmt / Math.pow(1 + rate / 100 / 12, term);
    return calcPMT(pv, rate, term);
  }, [deposit, term, balloon, vehicle.price, loanAmt, balloonAmt, rate]);

  const weekly = toWeekly(pmt);
  const over = weekly > CUSTOMER.weeklyBudget;
  const totalCost = pmt * term + balloonAmt + deposit;

  return (
    <ModalShell
      onClose={onClose}
      zIndex={300}
      style={{
        maxWidth: 500,
        width: "100%",
        padding: 22,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 16,
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 9,
              fontWeight: 800,
              color: C.rp,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              marginBottom: 3,
            }}
          >
            Finance Calculator
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 15,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
              lineHeight: 1.3,
            }}
          >
            {vehicle.year} {vehicle.make} {vehicle.model}
          </div>
        </div>
      </div>

      <GlassCard
        variant="panel"
        style={{
          borderRadius: 14,
          padding: "16px 18px",
          marginBottom: 16,
          textAlign: "center",
          border: over
            ? "1px solid rgba(248,113,113,.30)"
            : "1px solid rgba(139,92,246,.24)",
          background: over
            ? "linear-gradient(180deg, rgba(255,245,245,.22), rgba(255,255,255,.08))"
            : "linear-gradient(180deg, rgba(255,255,255,.26), rgba(255,255,255,.10))",
        }}
      >
        <div
          style={{
            fontSize: 10,
            color: over ? C.dan : C.rp,
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: ".08em",
            marginBottom: 4,
          }}
        >
          Weekly repayment
        </div>

        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 40,
            fontWeight: 800,
            color: over ? C.dan : C.rp,
            letterSpacing: "-1.5px",
            lineHeight: 1,
          }}
        >
          {fmtW(weekly)}
        </div>

        <div style={{ fontSize: 11, color: C.t3, marginTop: 4 }}>
          {fmt(pmt)}/month · {rate}% p.a. · {term} months
        </div>

        <div style={{ marginTop: 8 }}>
          <GlassBadge
            tone={over ? "danger" : "neutral"}
            style={{
              padding: "3px 10px",
              fontSize: 9,
              fontWeight: 800,
              color: over ? C.dan : C.suc,
              border: over
                ? "1px solid rgba(248,113,113,.30)"
                : "1px solid rgba(34,197,94,.26)",
            }}
          >
            <i
              className={`ti ${over ? "ti-alert-triangle" : "ti-circle-check"}`}
              style={{ fontSize: 10 }}
            />
            {over
              ? `$${weekly - CUSTOMER.weeklyBudget}/wk over budget`
              : `$${CUSTOMER.weeklyBudget - weekly}/wk under budget`}
          </GlassBadge>
        </div>
      </GlassCard>

      <GlassCard
        variant="tile"
        style={{
          borderRadius: 14,
          padding: "13px 14px",
          marginBottom: 14,
        }}
      >
        {[
          {
            label: "Deposit",
            val: deposit,
            min: 0,
            max: Math.round(vehicle.price * 0.4),
            step: 500,
            disp: (v: number) => fmt(v),
            set: setDeposit,
          },
          {
            label: "Loan term",
            val: term,
            min: 12,
            max: 84,
            step: 12,
            disp: (v: number) => `${v} months`,
            set: setTerm,
          },
          {
            label: "Balloon payment",
            val: balloon,
            min: 0,
            max: 40,
            step: 5,
            disp: (v: number) => `${v}%`,
            set: setBalloon,
          },
        ].map((s, i, arr) => (
          <div
            key={s.label}
            style={{
              marginBottom: i === arr.length - 1 ? 0 : 14,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginBottom: 5,
              }}
            >
              <span style={{ fontSize: 11, color: C.t3, fontWeight: 600 }}>
                {s.label}
              </span>

              <span style={{ fontSize: 11, fontWeight: 800, color: C.t1 }}>
                {s.disp(s.val)}
              </span>
            </div>

            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={s.val}
              onChange={(e) => s.set(Number(e.target.value))}
              style={{
                width: "100%",
                accentColor: C.rp,
                cursor: "pointer",
              }}
            />
          </div>
        ))}
      </GlassCard>

      <GlassCard
        variant="tile"
        style={{
          padding: "8px 12px",
          borderRadius: 12,
          marginBottom: 14,
        }}
      >
        {[
          ["Loan amount", fmt(loanAmt)],
          [`Balloon (${balloon}%)`, fmt(balloonAmt)],
          ["Total repayments", fmt(pmt * term)],
          ["Total payable", fmt(totalCost), "rp"],
        ].map(([l, v, col], i, arr) => (
          <div
            key={l}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "7px 0",
              borderBottom:
                i === arr.length - 1
                  ? "none"
                  : "1px solid rgba(255,255,255,.18)",
            }}
          >
            <span style={{ fontSize: 11, color: C.t3 }}>{l}</span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: col === "rp" ? C.rp : C.t1,
              }}
            >
              {v}
            </span>
          </div>
        ))}
      </GlassCard>

      <GlassCard
        variant="tile"
        style={{
          borderRadius: 10,
          padding: "8px 10px",
          marginBottom: 14,
        }}
      >
        <div
          style={{
            fontSize: 9,
            color: C.t4,
            lineHeight: 1.5,
          }}
        >
          Estimates only. Subject to credit assessment. Lumio ACL 123456.
        </div>
      </GlassCard>

      <div style={{ display: "flex", gap: 8 }}>
        <GlassButton
          variant="secondary"
          onClick={onClose}
          style={{
            flex: 1,
            padding: 9,
            borderRadius: 9,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          Back
        </GlassButton>

        <GlassButton
          variant="primary"
          onClick={() => onApply(vehicle)}
          style={{
            flex: 2,
            padding: 9,
            borderRadius: 9,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          <i className="ti ti-send" style={{ fontSize: 13 }} />
          Start a new application
        </GlassButton>
      </div>
    </ModalShell>
  );
}
