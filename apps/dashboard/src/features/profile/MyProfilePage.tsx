import { useState } from "react";
import { C } from "@/shared/constants/theme";
import { Card } from "@/shared/ui/Card";
import { SL } from "@/shared/ui/SL";
import { fmt } from "@/shared/lib/format";
import { Divider } from "@/shared/ui/Divider";
import { Row } from "@/shared/ui/Row";
import { EditButton } from "@/features/profile/components/EditButton";
import { Profile, ProfileSection } from "@/features/profile/types";
import { useMember, useMemberIdentity } from "@/shared/member/MemberContext";
import { estimateTax, type MemberRecord } from "@/shared/member/memberData";

const SAMPLE_PROFILE: Profile = {
  firstName: "Moses",
  lastName: "Okafor",
  dob: "14 Mar 1988",
  gender: "Male",
  residency: "Australian citizen",
  relationship: "Married",
  household: "Joint",
  dependants: "2",
  mobile: "0412 345 678",
  email: "m.okafor@email.com",
  address: "42 Harbour St",
  suburb: "Pyrmont",
  state: "NSW",
  postcode: "2009",
  livingSituation: "Owner with mortgage",
  durationYears: "4",
  durationMonths: "3",
  employer: "Accenture Australia",
  role: "Senior IT Consultant",
  empType: "Full-time PAYG",
  empStart: "May 2018",
  industry: "Technology",
  abn: "Verified",
  baseSalary: "145000",
  rentalIncome: "24000",
  otherIncome: "4800",
};

/** The member's profile as they entered it in the application journey. */
function memberProfile(member: MemberRecord): Profile {
  const p = member.person;
  return {
    firstName: p.firstName,
    lastName: p.lastName,
    dob: p.dob,
    gender: p.gender,
    residency: p.residency,
    relationship: p.relationship,
    household: p.household,
    dependants: String(p.dependants),
    mobile: p.mobile,
    email: p.email,
    address: p.address.line,
    suburb: p.address.suburb,
    state: p.address.state,
    postcode: p.address.postcode,
    livingSituation: p.livingSituation,
    durationYears: String(p.timeAtAddress.years),
    durationMonths: String(p.timeAtAddress.months),
    employer: p.employment.employer,
    role: p.employment.role,
    empType: p.employment.type,
    empStart: p.employment.start,
    industry: member.business?.industry ?? "",
    abn: member.business?.abn ? `ABN ${member.business.abn}` : "Not applicable",
    baseSalary: String(Math.round(member.income.baseSalary)),
    rentalIncome: String(Math.round(member.income.rental)),
    otherIncome: String(Math.round(member.income.other)),
  };
}

interface InputProps {
  label: string;
  field: keyof Profile;
  type?: string;
  half?: boolean;
}

interface SelectProps {
  label: string;
  field: keyof Profile;
  opts: string[];
  half?: boolean;
}

