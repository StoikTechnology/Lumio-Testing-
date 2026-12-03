"use client";

import { useEffect, useState } from "react";
import { AuthFlow, DesktopDashboard, ViewportMode } from "../layouts/DesktopLayout";
import MobileDashboard from "../layouts/MobileLayout";
import { useViewport } from "@/shared/hooks/useViewport";
import type { LoginMethod } from "@/auth/types";
import { MemberProvider } from "@/shared/member/MemberContext";
import { currentSession, signIn, signOut, takeJourneySignup, type MemberAccount } from "@/shared/member/memberStore";
import type { MemberRecord } from "@/shared/member/memberData";
import { seedApplicationJourney, showSampleApplicationJourney } from "@/features/overview/applicationJourneyStore";
import { isLive, liveSignOut, loadLiveMember, takeHandoverToken } from "@/shared/member/liveApi";

interface DashboardProps {
  loginMethod: LoginMethod;
  sessionTime: string;
  onSignOut: () => void;
}

function Dashboard(props: DashboardProps) {
  const { mode } = useViewport();
  if (mode === "mobile") return <MobileDashboard {...props} mode={mode} />;
  return <DesktopDashboard {...props} viewportMode={mode as ViewportMode} />;
}

type ShellState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "member"; member: MemberRecord; method: LoginMethod; justImported: boolean }
  | { status: "sample"; method: LoginMethod };

const clock = (iso?: string) =>
  (iso ? new Date(iso) : new Date()).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" });

function AppShell() {
  const [shell, setShell] = useState<ShellState>({ status: "loading" });
  const [sessionTime, setSessionTime] = useState("--:--");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("preview") === "1") {
      showSampleApplicationJourney();
      setShell({ status: "sample", method: "Email OTP" });
      setSessionTime(clock());
      return;
    }
    if (isLive()) {
      // Live: a session from the journey's hand over (or from an earlier sign in in this tab) opens the account.
      if (!takeHandoverToken()) {
        setShell({ status: "signed-out" });
        return;
      }
      loadLiveMember()
        .then((account) => {
          if (!account) return setShell({ status: "signed-out" });
          const { record, updated } = signIn(account, "Email OTP");
          if (record.application) seedApplicationJourney(record.application);
          setShell({ status: "member", member: record, method: "Email OTP", justImported: updated });
          setSessionTime(clock());
        })
        .catch(() => setShell({ status: "signed-out" }));
      return;
    }
    // Stay signed in across reloads until the session ends or the member signs out.
    const session = currentSession();
    if (session) {
      if (session.record.application) seedApplicationJourney(session.record.application);
      setShell({ status: "member", member: session.record, method: session.method, justImported: false });
      setSessionTime(clock(session.signedInAt));
      return;
    }
    // Just verified in the journey's "Create account" step: open their new account straight away.
    const verified = takeJourneySignup();
    if (verified) {
      const { record, updated } = signIn(verified, "Email OTP");
      if (record.application) seedApplicationJourney(record.application);
      setShell({ status: "member", member: record, method: "Email OTP", justImported: updated });
      setSessionTime(clock());
      return;
    }
    setShell({ status: "signed-out" });
  }, []);

  const authenticated = (method: LoginMethod, account: MemberAccount | null) => {
    setSessionTime(clock());
    if (!account) {
      showSampleApplicationJourney();
      setShell({ status: "sample", method });
      return;
    }
    const { record, updated } = signIn(account, method);
    if (record.application) seedApplicationJourney(record.application);
    setShell({ status: "member", member: record, method, justImported: updated });
  };

  const signedOut = () => {
    if (isLive()) void liveSignOut();
    signOut();
    setShell({ status: "signed-out" });
  };

  if (shell.status === "loading") return null;
  if (shell.status === "signed-out") return <AuthFlow onAuthenticated={authenticated} />;
  return (
    <MemberProvider member={shell.status === "member" ? shell.member : null} justImported={shell.status === "member" && shell.justImported}>
      <Dashboard loginMethod={shell.method} sessionTime={sessionTime} onSignOut={signedOut} />
    </MemberProvider>
  );
}

export default AppShell;
