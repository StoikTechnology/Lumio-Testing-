import { useState } from "react";
import { useViewport } from "@/shared/hooks/useViewport";
import { C } from "@/shared/constants/theme";
import { PrimaryButton } from "../ui/PrimaryButton";
import { OutlineButton } from "../ui/OutlineButton";
import { Opportunity } from "@/shared/modals/types";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassCard } from "@/shared/ui/glass/GlassCard";
import { GlassIcon } from "@/shared/ui/glass/GlassIcon";
import { AlertBox } from "@/shared/ui/AlertBox";

interface ApplyModalProps {
  opp: Opportunity;
  onClose: () => void;
  onConfirm: () => void;
}

export default function ApplyModal({
  opp,
  onClose,
  onConfirm,
}: ApplyModalProps) {
  const { isMobile } = useViewport();
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <ModalShell onClose={onClose} zIndex={200} style={{ maxWidth: 400 }}>
        <div style={{ textAlign: "center" }}>
          <GlassIcon
            size={64}
            radius={999}
            style={{
              margin: "0 auto 16px",
              border: "2px solid rgba(34,197,94,.24)",
            }}
          >
            <i
              className="ti ti-circle-check"
              style={{ fontSize: 30, color: C.suc }}
            />
          </GlassIcon>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 18,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
              marginBottom: 8,
            }}
          >
            Your review request is noted
          </div>

          <div
            style={{
              fontSize: 12,
              color: "rgba(62,45,105,.82)",
              lineHeight: 1.6,
              marginBottom: 20,
            }}
          >
            This preview does not send a request to Lumio or a lender. You can discuss the{" "}
            <strong>{opp.type}</strong> option with the Lumio team and review details for{" "}
            <strong>{opp.lender}</strong> before deciding what to do next.
          </div>

          <GlassCard
            variant="tile"
            style={{
              borderRadius: 10,
              padding: "10px 14px",
              marginBottom: 20,
            }}
            contentStyle={{
              display: "flex",
              gap: 9,
              alignItems: "center",
              textAlign: "left",
            }}
          >
            <i
              className="ti ti-clock"
              style={{ fontSize: 16, color: C.rp, flexShrink: 0 }}
            />

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>
                What happens next?
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: C.t3,
                  marginTop: 3,
                  lineHeight: 1.45,
                }}
              >
                A full assessment can confirm eligibility, fees and lender terms. No lender decision is made from this preview.
              </div>
            </div>
          </GlassCard>

          <PrimaryButton
            onClick={() => {
              onConfirm();
              onClose();
            }}
            style={{
              width: "100%",
              justifyContent: "center",
              padding: 11,
              fontSize: 12,
            }}
          >
            <i className="ti ti-messages" style={{ fontSize: 13 }} />
            Go to Messaging
          </PrimaryButton>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell onClose={onClose} zIndex={200} style={{ maxWidth: 480 }}>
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
              letterSpacing: ".06em",
              color: C.rp,
              marginBottom: 4,
            }}
          >
            SEND ANIKA'S OPTION TO LUMIO
          </div>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 16,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
            }}
          >
            {opp.type}
          </div>

          <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
            {opp.subtitle}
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

      <GlassCard
        variant="tile"
        style={{
          borderRadius: 10,
          padding: "10px 13px",
          marginBottom: 14,
        }}
      >
        <div
          style={{
            fontSize: 9,
            fontWeight: 800,
            color: C.t4,
            textTransform: "uppercase",
            letterSpacing: ".05em",
            marginBottom: 8,
          }}
        >
          Opportunity summary
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)",
            gap: 7,
          }}
        >
          {[
            ["New rate", opp.newRate, C.rp],
            ["Lender", opp.lender, C.t1],
            ["New repayment", opp.newRepay, C.t1],
            ["Monthly saving", opp.saving, C.suc],
          ].map(([label, value, color]) => (
            <div key={label}>
              <div style={{ fontSize: 9, color: C.t4, marginBottom: 2 }}>
                {label}
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 14,
                  fontWeight: 800,
                  color,
                }}
              >
                {value}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard
        variant="tile"
        style={{
          borderRadius: 10,
          padding: "10px 13px",
          marginBottom: 16,
        }}
        contentStyle={{
          display: "flex",
          gap: 9,
          alignItems: "flex-start",
        }}
      >
        <GlassIcon
          size={32}
          radius={8}
          style={{
            background: "linear-gradient(135deg,#7C3AED,#A855F7)",
            border: "1px solid rgba(255,255,255,.30)",
          }}
        >
          <i className="ti ti-user" style={{ fontSize: 14, color: "#fff" }} />
        </GlassIcon>

        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>
            Ask Lumio to review this option
          </div>
          <div style={{ fontSize: 10, color: C.t3, marginTop: 2 }}>
            In a connected account, a Lumio team member can review the opportunity with you. This preview does not send your details.
          </div>
        </div>
      </GlassCard>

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
          style={{ flex: 1, justifyContent: "center" }}
        >
          Cancel
        </OutlineButton>

        <PrimaryButton
          onClick={() => setSent(true)}
          style={{
            flex: 2,
            justifyContent: "center",
            fontSize: 12,
            padding: "9px 13px",
          }}
        >
          <i className="ti ti-send" style={{ fontSize: 13 }} />
          Record request in preview
        </PrimaryButton>
      </div>
    </ModalShell>
  );
}
