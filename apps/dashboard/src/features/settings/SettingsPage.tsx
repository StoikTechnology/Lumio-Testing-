import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { useViewport } from "@/shared/hooks/useViewport";
import { Row } from "@/shared/ui/Row";
import { Card } from "@/shared/ui/Card";
import { Toggle } from "@/shared/ui/Toggle";
import { NotificationItem, SectionCardProps, SRProps, ToggleKey } from "@/features/settings/types";
import { IBox } from "@/shared/ui/IBox";
import { SL } from "@/shared/ui/SL";

export default function SettingsPage() {
  const [togs, setTogs] = useState<Record<ToggleKey, boolean>>({
    email: true,
    sms: true,
    debit: true,
    marketing: false,
  });
  const tog = (k: ToggleKey) => setTogs((t) => ({ ...t, [k]: !t[k] }));
  const { isMobile } = useViewport();

  const SR = ({ item, right, danger = false }: SRProps) => (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        padding: isMobile ? "12px 0" : "9px 0",
        borderBottom: `1px solid ${C.border}`,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          minWidth: 0,
          flex: 1,
        }}
      >
        <IBox
          icon={item.i}
          color={item.ic}
          bg={item.bg}
          sz={isMobile ? 32 : 28}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: isMobile ? 12 : 11,
              fontWeight: 700,
              color: danger ? C.dan : C.t1,
              lineHeight: 1.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {item.t}
          </div>
          <div
            style={{
              fontSize: isMobile ? 10.5 : 10,
              color: C.t3,
              marginTop: 3,
              lineHeight: 1.35,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: isMobile ? "normal" : "nowrap",
            }}
          >
            {item.v}
          </div>
        </div>
      </div>
      <div style={{ flexShrink: 0, display: "flex", alignItems: "center" }}>
        {right || (
          <i
            className="ti ti-chevron-right"
            style={{ fontSize: 14, color: danger ? C.dan : C.t4 }}
          />
        )}
      </div>
    </div>
  );

  const SectionCard = ({ title, children, accent }: SectionCardProps) => (
    <Card
      style={{
        marginBottom: 0,
        padding: isMobile ? "15px 16px" : "13px 15px",
        borderRadius: isMobile ? 18 : 14,
        boxShadow: isMobile ? "0 10px 24px rgba(91,33,182,.06)" : "none",
        border: `1px solid ${accent || C.border}`,
      }}
    >
      <SL style={{ marginBottom: isMobile ? 10 : 9 }}>{title}</SL>
      {children}
    </Card>
  );

  const accountItems = [
    {
      i: "ti-lock",
      ic: "#7C3AED",
      bg: "#F3E8FF",
      t: "Login methods",
      v: "Email, Google, Microsoft SSO",
    },
    {
      i: "ti-shield",
      ic: "#047857",
      bg: "#ECFDF5",
      t: "Two-factor authentication",
      v: "SMS enabled",
    },
    {
      i: "ti-key",
      ic: "#B45309",
      bg: "#FFFBEB",
      t: "Password",
      v: "Last updated 3 months ago",
    },
    {
      i: "ti-device-laptop",
      ic: "#2563EB",
      bg: "#EFF6FF",
      t: "Active sessions",
      v: "1 active · Chrome / macOS",
    },
  ];
  const notificationItems: NotificationItem[] = [
    {
      k: "email",
      i: "ti-mail",
      ic: "#7C3AED",
      bg: "#F3E8FF",
      t: "Email notifications",
      v: "Application updates",
    },
    {
      k: "sms",
      i: "ti-message",
      ic: "#2563EB",
      bg: "#EFF6FF",
      t: "SMS notifications",
      v: "Critical alerts only",
    },
    {
      k: "debit",
      i: "ti-bell",
      ic: "#B45309",
      bg: "#FFFBEB",
      t: "48hr debit reminders",
      v: "Next: Mon 9 Jun",
    },
    {
      k: "marketing",
      i: "ti-speakerphone",
      ic: "#047857",
      bg: "#ECFDF5",
      t: "Marketing & offers",
      v: "Personalised offers",
    },
  ];
  const privacyItems = [
    {
      i: "ti-eye",
      ic: "#7C3AED",
      bg: "#F3E8FF",
      t: "Data & privacy",
      v: "Manage consent & permissions",
    },
    {
      i: "ti-file-description",
      ic: "#2563EB",
      bg: "#EFF6FF",
      t: "Privacy policy",
      v: "Lumio Privacy Policy v2.4",
    },
    {
      i: "ti-download",
      ic: "#047857",
      bg: "#ECFDF5",
      t: "Download my data",
      v: "Export all Lumio data",
    },
    {
      i: "ti-trash",
      ic: "#B91C1C",
      bg: "#FEF2F2",
      t: "Delete account",
      v: "Permanently close account",
      danger: true,
    },
  ];

  const AccountSection = (
    <SectionCard title="Account & security">
      {accountItems.map((s) => (
        <SR key={s.t} item={s} />
      ))}
    </SectionCard>
  );

  const NotificationsSection = (
    <SectionCard title="Notifications">
      {notificationItems.map((s) => (
        <SR
          key={s.t}
          item={s}
          right={<Toggle on={togs[s.k]} onChange={() => tog(s.k)} />}
        />
      ))}
    </SectionCard>
  );

  const MemberSection = (
    <SectionCard title="Member profile">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "repeat(2,minmax(0,1fr))" : "1fr",
          gap: isMobile ? 8 : 0,
        }}
      >
        {[
          ["Member tier", "Gold", "ti-star"],
          ["Rewards points", "1,840 pts", "ti-gift"],
          ["Member since", "January 2023", "ti-calendar"],
          ["Referral code", "MOSES25", "ti-share"],
        ].map(([label, value, icon]) =>
          isMobile ? (
            <div
              key={label}
              style={{
                background: "#F9F7FF",
                border: `1px solid ${C.border}`,
                borderRadius: 12,
                padding: "10px 11px",
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 9,
                  color: C.t4,
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                  marginBottom: 5,
                }}
              >
                <i className={`ti ${icon}`} style={{ fontSize: 11 }} />
                {label}
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 800,
                  color: C.t1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {value}
              </div>
            </div>
          ) : (
            <Row key={label} label={label} value={value} icon={icon} />
          ),
        )}
      </div>
    </SectionCard>
  );

  const PrivacySection = (
    <SectionCard title="Privacy & data">
      {privacyItems.map((s) => (
        <SR key={s.t} item={s} danger={s.danger} />
      ))}
    </SectionCard>
  );

  if (isMobile) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          width: "100%",
          minWidth: 0,
        }}
      >
        {AccountSection}
        {NotificationsSection}
        {MemberSection}
        {PrivacySection}
      </div>
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(2,minmax(0,1fr))",
        gap: 18,
        alignItems: "start",
      }}
    >
      {AccountSection}
      {MemberSection}
      {NotificationsSection}
      {PrivacySection}
    </div>
  );
}
