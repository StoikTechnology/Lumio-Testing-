import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { ModalShell } from "@/shared/ui/ModalShell";
import { GlassButton, GlassCard, GlassIcon } from "@/shared/ui/glass";

interface DownloadStatementModalProps {
  onClose: () => void;
}

export default function DownloadStatementModal({
  onClose,
}: DownloadStatementModalProps) {
  const [period, setPeriod] = useState("ytd");
  const [stmtFmt, setStmtFmt] = useState("pdf");
  const [generating, setGenerating] = useState(false);
  const [done, setDone] = useState(false);

  const periods = [
    { k: "ytd", l: "Year to date (2025)" },
    { k: "fy24", l: "FY 2023 to 2024" },
    { k: "q1", l: "Q1 2025 (January to March)" },
    { k: "all", l: "Full loan history" },
  ];

  const formats = [
    { k: "pdf", i: "ti-file-type-pdf", l: "PDF" },
    { k: "csv", i: "ti-file-type-csv", l: "CSV" },
    { k: "xlsx", i: "ti-file-spreadsheet", l: "Excel" },
  ];

  const generate = () => {
    setGenerating(true);
    setTimeout(() => {
      setGenerating(false);
      setDone(true);
    }, 1800);
  };

  return (
    <ModalShell
      onClose={onClose}
      zIndex={400}
      style={{
        maxWidth: done ? 380 : 420,
        width: "100%",
        padding: done ? 32 : 24,
      }}
    >
      {done ? (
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
              className="ti ti-download"
              style={{ fontSize: 28, color: C.suc }}
            />
          </GlassIcon>

          <div
            style={{
              fontFamily: "'Sora',sans-serif",
              fontSize: 17,
              fontWeight: 800,
              color: "rgba(31,16,58,.98)",
              marginBottom: 8,
            }}
          >
            Statement ready
          </div>

          <div
            style={{
              fontSize: 12,
              color: "rgba(62,45,105,.76)",
              lineHeight: 1.6,
              marginBottom: 20,
            }}
          >
            Your {periods.find((p) => p.k === period)?.l} statement is ready to
            download.
          </div>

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
              style={{
                flex: 2,
                padding: 10,
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <i className="ti ti-download" style={{ fontSize: 13 }} />
              Download {stmtFmt.toUpperCase()}
            </GlassButton>
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginBottom: 18, paddingRight: 42 }}>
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
              Download Statement
            </div>

            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: 16,
                fontWeight: 800,
                color: "rgba(31,16,58,.98)",
                lineHeight: 1.3,
              }}
            >
              APP-2024-0847 · Pepper Money
            </div>
          </div>

          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 9,
                color: C.t4,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: ".07em",
                marginBottom: 7,
              }}
            >
              Statement period
            </div>

            <GlassCard
              variant="tile"
              style={{
                padding: 8,
                borderRadius: 14,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {periods.map((p) => {
                  const selected = period === p.k;

                  return (
                    <button
                      key={p.k}
                      onClick={() => setPeriod(p.k)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "9px 10px",
                        borderRadius: 10,
                        border: selected
                          ? "1px solid rgba(139,92,246,.32)"
                          : "1px solid rgba(255,255,255,.18)",
                        background: selected
                          ? "rgba(139,92,246,.12)"
                          : "rgba(255,255,255,.10)",
                        cursor: "pointer",
                        fontFamily: "inherit",
                        textAlign: "left",
                      }}
                    >
                      <div
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: "50%",
                          border: `2px solid ${
                            selected ? C.rp : "rgba(113,86,160,.32)"
                          }`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {selected && (
                          <div
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background: C.rp,
                            }}
                          />
                        )}
                      </div>

                      <span
                        style={{
                          fontSize: 12,
                          color: selected ? C.rp : C.t2,
                          fontWeight: selected ? 800 : 600,
                        }}
                      >
                        {p.l}
                      </span>
                    </button>
                  );
                })}
              </div>
            </GlassCard>
          </div>

          <div style={{ marginBottom: 18 }}>
            <div
              style={{
                fontSize: 9,
                color: C.t4,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: ".07em",
                marginBottom: 7,
              }}
            >
              Format
            </div>

            <div style={{ display: "flex", gap: 7 }}>
              {formats.map((f) => {
                const selected = stmtFmt === f.k;

                return (
                  <GlassButton
                    key={f.k}
                    variant={selected ? "outline" : "secondary"}
                    onClick={() => setStmtFmt(f.k)}
                    style={{
                      flex: 1,
                      flexDirection: "column",
                      gap: 4,
                      padding: "10px 8px",
                      borderRadius: 10,
                      fontSize: 10,
                      fontWeight: selected ? 800 : 600,
                      color: selected ? C.rp : C.t3,
                    }}
                  >
                    <i
                      className={`ti ${f.i}`}
                      style={{
                        fontSize: 18,
                        color: selected ? C.rp : C.t4,
                      }}
                    />
                    {f.l}
                  </GlassButton>
                );
              })}
            </div>
          </div>

          <GlassButton
            variant="primary"
            onClick={generate}
            disabled={generating}
            style={{
              width: "100%",
              padding: 11,
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            {generating ? (
              <>
                <div
                  style={{
                    width: 16,
                    height: 16,
                    border: "2.5px solid rgba(255,255,255,.3)",
                    borderTopColor: "#fff",
                    borderRadius: "50%",
                    animation: "spin .7s linear infinite",
                  }}
                />
                Generating…
              </>
            ) : (
              <>
                <i className="ti ti-download" style={{ fontSize: 13 }} />
                Generate & download
              </>
            )}
          </GlassButton>

          <style>{`
            @keyframes spin {
              to {
                transform: rotate(360deg);
              }
            }
          `}</style>
        </>
      )}
    </ModalShell>
  );
}
