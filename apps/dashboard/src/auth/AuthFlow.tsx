import { assetUrl } from "@/shared/lib/assetUrl";
import { useMemo, useState } from "react";
import { createAccount, findAccount, latestAccount, pendingJourney, type MemberAccount } from "@/shared/member/memberStore";
import { JourneyNotice } from "@/auth/components/JourneyNotice";
import LumioLogoDesktop from "@/assets/logo/LumioBrandPrimary.png";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";

import { HeroPanel } from "./components/HeroPanel";
import { ScreenLanding } from "./screens/ScreenLanding";
import { ScreenOTP } from "./screens/ScreenOTP";
import { ScreenSuccess } from "./screens/ScreenSuccess";
import { ScreenSocial } from "./screens/ScreenSocial";
import { ScreenRegister } from "./screens/ScreenRegister";
import { LoginMethod, OtpInfo, SocialProvider } from "@/auth/types";
import { applyUrl, isLive, loadLiveMember, sendCode, verifyCode } from "@/shared/member/liveApi";

interface AuthFlowProps {
  /** account is null for the sample dashboard. */
  onAuthenticated: (loginMethod: LoginMethod, account: MemberAccount | null) => void;
}

const initialScreen = (pending: ReturnType<typeof pendingJourney>) => {
  if (typeof window === "undefined" || isLive()) return "landing";
  const params = new URLSearchParams(window.location.search);
  if (params.get("signin") === "1") return "landing";
  if (params.get("signup") === "1") return "register";
  // A customer arriving from the application journey without an account goes straight to sign-up.
  return pending && !pending.account ? "register" : "landing";
};

