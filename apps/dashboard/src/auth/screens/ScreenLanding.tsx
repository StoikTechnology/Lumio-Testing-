import { useState, type ReactNode } from "react";
import { C } from "@/shared/constants/theme";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { OtpInfo, SocialProvider } from "@/auth/types";
import { AuthInput } from "@/auth/components/AuthInput";
import { MicrosoftSVG } from "@/auth/components/MicrosoftSVG";
import { GoogleSVG } from "@/auth/components/GoogleSVG";

interface ScreenLandingProps {
  onOTP: (info: OtpInfo) => void;
  /** Single sign on (demo only): without it the Google and Microsoft buttons are hidden. */
  onSocial?: (provider: SocialProvider) => void;
  onRegister: () => void;
  /** Prefilled from the application the customer just completed on this device. */
  initialEmail?: string;
  /** Shown above the form, for example "Sign in to see your application". */
  notice?: ReactNode;
  /** Returns an error message when no account uses this email or mobile. */
  validate?: (method: "email" | "phone", value: string) => string | null;
  /** Opens the sample dashboard without an account. */
  onSample?: () => void;
}

type AuthTab = "email" | "phone";

interface TabBtnProps {
  val: AuthTab;
  icon: string;
  label: string;
}

export function ScreenLanding({
  onOTP,
  onSocial,
  onRegister,
  initialEmail = "",
  notice,
  validate,
  onSample,
}: ScreenLandingProps) {
  const [tab, setTab] = useState<AuthTab>("email");
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [phoneErr, setPhoneErr] = useState("");

  const glassPanel = {
    background:
      "linear-gradient(180deg, rgba(255,255,255,.52), rgba(255,255,255,.34))",
    border: "1px solid rgba(255,255,255,.9)",
    boxShadow: `
    0 10px 30px rgba(15,23,42,.045),
    0 2px 8px rgba(15,23,42,.035),
    inset 0 1px 0 rgba(255,255,255,.95),
    inset 0 -1px 0 rgba(15,23,42,.035)
  `,
    backdropFilter: "blur(36px) saturate(180%)",
    WebkitBackdropFilter: "blur(36px) saturate(180%)",
  };

  const glassButton = {
    width: "100%",
    padding: "11px 14px",
    borderRadius: 14,
    background:
      "linear-gradient(135deg, rgba(255,255,255,.72), rgba(255,255,255,.38))",
    border: "1px solid rgba(255,255,255,.58)",
    boxShadow:
      "0 10px 28px rgba(76,29,149,.08), inset 0 1px 0 rgba(255,255,255,.7)",
    backdropFilter: "blur(18px) saturate(150%)",
    WebkitBackdropFilter: "blur(18px) saturate(150%)",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    display: "flex",
    alignItems: "center",
    gap: 10,
    color: C.t1,
    marginBottom: 9,
    transition:
      "transform .18s ease, box-shadow .18s ease, background .18s ease",
  } as const;

  const submit = () => {
    if (tab === "email") {
      if (!email || !email.includes("@")) {
        setEmailErr("Please enter a valid email address.");
        return;
      }

      const problem = validate?.("email", email);
      if (problem) {
        setEmailErr(problem);
        return;
      }
      setEmailErr("");
      onOTP({
        method: "email",
        dest: email,
        label: `Code sent to ${email}`,
        subtext:
          "We sent a 6-digit code to your email. It expires in 10 minutes.",
      });
    } else {
      if (!phone || phone.replace(/\D/g, "").length < 8) {
        setPhoneErr("Please enter a valid mobile number.");
        return;
      }

      const problem = validate?.("phone", phone);
      if (problem) {
        setPhoneErr(problem);
        return;
      }
      setPhoneErr("");
      onOTP({
        method: "phone",
        dest: phone,
        label: `Code sent via SMS to +61 ${phone}`,
        subtext:
          "We sent a 6-digit SMS code to your mobile. It expires in 10 minutes.",
      });
    }
  };

  const TabBtn = ({ val, icon, label }: TabBtnProps) => {
    const active = tab === val;

    return (
      <button
        onClick={() => setTab(val)}
        style={{
          flex: 1,
          padding: "9px 10px",
          borderRadius: 12,
          border: active
            ? "1px solid rgba(255,255,255,.7)"
            : "1px solid transparent",
          fontSize: 11,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: "inherit",
          background: active
            ? "linear-gradient(135deg, rgba(255,255,255,.86), rgba(255,255,255,.52))"
            : "transparent",
          color: active ? C.rp : "rgba(63,45,98,.58)",
          boxShadow: active
            ? "0 8px 22px rgba(91,33,182,.13), inset 0 1px 0 rgba(255,255,255,.75)"
            : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          transition: "all .22s ease",
        }}
      >
        <i className={`ti ${icon}`} style={{ fontSize: 13 }} />
        {label}
      </button>
    );
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        justifyContent: "space-between",
        minHeight: "100%",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: -42,
          right: -28,
          width: 120,
          height: 120,
          borderRadius: "999px",
          pointerEvents: "none",
          filter: "blur(2px)",
        }}
      />

      <div
        style={{
          position: "absolute",
          bottom: 80,
          left: -44,
          width: 140,
          height: 140,
          borderRadius: "999px",
          pointerEvents: "none",
          filter: "blur(4px)",
        }}
      />

      <div
        style={{
          ...glassPanel,
          position: "relative",
          borderRadius: 28,
          padding: "24px 20px calc(40px + env(safe-area-inset-bottom))",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            fontFamily: "'Sora',sans-serif",
            fontSize: 24,
            fontWeight: 750,
            color: C.t1,
            letterSpacing: "-.5px",
            marginBottom: 7,
          }}
        >
          Sign in
        </div>

        <div
          style={{
            fontSize: 12,
            color: "rgba(56,45,82,.66)",
            lineHeight: 1.55,
            marginBottom: 24,
          }}
        >
          View your finance applications, documents and insights in one place.
        </div>