export default function MyProfilePage({ viewportMode = "desktop" } = {}) {
  const isCompact = viewportMode !== "desktop";
  const isMobile = viewportMode === "mobile";
  const [editSection, setEditSection] = useState<ProfileSection | null>(null); // "personal"|"contact"|"employment"|"income"|null
  const [saved, setSaved] = useState<ProfileSection | null>(null);
  const { member } = useMember();
  const identity = useMemberIdentity();
  const [profile, setProfile] = useState<Profile>(() => (member ? memberProfile(member) : SAMPLE_PROFILE));
  const grossIncomeTotal = Number(profile.baseSalary || 0) + Number(profile.rentalIncome || 0) + Number(profile.otherIncome || 0);
  // Resident tax and Medicare levy, the same estimate Financial Position uses.
  const taxEstimate = estimateTax(grossIncomeTotal);
  const ageFrom = (dob: string) => {
    const born = new Date(dob);
    if (Number.isNaN(born.getTime())) return null;
    const now = new Date();
    return now.getFullYear() - born.getFullYear() - (now < new Date(now.getFullYear(), born.getMonth(), born.getDate()) ? 1 : 0);
  };
  const durationFrom = (start: string) => {
    const from = new Date(`1 ${start}`);
    if (Number.isNaN(from.getTime())) return null;
    const months = (new Date().getFullYear() - from.getFullYear()) * 12 + new Date().getMonth() - from.getMonth();
    return `${Math.floor(months / 12)} years ${months % 12} month${months % 12 === 1 ? "" : "s"}`;
  };
  const update = (k: keyof Profile, v: string) =>
    setProfile((p) => ({ ...p, [k]: v }));

  const saveSection = () => {
    setSaved(editSection);
    setEditSection(null);
    setTimeout(() => setSaved(null), 3000);
  };

  const FInput = ({ label, field, type = "text", half }: InputProps) => (
    <div
      style={{
        marginBottom: 10,
        flex: half && !isMobile ? "0 0 calc(50% - 5px)" : "1 1 100%",
      }}
    >
      <label
        style={{
          display: "block",
          fontSize: 9,
          fontWeight: 700,
          color: C.t4,
          textTransform: "uppercase",
          letterSpacing: ".07em",
          marginBottom: 4,
        }}
      >
        {label}
      </label>
      <input
        type={type}
        value={profile[field] || ""}
        onChange={(e) => update(field, e.target.value)}
        style={{
          width: "100%",
          background: C.bg,
          border: `1.5px solid ${C.lv2}`,
          borderRadius: 9,
          padding: "8px 11px",
          fontSize: 12,
          color: C.t1,
          fontFamily: "inherit",
          outline: "none",
          transition: "box-shadow .15s",
        }}
        onFocus={(e) => (e.target.style.boxShadow = `0 0 0 3px ${C.lvL}`)}
        onBlur={(e) => (e.target.style.boxShadow = "none")}
      />
    </div>
  );

  const FSelect = ({ label, field, opts, half }: SelectProps) => (
    <div
      style={{
        marginBottom: 10,
        flex: half && !isMobile ? "0 0 calc(50% - 5px)" : "1 1 100%",
      }}
    >
      <label
        style={{
          display: "block",
          fontSize: 9,
          fontWeight: 700,
          color: C.t4,
          textTransform: "uppercase",
          letterSpacing: ".07em",
          marginBottom: 4,
        }}
      >
        {label}
      </label>
      <select
        value={profile[field] || ""}
        onChange={(e) => update(field, e.target.value)}
        style={{
          width: "100%",
          background: C.bg,
          border: `1.5px solid ${C.lv2}`,
          borderRadius: 9,
          padding: "8px 11px",
          fontSize: 12,
          color: C.t1,
          fontFamily: "inherit",
          outline: "none",
        }}
      >
        {(profile[field] && !opts.includes(profile[field]) ? [profile[field], ...opts] : opts).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );

  const SaveBar = () => (
    <div
      style={{
        display: "flex",
        gap: 8,
        marginTop: 12,
        paddingTop: 12,
        borderTop: `1px solid ${C.border}`,
      }}
    >
      <button
        onClick={() => setEditSection(null)}
        style={{
          flex: 1,
          padding: "8px",
          borderRadius: 9,
          background: "#fff",
          border: `1.5px solid ${C.border2}`,
          color: C.t3,
          fontSize: 11,
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        Cancel
      </button>
      <button
        onClick={saveSection}
        style={{
          flex: 2,
          padding: "8px",
          borderRadius: 9,
          background: "linear-gradient(135deg,#7C3AED,#2563EB)",
          border: "none",
          color: "#fff",
          fontSize: 11,
          fontWeight: 700,
          cursor: "pointer",
          fontFamily: "inherit",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
        }}
      >
        <i className="ti ti-device-floppy" style={{ fontSize: 13 }} />
        Save changes
      </button>
    </div>
  );

  return (
    <div>
      {/* ── Profile hero banner ─────────────────────────────────────── */}
      <div
        style={{
          background:
            "linear-gradient(135deg,#0A0F2C,#2563EB 50%,#7C3AED 85%,#7C3AED)",
          borderRadius: isCompact ? 18 : 20,
          padding: isMobile ? "20px 18px" : "24px 26px",
          marginBottom: 16,
          position: "relative",
          overflow: "hidden",
          boxShadow: "0 8px 32px rgba(91,33,182,.28)",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -60,
            right: -60,
            width: 240,
            height: 240,
            borderRadius: "50%",
            background:
              "radial-gradient(circle,rgba(167,139,250,.22),transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: -40,
            left: -20,
            width: 180,
            height: 180,
            borderRadius: "50%",
            background:
              "radial-gradient(circle,rgba(91,33,182,.3),transparent 70%)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "relative",
            display: "flex",
            gap: isMobile ? 14 : 18,
            alignItems: isMobile ? "flex-start" : "center",
            flexDirection: isMobile ? "column" : "row",
            minWidth: 0,
          }}
        >
          {/* Avatar */}
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: "50%",
                background:
                  "linear-gradient(135deg,rgba(255,255,255,.25),rgba(167,139,250,.4))",
                border: "2.5px solid rgba(255,255,255,.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                fontWeight: 700,
                color: "#fff",
                fontFamily: "'Sora',sans-serif",
                backdropFilter: "blur(8px)",
                boxShadow: "0 6px 20px rgba(0,0,0,.25)",
              }}
            >
              {identity.initials}
            </div>
            <button
              style={{
                position: "absolute",
                bottom: 0,
                right: 0,
                width: 22,
                height: 22,
                borderRadius: "50%",
                background: "linear-gradient(135deg,#7C3AED,#A855F7)",
                border: "2px solid #fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <i
                className="ti ti-camera"
                style={{ fontSize: 10, color: "#fff" }}
              />
            </button>
          </div>
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: isMobile ? 26 : 22,
                fontWeight: 700,
                color: "#fff",
                letterSpacing: "-.3px",
                marginBottom: 3,
              }}
            >
              {profile.firstName} {profile.lastName}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "rgba(196,181,253,.75)",
                marginBottom: 8,
              }}
            >
              {identity.memberId} · {identity.since}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(member
                ? [
                    ...(profile.residency ? [{ label: profile.residency, v: "pg" }] : []),
                    { label: "Lumio member", v: "warn" },
                    ...(profile.empType ? [{ label: profile.empType, v: "info" }] : []),
                  ]
                : [
                    { label: "Australian citizen", v: "pg" },
                    {
                      label: "Gold member ✦",
                      v: "warn",
                    },
                    { label: "PAYG employed", v: "info" },
                  ]
              ).map((p) => {
                const col =
                  p.v === "pg"
                    ? "rgba(16,185,129,.2)"
                    : p.v === "warn"
                      ? "rgba(245,158,11,.2)"
                      : "rgba(59,130,246,.2)";
                const tc =
                  p.v === "pg"
                    ? "#6EE7B7"
                    : p.v === "warn"
                      ? "#FCD34D"
                      : "#93C5FD";
                const bc =
                  p.v === "pg"
                    ? "rgba(16,185,129,.4)"
                    : p.v === "warn"
                      ? "rgba(245,158,11,.4)"
                      : "rgba(59,130,246,.4)";
                return (
                  <span
                    key={p.label}
                    style={{
                      background: col,
                      border: `1px solid ${bc}`,
                      color: tc,
                      fontSize: 9,
                      fontWeight: 700,
                      padding: "3px 10px",
                      borderRadius: 20,
                    }}
                  >
                    {p.label}
                  </span>
                );
              })}
            </div>
          </div>
          <div
            style={{
              textAlign: isMobile ? "left" : "right",
              flexShrink: 0,
              alignSelf: isMobile ? "stretch" : "auto",
            }}
          >
            <div
              style={{
                fontSize: 9,
                color: "rgba(196,181,253,.6)",
                marginBottom: 3,
              }}
            >
              {member ? "Profile" : "Compliance score"}
            </div>
            <div
              style={{
                fontFamily: "'Sora',sans-serif",
                fontSize: member ? 16 : 32,
                fontWeight: 700,
                color: "#fff",
                lineHeight: member ? 1.3 : 1,
              }}
            >
              {member ? "From your application" : "100%"}
            </div>
            <div
              style={{
                fontSize: 9,
                color: "#6EE7B7",
                marginTop: 3,
                display: "flex",
                alignItems: "center",
                gap: 3,
                justifyContent: "flex-end",
              }}
            >
              <i className={`ti ${member ? "ti-clock" : "ti-shield-check"}`} style={{ fontSize: 9 }} />
              {member ? "Identity check pending" : "Fully verified"}
            </div>
          </div>
        </div>
      </div>

      {/* ── Save success toast ──────────────────────────────────────── */}
      {saved && (
        <div
          style={{
            background: C.sucBg,
            border: `1px solid ${C.sucB}`,
            borderRadius: 10,
            padding: "9px 14px",
            marginBottom: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            animation: "fadeIn .3s",
          }}
        >
          <i
            className="ti ti-circle-check"
            style={{ fontSize: 16, color: C.suc }}
          />
          <span style={{ fontSize: 11, fontWeight: 600, color: C.suc }}>
            Changes saved successfully
          </span>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1fr) minmax(0,1fr)",
          gap: 12,
        }}
      >
        {/* ── Personal details ─────────────────────────────────────── */}
        <div
          style={{
            background: "#fff",
            border: `1.5px solid ${editSection === "personal" ? C.lv2 : C.border}`,
            borderRadius: 16,
            padding: isMobile ? "14px 16px" : "16px 18px",
            minWidth: 0,
            boxSizing: "border-box",
            boxShadow:
              editSection === "personal"
                ? "0 4px 20px rgba(91,33,182,.1)"
                : "0 2px 8px rgba(91,33,182,.05)",
            transition: "all .2s",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: C.lvL,
                  border: `1px solid ${C.lv2}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i
                  className="ti ti-user"
                  style={{ fontSize: 14, color: C.rp }}
                />
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.t1,
                }}
              >
                Personal details
              </div>
            </div>
            <EditButton
              section="personal"
              editSection={editSection}
              setEditSection={setEditSection}
            />
          </div>
          {editSection === "personal" ? (
            <div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FInput label="First name" field="firstName" half />
                <FInput label="Last name" field="lastName" half />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FInput label="Date of birth" field="dob" half />
                <FSelect
                  label="Gender"
                  field="gender"
                  opts={["Male", "Female", "Non-binary", "Prefer not to say"]}
                  half
                />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FSelect
                  label="Residency status"
                  field="residency"
                  opts={[
                    "Australian citizen",
                    "Permanent resident",
                    "Temporary visa",
                  ]}
                  half
                />
                <FSelect
                  label="Relationship status"
                  field="relationship"
                  opts={[
                    "Single",
                    "Married",
                    "De facto",
                    "Divorced",
                    "Widowed",
                  ]}
                  half
                />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FSelect
                  label="Household type"
                  field="household"
                  opts={["Individual", "Joint", "Family"]}
                  half
                />
                <FSelect
                  label="Dependants"
                  field="dependants"
                  opts={["0", "1", "2", "3", "4", "5+"]}
                  half
                />
              </div>
              <SaveBar />
            </div>
          ) : (
            <div>
              {[
                [
                  "Full name",
                  `${profile.firstName} ${profile.lastName}`,
                  "ti-user",
                ],
                ["Date of birth", member ? (profile.dob ? `${profile.dob}${ageFrom(profile.dob) != null ? ` (Age ${ageFrom(profile.dob)})` : ""}` : "Not provided") : `${profile.dob} (Age 37)`, "ti-calendar"],
                ["Gender", profile.gender || "Not provided", "ti-gender-male"],
                ["Residency", profile.residency, "ti-flag"],
                ["Relationship", profile.relationship, "ti-heart"],
                ["Household", profile.household, "ti-home"],
                [
                  "Dependants",
                  `${profile.dependants} ${profile.dependants === "1" ? "child" : "children"}`,
                  "ti-users",
                ],
              ].map(([l, v, ic]) => (
                <Row key={l} label={l} value={v} icon={ic} />
              ))}
            </div>
          )}
        </div>

        {/* ── Contact & Address ────────────────────────────────────── */}
        <div
          style={{
            background: "#fff",
            border: `1.5px solid ${editSection === "contact" ? C.lv2 : C.border}`,
            borderRadius: 16,
            padding: isMobile ? "14px 16px" : "16px 18px",
            minWidth: 0,
            boxSizing: "border-box",
            boxShadow:
              editSection === "contact"
                ? "0 4px 20px rgba(91,33,182,.1)"
                : "0 2px 8px rgba(91,33,182,.05)",
            transition: "all .2s",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: C.infBg,
                  border: `1px solid ${C.infB}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i
                  className="ti ti-mail"
                  style={{ fontSize: 14, color: C.inf }}
                />
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.t1,
                }}
              >
                Contact & address
              </div>
            </div>
            <EditButton
              section="contact"
              editSection={editSection}
              setEditSection={setEditSection}
            />
          </div>
          {editSection === "contact" ? (
            <div>
              <FInput label="Mobile number" field="mobile" type="tel" />
              <FInput label="Email address" field="email" type="email" />
              <div
                style={{ height: 1, background: C.border, margin: "8px 0" }}
              />
              <FInput label="Street address" field="address" />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FInput label="Suburb" field="suburb" half />
                <FSelect
                  label="State"
                  field="state"
                  opts={["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"]}
                  half
                />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FInput label="Postcode" field="postcode" half />
                <FSelect
                  label="Living situation"
                  field="livingSituation"
                  opts={[
                    "Owner with mortgage",
                    "Owner outright",
                    "Renting",
                    "Living with family",
                    "Other",
                  ]}
                  half
                />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FSelect
                  label="Duration (years)"
                  field="durationYears"
                  opts={[
                    "0",
                    "1",
                    "2",
                    "3",
                    "4",
                    "5",
                    "6",
                    "7",
                    "8",
                    "9",
                    "10+",
                  ]}
                  half
                />
                <FSelect
                  label="Duration (months)"
                  field="durationMonths"
                  opts={[
                    "0",
                    "1",
                    "2",
                    "3",
                    "4",
                    "5",
                    "6",
                    "7",
                    "8",
                    "9",
                    "10",
                    "11",
                  ]}
                  half
                />
              </div>
              <SaveBar />
            </div>
          ) : (
            <div>
              {[
                ["Mobile", profile.mobile, "ti-phone"],
                ["Email", profile.email, "ti-mail"],
              ].map(([l, v, ic]) => (
                <Row key={l} label={l} value={v} icon={ic} />
              ))}
              <Divider />
              <div
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  color: C.t4,
                  textTransform: "uppercase",
                  letterSpacing: ".07em",
                  margin: "8px 0 5px",
                }}
              >
                Residential address
              </div>
              {[
                [
                  "Address",
                  `${profile.address}, ${profile.suburb} ${profile.state} ${profile.postcode}`,
                  "ti-map-pin",
                ],
                ["Living situation", profile.livingSituation, "ti-building"],
                [
                  "Duration",
                  `${profile.durationYears}y ${profile.durationMonths}m`,
                  "ti-clock",
                ],
              ].map(([l, v, ic]) => (
                <Row key={l} label={l} value={v} icon={ic} />
              ))}
            </div>
          )}
        </div>

        {/* ── Employment ───────────────────────────────────────────── */}
        <div
          style={{
            background: "#fff",
            border: `1.5px solid ${editSection === "employment" ? C.lv2 : C.border}`,
            borderRadius: 16,
            padding: isMobile ? "14px 16px" : "16px 18px",
            minWidth: 0,
            boxSizing: "border-box",
            boxShadow:
              editSection === "employment"
                ? "0 4px 20px rgba(91,33,182,.1)"
                : "0 2px 8px rgba(91,33,182,.05)",
            transition: "all .2s",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: C.warnBg,
                  border: `1px solid ${C.warnB}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i
                  className="ti ti-briefcase"
                  style={{ fontSize: 14, color: C.warn }}
                />
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.t1,
                }}
              >
                Employment
              </div>
            </div>
            <EditButton
              section="employment"
              editSection={editSection}
              setEditSection={setEditSection}
            />
          </div>
          {editSection === "employment" ? (
            <div>
              <FInput label="Employer name" field="employer" />
              <FInput label="Role / position" field="role" />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FSelect
                  label="Employment type"
                  field="empType"
                  opts={[
                    "Full-time PAYG",
                    "Part-time PAYG",
                    "Casual",
                    "Self-employed",
                    "Contractor",
                  ]}
                  half
                />
                <FInput label="Start date" field="empStart" half />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <FSelect
                  label="Industry"
                  field="industry"
                  opts={[
                    "Technology",
                    "Finance",
                    "Healthcare",
                    "Education",
                    "Construction",
                    "Retail",
                    "Government",
                    "Other",
                  ]}
                  half
                />
                <FSelect
                  label="ABN verified"
                  field="abn"
                  opts={["Verified", "Pending verification", "No"]}
                  half
                />
              </div>
              <SaveBar />
            </div>
          ) : (
            <div>
              {[
                ["Employer", profile.employer, "ti-building-skyscraper"],
                ["Role", profile.role, "ti-briefcase"],
                ["Type", profile.empType, "ti-id-badge-2"],
                ["Start date", profile.empStart, "ti-calendar"],
                ["Duration", member ? durationFrom(profile.empStart) ?? "Not provided" : "6 years 1 month", "ti-clock"],
                ["Industry", profile.industry, "ti-cpu"],
                ["ABN", profile.abn, "ti-certificate"],
              ].map(([l, v, ic]) => (
                <Row key={l} label={l} value={v} icon={ic} />
              ))}
            </div>
          )}
        </div>

        {/* ── Income ───────────────────────────────────────────────── */}
        <div
          style={{
            background: "#fff",
            border: `1.5px solid ${editSection === "income" ? C.lv2 : C.border}`,
            borderRadius: 16,
            padding: isMobile ? "14px 16px" : "16px 18px",
            minWidth: 0,
            boxSizing: "border-box",
            boxShadow:
              editSection === "income"
                ? "0 4px 20px rgba(91,33,182,.1)"
                : "0 2px 8px rgba(91,33,182,.05)",
            transition: "all .2s",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  background: C.sucBg,
                  border: `1px solid ${C.sucB}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <i
                  className="ti ti-cash"
                  style={{ fontSize: 14, color: C.suc }}
                />
              </div>
              <div
                style={{
                  fontFamily: "'Sora',sans-serif",
                  fontSize: 13,
                  fontWeight: 700,
                  color: C.t1,
                }}
              >
                Income
              </div>
            </div>
            <EditButton
              section="income"
              editSection={editSection}
              setEditSection={setEditSection}
            />
          </div>
          {editSection === "income" ? (
            <div>
              <FInput
                label="Base salary (gross p.a.)"
                field="baseSalary"
                type="number"
              />
              <FInput
                label="Rental income (gross p.a.)"
                field="rentalIncome"
                type="number"
              />
              <FInput
                label="Other income (p.a.)"
                field="otherIncome"
                type="number"
              />
              <div
                style={{
                  background: C.lvL,
                  border: `1px solid ${C.lv2}`,
                  borderRadius: 9,
                  padding: "10px 12px",
                  marginTop: 4,
                }}
              >
                <div style={{ fontSize: 9, color: C.t4, marginBottom: 3 }}>
                  Calculated totals (read only)
                </div>
                {[
                  [
                    "Total gross",
                    fmt(
                      Number(profile.baseSalary || 0) +
                        Number(profile.rentalIncome || 0) +
                        Number(profile.otherIncome || 0),
                    ),
                  ],
                  [
                    "Est. tax",
                    fmt(
                      taxEstimate,
                    ),
                  ],
                  [
                    "Est. net",
                    fmt(
                      (grossIncomeTotal - taxEstimate),
                    ),
                  ],
                ].map(([l, v]) => (
                  <div
                    key={l}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "3px 0",
                    }}
                  >
                    <span style={{ fontSize: 10, color: C.t3 }}>{l}</span>
                    <span
                      style={{ fontSize: 10, fontWeight: 700, color: C.rp }}
                    >
                      {v}
                    </span>
                  </div>
                ))}
              </div>
              <SaveBar />
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2,minmax(0,1fr))",
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                <div
                  style={{
                    background: C.sucBg,
                    border: `1px solid ${C.sucB}`,
                    borderRadius: 10,
                    padding: "10px 12px",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 8, color: C.t4, marginBottom: 3 }}>
                    Base salary
                  </div>
                  <div
                    style={{
                      fontFamily: "'Sora',sans-serif",
                      fontSize: 16,
                      fontWeight: 700,
                      color: C.suc,
                    }}
                  >
                    {fmt(Number(profile.baseSalary))}
                  </div>
                </div>
                <div
                  style={{
                    background: C.lvL,
                    border: `1px solid ${C.lv2}`,
                    borderRadius: 10,
                    padding: "10px 12px",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 8, color: C.t4, marginBottom: 3 }}>
                    Other income
                  </div>
                  <div
                    style={{
                      fontFamily: "'Sora',sans-serif",
                      fontSize: 16,
                      fontWeight: 700,
                      color: C.rp,
                    }}
                  >
                    {fmt(
                      Number(profile.rentalIncome) +
                        Number(profile.otherIncome),
                    )}
                  </div>
                </div>
              </div>
              {[
                [
                  "Total gross",
                  fmt(
                    Number(profile.baseSalary) +
                      Number(profile.rentalIncome) +
                      Number(profile.otherIncome),
                  ),
                  "ti-cash",
                  "ac",
                ],
                [
                  "Est. tax payable",
                  fmt(
                    taxEstimate,
                  ),
                  "r",
                  "r",
                ],
                [
                  "Est. net income",
                  fmt(
                    (grossIncomeTotal - taxEstimate),
                  ),
                  "g",
                  "g",
                ],
                [
                  "Monthly take-home",
                  fmt(
                    Math.round((grossIncomeTotal - taxEstimate) / 12),
                  ),
                  "ti-calendar-repeat",
                  "g",
                ],
              ].map(([l, v, ic, vc]) => (
                <Row
                  key={l}
                  label={l}
                  value={v}
                  icon={ic}
                  vc={{ ac: C.rp, r: C.dan, g: C.suc }[vc] || C.t1}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Assets & Liabilities ─────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1fr) minmax(0,1fr)",
          gap: 12,
          marginTop: 12,
        }}
      >
        <Card>
          <SL>Assets</SL>
          {member ? (
            member.assets.rows.length ? member.assets.rows.map((row, index) => (
              <Row key={`${row.label}-${index}`} label={row.label} value={fmt(row.value)} icon={row.kind === "realestate" ? "ti-home" : row.kind === "vehicles" ? "ti-car" : row.kind === "super" ? "ti-building-bank" : row.kind === "investments" ? "ti-chart-bar" : "ti-piggy-bank"} />
            )) : <Row label="No assets entered" value="$0" icon="ti-piggy-bank" />
          ) : <>
          <Row label="Primary residence" value="$920,000" icon="ti-home" />
          <Row
            label="Investment property"
            value="$480,000"
            icon="ti-building"
          />
          <Row label="Hilux SR5" value="$52,000" icon="ti-car" />
          <Row label="Honda CR-V" value="$28,000" icon="ti-car" />
          <Row label="Savings" value="$45,000" icon="ti-piggy-bank" />
          <Row label="Shares / funds" value="$23,000" icon="ti-chart-bar" />
          </>}
          <Divider />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "4px 0",
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: C.t2 }}>
              Total assets
            </span>
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: C.rp,
                fontFamily: "'Sora',sans-serif",
              }}
            >
              {member ? fmt(member.assets.total) : "$1,548,000"}
            </span>
          </div>
        </Card>
        <Card>
          <SL>Liabilities</SL>
          {member ? (
            member.liabilities.rows.length ? member.liabilities.rows.map((row, index) => (
              <Row key={`${row.label}-${index}`} label={row.label + (row.detail ? ` · ${row.detail}` : "")} value={fmt(row.value)} icon={/card/i.test(row.label) ? "ti-credit-card" : /car|vehicle/i.test(row.label) ? "ti-car" : /mortgage|home/i.test(row.label) ? "ti-home-dollar" : "ti-cash"} />
            )) : <Row label="No debts entered" value="$0" icon="ti-check" vc={C.suc} />
          ) : <>
          <Row
            label="Home mortgage, CBA"
            value="$610,000"
            icon="ti-home-dollar"
          />
          <Row
            label="Investment mortgage, CBA"
            value="$320,000"
            icon="ti-home-dollar"
          />
          <Row label="Vehicle loan, Pepper Money" value="$52,000" icon="ti-car" />
          <Row
            label="Credit card, ANZ"
            value="$18,000"
            icon="ti-credit-card"
          />
          <Row
            label="Personal loan"
            value="$0 (settled)"
            icon="ti-check"
            vc={C.suc}
          />
          <Row label="HECS debt" value="$0" icon="ti-school" vc={C.suc} />
          </>}
          <Divider />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "4px 0",
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: C.t2 }}>
              Total liabilities
            </span>
            <span
              style={{
                fontSize: 14,
                fontWeight: 700,
                color: C.dan,
                fontFamily: "'Sora',sans-serif",
              }}
            >
              {member ? fmt(member.liabilities.total) : "$1,000,000"}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
