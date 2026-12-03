import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { calcPMT } from "@/shared/lib/finance";
import { fmt } from "@/shared/lib/format";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassButton, GlassCard, GlassIcon } from "@/shared/ui/glass";

interface PayoutQuoteModalProps {
  onClose: () => void;
}

export default function PayoutQuoteModal({ onClose }: PayoutQuoteModalProps) {
  const [req, setReq] = useState(false);

  const today = new Date();
  const payoutDate = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

  const bal = Math.round(
    52000 - ((52000 - calcPMT(52000, 7.49, 60) * 0.4) * 12) / 60,
  );

  const breakFee = 420;
  const adminFee = 75;
  const totalPayout = bal + breakFee + adminFee;

  return (
    <ModalShell
      onClose={onClose}
      zIndex={400}
      style={{
        maxWidth: req ? 400 : 460,
        width: "100%",
        padding: req ? 32 : 26,
      }}
    >
      {req ? (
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
            Payout request preview
          </div>

          <div
            style={{
              fontSize: 12,
              color: "rgba(62,45,105,.76)",
              lineHeight: 1.7,
              marginBottom: 20,
            }}
          >
            This is a prototype flow. No request has been sent to Pepper Money. In a live account, Lumio would send the request to the lender and show the response here.
          </div>

          <GlassButton
            variant="primary"
            onClick={onClose}
            style={{
              width: "100%",
              padding: 11,
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            Done
          </GlassButton>
        </div>
      ) : (
        <>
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
              Payout Quote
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
              Toyota Hilux SR5, application APP-2024-0847
            </div>
          </div>

          <GlassCard
            variant="panel"
            style={{
              borderRadius: 14,
              padding: "18px 20px",
              marginBottom: 18,
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 9,
                    color: C.t4,
                    textTransform: "uppercase",
                    letterSpacing: ".06em",
                    marginBottom: 3,
                    fontWeight: 800,
                  }}
                >
                  Outstanding balance
                </div>

                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 22,
                    fontWeight: 800,
                    color: C.rp,
                  }}
                >
                  {fmt(bal)}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 9,
                    color: C.t4,
                    textTransform: "uppercase",
                    letterSpacing: ".06em",
                    marginBottom: 3,
                    fontWeight: 800,
                  }}
                >
                  Valid until
                </div>

                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 22,
                    fontWeight: 800,
                    color: "rgba(31,16,58,.96)",
                  }}
                >
                  {payoutDate.toLocaleDateString("en-AU", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </div>
              </div>
            </div>

            {[
              ["Outstanding principal", fmt(bal), ""],
              ["Break cost fee", fmt(breakFee), "warn"],
              ["Administration fee", fmt(adminFee), "warn"],
            ].map(([l, v, col]) => (
              <div
                key={l}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "7px 0",
                  borderTop: "1px solid rgba(255,255,255,.18)",
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 11, color: C.t3 }}>{l}</span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: col === "warn" ? C.warn : C.t1,
                    textAlign: "right",
                  }}
                >
                  {v}
                </span>
              </div>
            ))}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "11px 0 0",
                borderTop: "1px solid rgba(139,92,246,.24)",
                marginTop: 5,
                gap: 10,
              }}
            >
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  color: "rgba(31,16,58,.96)",
                }}
              >
                Total payout amount
              </span>

              <span
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 18,
                  fontWeight: 800,
                  color: C.rp,
                  textAlign: "right",
                }}
              >
                {fmt(totalPayout)}
              </span>
            </div>
          </GlassCard>

          <GlassCard
            variant="tile"
            style={{
              borderRadius: 10,
              padding: "10px 13px",
              marginBottom: 18,
              border: "1px solid rgba(245,158,11,.26)",
              background:
                "linear-gradient(180deg, rgba(255,247,237,.22), rgba(255,255,255,.08))",
            }}
          >
            <div
              style={{
                fontSize: 10,
                color: C.t2,
                lineHeight: 1.55,
              }}
            >
              <i
                className="ti ti-info-circle"
                style={{ color: C.warn, marginRight: 5 }}
              />
              This is an estimate only. A formal payout figure will be issued
              directly by Pepper Money and is valid for 7 days from issue date.
            </div>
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
              Cancel
            </GlassButton>

            <GlassButton
              variant="primary"
              onClick={() => setReq(true)}
              style={{
                flex: 2,
                padding: 10,
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <i className="ti ti-send" style={{ fontSize: 13 }} />
              Request formal payout quote
            </GlassButton>
          </div>
        </>
      )}
    </ModalShell>
  );
}
