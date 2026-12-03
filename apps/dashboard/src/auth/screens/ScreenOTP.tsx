import { C } from "@/shared/constants/theme";
import { PrimaryButton } from "@/shared/ui/PrimaryButton";
import { OtpInfo } from "@/auth/types";
import { useState } from "react";
import { OTPInput } from "@/auth/components/OTPInput";

interface ScreenOTPProps {
  otpInfo: OtpInfo | null;
  onSuccess: () => void;
  onBack: () => void;
  /** Live: checks the code with the Lumio API. Resolves to an error message, or null when it's right. */
  checkCode?: (code: string) => Promise<string | null>;
  /** Live: sends a new code. */
  resendCode?: () => Promise<void>;
}

export function ScreenOTP({ otpInfo, onSuccess, onBack, checkCode, resendCode }: ScreenOTPProps) {
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(0);
  const verify = () => {
    if (otp.length < 6) return;
    setLoading(true);
    if (checkCode) {
      void checkCode(otp).then((problem) => {
        setLoading(false);
        if (problem) {
          setError(problem);
          setOtp("");
        } else onSuccess();
      });
      return;
    }
    setTimeout(() => {
      setLoading(false);
      if (otp.length === 6) {
        onSuccess();
      } else {
        setError("Incorrect code. Please try again.");
        setOtp("");
      }
    }, 1200);
  };
  const resend = () => {
    if (timer > 0) return;
    if (resendCode) void resendCode().catch((e: Error) => setError(e.message));
    setTimer(30);
    const t = setInterval(() => {
      setTimer((n) => {
        if (n <= 1) {
          clearInterval(t);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div
        style={{
          fontFamily: "'Sora',sans-serif",
          fontSize: 22,
          fontWeight: 700,
          color: C.t1,
          letterSpacing: "-.3px",
          marginBottom: 6,
        }}
      >
        Enter your code
      </div>
      <div
        style={{ fontSize: 12, color: C.t3, lineHeight: 1.5, marginBottom: 20 }}
      >
        {otpInfo?.subtext}
      </div>
      <div
        style={{
          background: C.lvL,
          border: `1px solid ${C.lv2}`,
          borderRadius: 10,
          padding: "10px 13px",
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 14,
        }}
      >
        <i className="ti ti-send" style={{ fontSize: 15, color: C.rp }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: C.t1 }}>
            {otpInfo?.label}
          </div>
          <button
            onClick={onBack}
            style={{
              background: "transparent",
              border: "none",
              color: C.rp,
              fontSize: 10,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "inherit",
              marginTop: 2,
              padding: 0,
            }}
          >
            Change
          </button>
        </div>
      </div>
      <OTPInput
        value={otp}
        onChange={(v) => {
          setOtp(v);
          setError("");
        }}
      />
      {!checkCode && (
        <div style={{ textAlign: "center", fontSize: 10, color: C.t4, margin: "-2px 0 10px" }}>
          Demo: no code is sent. Enter any 6 digits.
        </div>
      )}
      {error && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            fontSize: 10,
            color: C.dan,
            marginBottom: 8,
          }}
        >
          <i className="ti ti-alert-circle" style={{ fontSize: 11 }} />
          {error}
        </div>
      )}
      <PrimaryButton
        onClick={verify}
        disabled={otp.length < 6 || loading}
        style={{
          width: "100%",
          padding: 12,
          fontSize: 13,
          justifyContent: "center",
          borderRadius: 10,
        }}
      >
        {loading ? (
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
            Verifying…
          </>
        ) : (
          <>
            <i className="ti ti-shield-check" style={{ fontSize: 15 }} /> Verify
            &amp; sign in
          </>
        )}
      </PrimaryButton>
      <div
        style={{
          textAlign: "center",
          marginTop: 14,
          fontSize: 11,
          color: C.t3,
        }}
      >
        Didn't receive it?{" "}
        <button
          onClick={resend}
          disabled={timer > 0}
          style={{
            background: "transparent",
            border: "none",
            color: timer > 0 ? C.t4 : C.rp,
            fontSize: 12,
            fontWeight: 600,
            cursor: timer > 0 ? "default" : "pointer",
            fontFamily: "inherit",
          }}
        >
          {timer > 0 ? `Resend in ${timer}s` : "Resend code"}
        </button>
      </div>
      <div style={{ textAlign: "center", marginTop: 6 }}>
        <button
          onClick={onBack}
          style={{
            background: "transparent",
            border: "none",
            color: C.t3,
            fontSize: 11,
            cursor: "pointer",
            fontFamily: "inherit",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <i className="ti ti-arrow-left" style={{ fontSize: 11 }} /> Back
        </button>
      </div>
      {!checkCode && (
      <div
        style={{
          background: C.warnBg,
          border: `1px solid ${C.warnB}`,
          borderRadius: 9,
          padding: "9px 12px",
          display: "flex",
          gap: 8,
          alignItems: "flex-start",
          marginTop: 18,
        }}
      >
        <i
          className="ti ti-bulb"
          style={{ fontSize: 14, color: C.warn, flexShrink: 0, marginTop: 1 }}
        />
        <div style={{ fontSize: 10, color: "#92400E", lineHeight: 1.5 }}>
          <strong>Preview:</strong> Enter any six digit code to continue.
        </div>
      </div>
      )}
    </div>
  );
}