{onSocial && (
        <>
        <button onClick={() => onSocial?.("google")} style={glassButton}>
          <GoogleSVG /> Continue with Google
        </button>

        <button onClick={() => onSocial?.("microsoft")} style={glassButton}>
          <MicrosoftSVG /> Continue with Microsoft
        </button>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            margin: "17px 0",
          }}
        >
          <div
            style={{
              flex: 1,
              height: 1,
              background:
                "linear-gradient(90deg, transparent, rgba(91,33,182,.16))",
            }}
          />
          <span
            style={{
              fontSize: 10,
              color: "rgba(65,45,95,.5)",
              fontWeight: 700,
              whiteSpace: "nowrap",
              letterSpacing: ".02em",
            }}
          >
            or sign in with
          </span>
          <div
            style={{
              flex: 1,
              height: 1,
              background:
                "linear-gradient(90deg, rgba(91,33,182,.16), transparent)",
            }}
          />
        </div>
        </>
        )}

        {notice}
        <div
          style={{
            display: "flex",
            background: "rgba(255,255,255,.34)",
            border: "1px solid rgba(255,255,255,.52)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,.5)",
            backdropFilter: "blur(16px) saturate(150%)",
            WebkitBackdropFilter: "blur(16px) saturate(150%)",
            borderRadius: 15,
            padding: 4,
            marginBottom: 20,
          }}
        >
          <TabBtn val="email" icon="ti-mail" label="Email" />
          <TabBtn val="phone" icon="ti-device-mobile" label="Phone" />
        </div>

        {tab === "email" ? (
          <div style={{ marginBottom: 14 }}>
            <label
              style={{
                display: "block",
                fontSize: 10,
                fontWeight: 700,
                color: "rgba(56,45,82,.68)",
                letterSpacing: ".06em",
                textTransform: "uppercase",
                marginBottom: 6,
              }}
            >
              Email address
            </label>

            <AuthInput
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailErr("");
              }}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              error={emailErr}
            />

            {emailErr && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  color: C.dan,
                  marginTop: 5,
                }}
              >
                <i className="ti ti-alert-circle" style={{ fontSize: 11 }} />
                {emailErr}
              </div>
            )}
          </div>
        ) : (
          <div style={{ marginBottom: 14 }}>
            <label
              style={{
                display: "block",
                fontSize: 10,
                fontWeight: 700,
                color: "rgba(56,45,82,.68)",
                letterSpacing: ".06em",
                textTransform: "uppercase",
                marginBottom: 6,
              }}
            >
              Mobile number
            </label>

            <div style={{ display: "flex", gap: 8 }}>
              <select
                style={{
                  padding: "10px",
                  border: "1px solid rgba(255,255,255,.62)",
                  borderRadius: 13,
                  fontFamily: "inherit",
                  fontSize: 13,
                  color: C.t1,
                  background: "rgba(255,255,255,.52)",
                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,.7), 0 8px 20px rgba(76,29,149,.06)",
                  backdropFilter: "blur(16px) saturate(150%)",
                  WebkitBackdropFilter: "blur(16px) saturate(150%)",
                  outline: "none",
                  flexShrink: 0,
                }}
              >
                <option>🇦🇺 +61</option>
                <option>🇺🇸 +1</option>
                <option>🇬🇧 +44</option>
              </select>

              <AuthInput
                type="tel"
                placeholder="04XX XXX XXX"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setPhoneErr("");
                }}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                error={phoneErr}
              />
            </div>

            {phoneErr && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  color: C.dan,
                  marginTop: 5,
                }}
              >
                <i className="ti ti-alert-circle" style={{ fontSize: 11 }} />
                {phoneErr}
              </div>
            )}
          </div>
        )}

        <PrimaryButton
          onClick={submit}
          style={{
            width: "100%",
            padding: 12,
            fontSize: 13,
            justifyContent: "center",
            borderRadius: 14,
            marginTop: 4,
            boxShadow:
              "0 14px 28px rgba(91,33,182,.22), inset 0 1px 0 rgba(255,255,255,.25)",
          }}
        >
          <i className="ti ti-arrow-right" style={{ fontSize: 15 }} /> Continue
        </PrimaryButton>

        <div
          style={{
            textAlign: "center",
            marginTop: 20,
            fontSize: 11,
            color: "rgba(56,45,82,.62)",
          }}
        >
          Don't have an account?{" "}
          <button
            onClick={onRegister}
            style={{
              background: "transparent",
              border: "none",
              color: C.rp,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Create one
          </button>
        </div>

        {onSample && (
          <div style={{ textAlign: "center", marginTop: 10 }}>
            <button
              type="button"
              onClick={onSample}
              style={{ background: "transparent", border: 0, padding: 6, color: C.t3, fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              Explore a sample dashboard
            </button>
          </div>
        )}

        <div
          style={{
            textAlign: "center",
            marginTop: 23,
            fontSize: 10,
            color: "rgba(56,45,82,.42)",
            lineHeight: 1.6,
          }}
        >
          By continuing you agree to Lumio's{" "}
          <a href="#" style={{ color: C.rp, fontWeight: 600 }}>
            Terms
          </a>{" "}
          and{" "}
          <a href="#" style={{ color: C.rp, fontWeight: 600 }}>
            Privacy Policy
          </a>
          .<br />
          Lumio holds ACL 123456. Licensed credit assistance provider.
        </div>
      </div>
    </div>
  );
}
