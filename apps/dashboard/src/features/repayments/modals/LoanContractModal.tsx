import { C } from "@/shared/constants/theme";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassBadge, GlassButton, GlassCard, GlassIcon } from "@/shared/ui/glass";
import { Loan } from "@/features/loans/types";

interface LoanContractModalProps {
  onClose: () => void;
  loan?: Loan;
}

export default function LoanContractModal({ onClose, loan }: LoanContractModalProps) {
  const lender = loan?.lender ?? "Pepper Money";
  const loanId = loan?.id ?? "APP-2024-0847";
  const loanAmount = loan?.amount ?? 52000;
  const loanRate = loan?.rate ?? 7.49;
  const loanTerm = loan?.term ?? 60;
  const executedDate = loan?.settlementDate ?? "18 March 2024";
  const pages = [
    {
      title: "Loan Agreement",
      desc: `Signed loan agreement with ${lender}. Loan amount $${loanAmount.toLocaleString("en-AU")} at ${loanRate}% p.a. over ${loanTerm} months.`,
    },
    {
      title: "Schedule of Repayments",
      desc: "Full 60-month amortisation schedule. Monthly payment breakdown of principal and interest from March 2024 to February 2029.",
    },
    {
      title: "Terms & Conditions",
      desc: "Standard loan terms including prepayment, default, direct debit authority and variation rights.",
    },
    {
      title: "Direct Debit Authority",
      desc: "Authority to debit Commonwealth Bank account BSB 062-198 account xxxxx382 on the 7th of each month.",
    },
  ];

  return (
    <ModalShell
      onClose={onClose}
      zIndex={400}
      style={{
        maxWidth: 500,
        width: "100%",
        padding: 26,
      }}
    >
      <div style={{ marginBottom: 20, paddingRight: 42 }}>
        <div
          style={{
            fontSize: 9,
            fontWeight: 800,
            color: C.rp,
            letterSpacing: ".1em",
            textTransform: "uppercase",
            marginBottom: 4,
          }}
        >
          Loan Contract
        </div>

        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 17,
            fontWeight: 800,
            color: "rgba(31,16,58,.98)",
            lineHeight: 1.25,
          }}
        >
            {loanId} · {lender}
        </div>
      </div>

      <GlassCard
        variant="panel"
        style={{
          borderRadius: 14,
          padding: "14px 16px",
          marginBottom: 16,
        }}
        contentStyle={{
          display: "flex",
          gap: 12,
          alignItems: "center",
        }}
      >
        <GlassIcon
          size={40}
          radius={10}
          style={{
            background: "linear-gradient(135deg,#7C3AED,#A855F7)",
            border: "1px solid rgba(255,255,255,.35)",
          }}
        >
          <i
            className="ti ti-file-certificate"
            style={{ fontSize: 18, color: "#fff" }}
          />
        </GlassIcon>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 13,
              fontWeight: 800,
              color: "rgba(31,16,58,.96)",
            }}
          >
            Signed contract record · sample data
          </div>

          <div
            style={{
              fontSize: 10,
              color: "rgba(86,72,126,.72)",
              lineHeight: 1.45,
              marginTop: 2,
            }}
          >
            {executedDate} · sample execution record · document storage not connected
          </div>
        </div>

        <GlassBadge
          style={{
            color: C.suc,
            border: "1px solid rgba(34,197,94,.26)",
            background: "rgba(236,253,245,.22)",
            fontSize: 9,
            fontWeight: 800,
            padding: "3px 9px",
          }}
        >
          Executed
        </GlassBadge>
      </GlassCard>

      <GlassCard
        variant="tile"
        style={{
          padding: 0,
          borderRadius: 14,
          overflow: "hidden",
          marginBottom: 18,
        }}
      >
        {pages.map((p, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              padding: "13px 14px",
              borderBottom:
                i === pages.length - 1
                  ? "none"
                  : "1px solid rgba(255,255,255,.18)",
            }}
          >
            <GlassIcon
              size={30}
              radius={8}
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: C.rp,
              }}
            >
              P{i + 1}
            </GlassIcon>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: "rgba(31,16,58,.96)",
                  marginBottom: 3,
                }}
              >
                {p.title}
              </div>

              <div
                style={{
                  fontSize: 10,
                  color: "rgba(86,72,126,.74)",
                  lineHeight: 1.5,
                }}
              >
                {p.desc}
              </div>
            </div>

            <GlassButton
              variant="secondary"
              style={{
                padding: "5px 8px",
                borderRadius: 8,
                fontSize: 10,
                fontWeight: 700,
                flexShrink: 0,
                color: C.rp,
              }}
            >
              <i className="ti ti-eye" style={{ fontSize: 12 }} />
              View
            </GlassButton>
          </div>
        ))}
      </GlassCard>

      <div style={{ display: "flex", gap: 9 }}>
        <GlassButton
          variant="secondary"
          onClick={onClose}
          style={{
            flex: 1,
            padding: 10,
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          Close
        </GlassButton>

          <GlassButton
          variant="primary"
            disabled
            title="A signed PDF has not been connected to this prototype"
          style={{
            flex: 2,
            padding: 10,
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          <i className="ti ti-file-off" style={{ fontSize: 13 }} />
          Signed PDF not connected
        </GlassButton>
      </div>
    </ModalShell>
  );
}