export function AuthFlow({ onAuthenticated }: AuthFlowProps) {
  const { mode } = useViewport();
  const compact = mode !== "desktop";

  const pending = useMemo(() => pendingJourney(), []);
  const [screen, setScreen] = useState(() => initialScreen(pending));
  const [otpInfo, setOtpInfo] = useState<OtpInfo | null>(null);
  const [account, setAccount] = useState<MemberAccount | null>(null);
  const [created, setCreated] = useState(false);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("Email OTP");
  const [socialProvider, setSocialProvider] = useState<SocialProvider | null>(
    null,
  );

  const live = isLive();

  const handleOTP = (info: OtpInfo) => {
    if (live) {
      // The API sends the code; it answers the same way whether or not an account uses this address.
      void sendCode(info.dest).catch(() => undefined);
      setAccount(null);
      setOtpInfo(info);
      setLoginMethod(info.method === "email" ? "Email OTP" : "Phone OTP");
      setScreen("otp");
      return;
    }
    setAccount(info.register ? null : findAccount(info.dest));
    setOtpInfo(info);
    setLoginMethod(info.method === "email" ? "Email OTP" : "Phone OTP");
    setScreen("otp");
  };

  const handleSocial = (p: SocialProvider) => {
    // Demo single sign-on: uses the account for the application on this device, otherwise the last account used.
    const target = pending?.account ?? latestAccount();
    if (!target) {
      setScreen("register");
      return;
    }
    setAccount(target);
    setCreated(false);
    setSocialProvider(p);
    setLoginMethod(p === "google" ? "Google SSO" : "Microsoft SSO");
    setScreen("social");
    setTimeout(() => setScreen("success"), 2200);
  };

  const checkLiveCode = async (code: string): Promise<string | null> => {
    if (!otpInfo) return "Start again and enter your email or mobile.";
    try {
      await verifyCode(otpInfo.dest, code);
      const member = await loadLiveMember();
      if (!member) return "We couldn't open your account. Try again.";
      setAccount(member);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "That code didn't work. Try again.";
    }
  };

  // Live: accounts are created at the end of an application, so "Create an account" starts one.
  const register = () => (live ? window.location.assign(applyUrl()) : setScreen("register"));

  const verified = () => {
    if (otpInfo?.register) {
      setAccount(createAccount(otpInfo.register));
      setCreated(true);
    }
    setScreen("success");
  };

  const hasApplication = Boolean(pending) && (created || (account && pending?.account?.memberId === account.memberId));
  const checks = [
    { icon: "ti-user-check", label: created ? "Email verified, account created" : "Identity confirmed" },
    { icon: "ti-shield-check", label: `Signed in via ${loginMethod}` },
    hasApplication ? { icon: "ti-file-check", label: "Your application is in your dashboard" } : { icon: "ti-lock", label: "Secure sign in" },
  ];

  return (
    <div
      style={{
        display: "flex",
        height: compact ? "100svh" : "100dvh",
        minHeight: compact ? "100svh" : "100dvh",
        background: compact ? "#fff" : C.bg,
        fontFamily: "'Inter',sans-serif",
        fontSize: 12,
        justifyContent: compact ? "center" : "stretch",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: compact ? "100%" : 420,
          maxWidth: compact ? 430 : "none",
          height: "100%",
          maxHeight: "100%",
          flexShrink: 0,
          background: "#fff",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          borderRight: compact ? "none" : `1px solid ${C.border}`,
          padding: compact ? "20px 22px" : "32px 36px",
          overflow: "hidden",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: "100%",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            marginTop: compact ? 4 : 10,
            marginBottom: compact ? 4 : 10,
            position: "relative",
            zIndex: 1,
          }}
        >
          <img
            src={assetUrl(LumioLogoDesktop)}
            alt="Lumio"
            style={{
              height: compact ? 86 : 92,
              width: "auto",
              display: "block",
              position: "relative",
              zIndex: 2,
            }}
          />
        </div>

        {screen === "landing" && (
          <ScreenLanding
            onOTP={handleOTP}
            onSocial={live ? undefined : handleSocial}
            onRegister={register}
            initialEmail={pending?.account?.email ?? ""}
            notice={pending?.account ? <JourneyNotice title="Welcome back" text="Sign in to see the application you just worked on. We'll add your latest answers to your dashboard." /> : null}
            validate={live ? undefined : (method, value) => findAccount(value) ? null : method === "email"
              ? "No Lumio account uses this email. Check it, or create an account."
              : "No Lumio account uses this mobile number. Check it, or create an account."}
            onSample={live ? undefined : () => onAuthenticated("Email OTP", null)}
          />
        )}

        {screen === "otp" && (
          <ScreenOTP
            otpInfo={otpInfo}
            onSuccess={verified}
            onBack={() => setScreen("landing")}
            checkCode={live ? checkLiveCode : undefined}
            resendCode={live && otpInfo ? () => sendCode(otpInfo.dest).then(() => undefined) : undefined}
          />
        )}

        {screen === "success" && (
          <ScreenSuccess
            loginMethod={loginMethod}
            checks={checks}
            onEnter={() => onAuthenticated(loginMethod, account)}
          />
        )}

        {screen === "social" && socialProvider && (
          <ScreenSocial
            provider={socialProvider}
            onBack={() => setScreen("landing")}
          />
        )}

        {screen === "register" && !live && (
          <ScreenRegister
            onOTP={(info: OtpInfo) => {
              setLoginMethod("Email OTP");
              setAccount(null);
              setOtpInfo(info);
              setScreen("otp");
            }}
            onBack={() => setScreen("landing")}
            initial={pending && !pending.account ? pending.contact : undefined}
            notice={pending && !pending.account ? <JourneyNotice title="Your application is saved" text="Create your account to see your application, profile and finances in your dashboard. We've filled in the details you gave us." /> : null}
            validate={(details) => findAccount(details.email) || findAccount(details.mobile)
              ? "You already have a Lumio account with this email or mobile. Sign in instead."
              : null}
          />
        )}
      </div>

      {!compact && <HeroPanel />}
    </div>
  );
}
