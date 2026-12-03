import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { Card } from "@/shared/ui/Card";
import { SL } from "@/shared/ui/SL";
import { fmt } from "@/shared/lib/format";
import { OutlineButton } from "@/shared/ui/OutlineButton";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { useMemberIdentity } from "@/shared/member/MemberContext";

export default function MyCompliancePage() {
  const identity = useMemberIdentity();

  const [activeTab, setActiveTab] = useState("docs");
  const TABS = [
    { k: "docs", label: "Documents", icon: "ti-files" },
    {
      k: "id",
      label: "Identity",
      icon: "ti-fingerprint",
    },
    { k: "privacy", label: "Privacy", icon: "ti-shield" },
    {
      k: "serviceability",
      label: "Serviceability",
      icon: "ti-calculator",
    },
  ];

  // Serviceability calculator state
  const [income, setIncome] = useState(173800);
  const [other, setOther] = useState(28800);
  const [expenses, setExpenses] = useState(4200);
  const [existingDebt, setExistingDebt] = useState(3850);
  const [rate, setRate] = useState(9.25);
  const [term, setTerm] = useState(300);

  const gross = income + other,
    tax = Math.round(gross * 0.29),
    net = gross - tax,
    mn = Math.round(net / 12);
  const surplus = mn - expenses - existingDebt;
  const bp = Math.round(
    Math.max(0, surplus) *
      ((Math.pow(1 + rate / 100 / 12, term) - 1) /
        ((rate / 100 / 12) * Math.pow(1 + rate / 100 / 12, term))),
  );
  const dti = Math.round((existingDebt / mn) * 100);

  const COMP_DOCS = [
    {
      i: "ti-file-check",
      col: C.suc,
      bg: C.sucBg,
      b: C.sucB,
      t: "Privacy consent",
      d: "Consented to collection and use of personal information under Privacy Act 1988.",
      date: "12 Jan 2024",
      status: "Signed",
    },
    {
      i: "ti-book",
      col: C.rp,
      bg: C.lvL,
      b: C.lv2,
      t: "Credit guide",
      d: "Lumio Financial Services Credit Guide v3.2. ACL 123456.",
      date: "12 Jan 2024",
      status: "Acknowledged",
    },
    {
      i: "ti-file-description",
      col: C.inf,
      bg: C.infBg,
      b: C.infB,
      t: "Target Market Determination",
      d: "Confirmed product falls within target market under DDO Act 2019.",
      date: "12 Jan 2024",
      status: "Confirmed",
    },
    {
      i: "ti-file-certificate",
      col: C.warn,
      bg: C.warnBg,
      b: C.warnB,
      t: "Loan contract for APP-2024-0847",
      d: "$52,000 · 7.49% p.a. · 60 months · $1,039/mo direct debit. Executed via DocuSign.",
      date: "18 Mar 2024",
      status: "Executed",
    },
  ];
  const ID_V = [
    {
      i: "ti-fingerprint",
      col: C.suc,
      bg: C.sucBg,
      b: C.sucB,
      t: "Biometric verification",
      d: "Face scan and liveness check. Identity confirmed.",
      s: "Passed",
      date: "12 Jan 2024",
    },
    {
      i: "ti-id-badge-2",
      col: C.rp,
      bg: C.lvL,
      b: C.lv2,
      t: "NSW driver's licence",
      d: "Licence #XXXX4521 verified against DVS. Name, DOB matched.",
      s: "Verified",
      date: "12 Jan 2024",
    },
    {
      i: "ti-writing-sign",
      col: C.inf,
      bg: C.infBg,
      b: C.infB,
      t: "DocuSign digital signature",
      d: "All documents signed. Session DS-847392. IP and timestamp logged.",
      s: "Confirmed",
      date: "18 Mar 2024",
    },
  ];

  return (
    <div>
      {/* Compliance score hero */}
      <div
        style={{
          background: "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
          border: `1.5px solid ${C.lv2}`,
          borderRadius: 18,
          padding: "20px 22px",
          marginBottom: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 13,
              background: "linear-gradient(135deg,#7C3AED,#A855F7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 16px rgba(91,33,182,.3)",
            }}
          >
            <i
              className="ti ti-shield-check"
              style={{ fontSize: 22, color: "#fff" }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: 15,
                fontWeight: 700,
                color: C.t1,
              }}
            >
              Compliance vault
            </div>
            <div style={{ fontSize: 10, color: C.t3, marginTop: 2 }}>
              All signed documents and identity records for {identity.memberId}
            </div>
          </div>
          <div
            style={{
              textAlign: "center",
              background: "#fff",
              borderRadius: 12,
              padding: "8px 16px",
              boxShadow: "0 2px 8px rgba(91,33,182,.1)",
            }}
          >
            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: 26,
                fontWeight: 700,
                color: C.suc,
              }}
            >
              100%
            </div>
            <div style={{ fontSize: 9, color: C.t4 }}>Compliance score</div>
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4,1fr)",
            gap: 8,
          }}
        >
          {[
            { l: "Docs signed", v: "4/4", i: "ti-files", c: C.suc },
            {
              l: "Biometric",
              v: "Passed",
              i: "ti-fingerprint",
              c: C.suc,
            },
            { l: "DVS verified", v: "Yes", i: "ti-id-badge-2", c: C.suc },
            {
              l: "DocuSign",
              v: "3 signed",
              i: "ti-writing-sign",
              c: C.rp,
            },
          ].map((s) => (
            <div
              key={s.l}
              style={{
                background: "rgba(255,255,255,.7)",
                backdropFilter: "blur(8px)",
                borderRadius: 10,
                padding: "10px 12px",
                textAlign: "center",
                border: "1px solid rgba(255,255,255,.8)",
              }}
            >
              <i
                className={`ti ${s.i}`}
                style={{
                  fontSize: 16,
                  color: s.c,
                  marginBottom: 4,
                  display: "block",
                }}
              />
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 14,
                  fontWeight: 700,
                  color: C.t1,
                }}
              >
                {s.v}
              </div>
              <div style={{ fontSize: 9, color: C.t4, marginTop: 2 }}>
                {s.l}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: 8,
          background: "#fff",
          border: `1px solid ${C.border}`,
          borderRadius: 12,
          padding: 6,
          marginBottom: 14,
          overflowX: "auto",
          WebkitOverflowScrolling: "touch",
        }}
      >
        {TABS.map((tab) => (
          <button
            key={tab.k}
            onClick={() => setActiveTab(tab.k)}
            style={{
              flex: "0 0 auto",
              minWidth: tab.k === "serviceability" ? 142 : 104,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              padding: "9px 12px",
              borderRadius: 10,
              border: "none",
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: 12,
              lineHeight: 1,
              whiteSpace: "nowrap",
              fontWeight: activeTab === tab.k ? 700 : 500,
              background:
                activeTab === tab.k
                  ? "linear-gradient(135deg,#7C3AED,#2563EB)"
                  : "transparent",
              color: activeTab === tab.k ? "#fff" : C.t3,
              transition: "all .2s",
            }}
          >
            <i
              className={`ti ${tab.icon}`}
              style={{
                fontSize: 14,
                flexShrink: 0,
                display: "block",
              }}
            />
            <span style={{ display: "block", whiteSpace: "nowrap" }}>
              {tab.label}
            </span>
          </button>
        ))}
      </div>

      {/* Docs tab */}
      {activeTab === "docs" && (
        <div>
          {COMP_DOCS.map((c) => (
            <div
              key={c.t}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 11,
                padding: "14px 15px",
                background: "#fff",
                border: `1px solid ${C.border}`,
                borderRadius: 13,
                marginBottom: 9,
                boxShadow: "0 2px 8px rgba(91,33,182,.05)",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: c.bg,
                  border: `1px solid ${c.b}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <i
                  className={`ti ${c.i}`}
                  style={{ fontSize: 18, color: c.col }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    marginBottom: 3,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>
                    {c.t}
                  </span>
                  <span
                    style={{
                      background: c.bg,
                      border: `1px solid ${c.b}`,
                      color: c.col,
                      fontSize: 8,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 4,
                    }}
                  >
                    {c.status}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: C.t3,
                    lineHeight: 1.5,
                    marginBottom: 4,
                  }}
                >
                  {c.d}
                </div>
                <div style={{ fontSize: 9, color: C.t4 }}>{c.date}</div>
              </div>
              <OutlineButton
                style={{ fontSize: 10, padding: "5px 10px", flexShrink: 0 }}
              >
                <i className="ti ti-download" style={{ fontSize: 11 }} />
                PDF
              </OutlineButton>
            </div>
          ))}
        </div>
      )}

      {/* ID tab */}
      {activeTab === "id" && (
        <div>
          {ID_V.map((v) => (
            <div
              key={v.t}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 11,
                padding: "14px 15px",
                background: "#fff",
                border: `1px solid ${C.border}`,
                borderRadius: 13,
                marginBottom: 9,
                boxShadow: "0 2px 8px rgba(91,33,182,.05)",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: v.bg,
                  border: `1px solid ${v.b}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <i
                  className={`ti ${v.i}`}
                  style={{ fontSize: 18, color: v.col }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    marginBottom: 3,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>
                    {v.t}
                  </span>
                  <span
                    style={{
                      background: v.bg,
                      border: `1px solid ${v.b}`,
                      color: v.col,
                      fontSize: 8,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 4,
                    }}
                  >
                    {v.s}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: C.t3,
                    lineHeight: 1.5,
                    marginBottom: 4,
                  }}
                >
                  {v.d}
                </div>
                <div style={{ fontSize: 9, color: C.t4 }}>{v.date}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Privacy tab */}
      {activeTab === "privacy" && (
        <div>
          {[
            {
              icon: "ti-eye",
              col: C.rp,
              bg: C.lvL,
              b: C.lv2,
              t: "Data collection consent",
              d: "You have consented to collection of personal, financial and identification data for the purpose of credit assistance.",
              status: "Active",
            },
            {
              icon: "ti-send",
              col: C.inf,
              bg: C.infBg,
              b: C.infB,
              t: "Third-party sharing",
              d: "Data may be shared with lenders, credit bureaus (Equifax, Illion) and service providers listed in our Privacy Policy.",
              status: "Disclosed",
            },
            {
              icon: "ti-clock",
              col: C.warn,
              bg: C.warnBg,
              b: C.warnB,
              t: "Data retention",
              d: "Your data is retained for 7 years after loan closure in accordance with the Privacy Act 1988 and ASIC requirements.",
              status: "7 years",
            },
            {
              icon: "ti-trash",
              col: C.dan,
              bg: C.danBg,
              b: C.danB,
              t: "Right to erasure",
              d: "You may request erasure of non-mandatory data. Regulatory records cannot be deleted.",
              status: "Available",
            },
          ].map((p) => (
            <div
              key={p.t}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 11,
                padding: "14px 15px",
                background: "#fff",
                border: `1px solid ${C.border}`,
                borderRadius: 13,
                marginBottom: 9,
                boxShadow: "0 2px 8px rgba(91,33,182,.05)",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: p.bg,
                  border: `1px solid ${p.b}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <i
                  className={`ti ${p.icon}`}
                  style={{ fontSize: 18, color: p.col }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    marginBottom: 3,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>
                    {p.t}
                  </span>
                  <span
                    style={{
                      background: p.bg,
                      border: `1px solid ${p.b}`,
                      color: p.col,
                      fontSize: 8,
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: 4,
                    }}
                  >
                    {p.status}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: C.t3, lineHeight: 1.5 }}>
                  {p.d}
                </div>
              </div>
              <OutlineButton
                style={{ fontSize: 10, padding: "5px 10px", flexShrink: 0 }}
              >
                Manage
              </OutlineButton>
            </div>
          ))}
        </div>
      )}

      {/* Serviceability calculator tab */}
      {activeTab === "serviceability" && (
        <div>
          <div
            style={{
              background: "linear-gradient(135deg,#F7F4FF,#F3E8FF)",
              border: `1.5px solid ${C.lv2}`,
              borderRadius: 14,
              padding: "16px 18px",
              marginBottom: 14,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                marginBottom: 4,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9,
                  background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i
                  className="ti ti-sparkles"
                  style={{ fontSize: 14, color: "#fff" }}
                />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.rp }}>
                  Serviceability calculator from Anika AI
                </div>
                <div style={{ fontSize: 9, color: C.t3 }}>
                  Adjust the figures below to update your estimated borrowing power.
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
              alignItems: "stretch",
            }}
          >
            <div style={{ height: "100%" }}>
              <Card style={{ height: "100%", marginBottom: 0 }}>
                <SL>Income inputs</SL>

                {[
                  {
                    label: "Base salary (gross)",
                    val: income,
                    set: setIncome,
                    min: 50000,
                    max: 500000,
                    step: 5000,
                    fmt: (v: number) => fmt(v),
                  },
                  {
                    label: "Other income (rental, etc.)",
                    val: other,
                    set: setOther,
                    min: 0,
                    max: 200000,
                    step: 1000,
                    fmt: (v: number) => fmt(v),
                  },
                  {
                    label: "Monthly living expenses",
                    val: expenses,
                    set: setExpenses,
                    min: 1500,
                    max: 15000,
                    step: 100,
                    fmt: (v: number) => fmt(v),
                  },
                  {
                    label: "Existing monthly debt repayments",
                    val: existingDebt,
                    set: setExistingDebt,
                    min: 0,
                    max: 10000,
                    step: 100,
                    fmt: (v: number) => fmt(v),
                  },
                ].map((s) => (
                  <div key={s.label} style={{ marginBottom: 16 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 5,
                      }}
                    >
                      <span
                        style={{ fontSize: 11, color: C.t2, fontWeight: 500 }}
                      >
                        {s.label}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: C.rp,
                          fontFamily: "'Sora',sans-serif",
                        }}
                      >
                        {s.fmt(s.val)}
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
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginTop: 2,
                      }}
                    >
                      <span style={{ fontSize: 8, color: C.t4 }}>
                        {s.fmt(s.min)}
                      </span>
                      <span style={{ fontSize: 8, color: C.t4 }}>
                        {s.fmt(s.max)}
                      </span>
                    </div>
                  </div>
                ))}

                {[
                  {
                    label: "Assessment rate (p.a.)",
                    val: rate,
                    set: setRate,
                    min: 5,
                    max: 15,
                    step: 0.25,
                    fmt: (v: number) => `${v.toFixed(2)}%`,
                  },
                  {
                    label: "Loan term",
                    val: term,
                    set: setTerm,
                    min: 60,
                    max: 360,
                    step: 12,
                    fmt: (v: number) => `${Math.round(v / 12)} years`,
                  },
                ].map((s) => (
                  <div key={s.label} style={{ marginBottom: 16 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 5,
                      }}
                    >
                      <span
                        style={{ fontSize: 11, color: C.t2, fontWeight: 500 }}
                      >
                        {s.label}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: C.rp,
                          fontFamily: "'Sora',sans-serif",
                        }}
                      >
                        {s.fmt(s.val)}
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
              </Card>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                height: "100%",
              }}
            >
              <div
                style={{
                  background:
                    "linear-gradient(135deg,#0A0F2C,#2563EB 60%,#7C3AED)",
                  borderRadius: 16,
                  padding: "20px 18px",
                  marginBottom: 12,
                  color: "#fff",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: -30,
                    right: -30,
                    width: 120,
                    height: 120,
                    borderRadius: "50%",
                    background:
                      "radial-gradient(circle,rgba(167,139,250,.25),transparent 70%)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    fontSize: 9,
                    color: "rgba(196,181,253,.7)",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: ".08em",
                    marginBottom: 6,
                  }}
                >
                  Estimated borrowing power
                </div>
                <div
                  style={{
                    fontFamily: "'Sora',sans-serif",
                    fontSize: 34,
                    fontWeight: 700,
                    letterSpacing: "-1px",
                    marginBottom: 4,
                  }}
                >
                  {fmt(bp)}
                </div>
                <div style={{ fontSize: 10, color: "rgba(196,181,253,.6)" }}>
                  Based on {rate}% assessment rate · {Math.round(term / 12)}
                  -year term
                </div>
              </div>

              <Card
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  marginBottom: 0,
                }}
              >
                <SL>Serviceability metrics</SL>

                {[
                  ["Gross income", fmt(gross), ""],
                  ["Tax estimate", fmt(tax), "dan"],
                  ["Net income (p.a.)", fmt(net), "g"],
                  ["Monthly take-home", fmt(mn), "g"],
                  ["Less expenses", fmt(expenses), "dan"],
                  ["Less existing debt", fmt(existingDebt), "dan"],
                  ["Monthly surplus", fmt(surplus), surplus > 0 ? "g" : "r"],
                  ["Debt-to-income ratio", `${dti}%`, dti < 40 ? "g" : "r"],
                  ["Home LVR", "66%", "g"],
                ].map(([l, v, col]) => (
                  <div
                    key={l}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "5px 0",
                      borderBottom: `1px solid ${C.border}`,
                    }}
                  >
                    <span style={{ fontSize: 11, color: C.t3 }}>{l}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color:
                          col === "g"
                            ? C.suc
                            : col === "dan" || col === "r"
                              ? C.dan
                              : C.t1,
                      }}
                    >
                      {v}
                    </span>
                  </div>
                ))}
              </Card>
            </div>
          </div>
          <div
            style={{
              marginTop: 12,
              background: C.lvL,
              border: `1px solid ${C.lv2}`,
              borderRadius: 12,
              padding: "12px 14px",
              display: "flex",
              gap: 9,
              alignItems: "flex-start",
            }}
          >
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <i
                className="ti ti-sparkles"
                style={{ fontSize: 13, color: "#fff" }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: C.rp,
                  marginBottom: 3,
                }}
              >
                Push this scenario to Anika AI
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: C.t3,
                  marginBottom: 8,
                  lineHeight: 1.5,
                }}
              >
                Anika will model this scenario against the live lender panel and
                return personalised rate options within 60 seconds.
              </div>
              <PrimaryButton style={{ fontSize: 10 }}>
                <i className="ti ti-send" style={{ fontSize: 12 }} />
                Send to Anika for assessment
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
