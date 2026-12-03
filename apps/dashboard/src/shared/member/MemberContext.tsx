"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { MemberRecord } from "@/shared/member/memberData";

/**
 * The signed-in member's data. `member` is null in the sample dashboard (?preview=1 or "Explore a sample dashboard"),
 * where every page keeps its sample content.
 */
interface MemberContextValue {
  member: MemberRecord | null;
  justImported: boolean;
}

const MemberContext = createContext<MemberContextValue>({ member: null, justImported: false });

export function MemberProvider({ member, justImported = false, children }: MemberContextValue & { children: ReactNode }) {
  return <MemberContext.Provider value={{ member, justImported }}>{children}</MemberContext.Provider>;
}

export const useMember = () => useContext(MemberContext);

/** First name for greetings, falling back to the sample member in the sample dashboard. */
export function useFirstName(sample = "Moses") {
  const { member } = useMember();
  return member?.person.firstName || sample;
}

/**
 * A short note on pages that still show example content for a signed-in member (repayments, compliance, messages),
 * so nobody mistakes sample figures for their own.
 */
export function ExampleNotice({ children }: { children: ReactNode }) {
  const { member } = useMember();
  if (!member) return null;
  return (
    <div role="note" className="member-example-notice">
      <i className="ti ti-info-circle" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** Name, initials and member number for headers, falling back to the sample member. */
export function useMemberIdentity() {
  const { member } = useMember();
  if (!member) return { fullName: "Moses Okafor", firstName: "Moses", initials: "MO", memberId: "LUM-00847", tier: "Gold", tierLong: "Gold member", since: "Member since January 2023" };
  const since = new Date(member.createdAt).toLocaleDateString("en-AU", { month: "long", year: "numeric" });
  return {
    fullName: [member.person.firstName, member.person.lastName].filter(Boolean).join(" "),
    firstName: member.person.firstName,
    initials: member.person.initials,
    memberId: member.memberId,
    tier: "Member",
    tierLong: "Lumio member",
    since: `Member since ${since}`,
  };
}

/** Pages that keep example content for a signed-in member, and what will replace it. */
export const EXAMPLE_PAGES: Partial<Record<string, string>> = {
  "Loan Repayments": "This page shows an example. Your repayments, schedule and statements appear here once your loan settles.",
  "My Compliance": "This page shows an example. Your signed documents and identity records appear here as your application progresses.",
  Messaging: "These conversations are examples. Messages from your analyst, dealer and insurer appear here.",
  Notifications: "These notifications are examples. Updates about your application appear here.",
  "Anika Optimiser": "Anika's optimiser shows an example until you have an active loan to optimise.",
  "My Hub": "Learning, tools and rewards are shared with all members. Your rewards start once your loan settles.",
};

export function PageExampleNotice({ page }: { page: string }) {
  const text = EXAMPLE_PAGES[page];
  return text ? <ExampleNotice>{text}</ExampleNotice> : null;
}
