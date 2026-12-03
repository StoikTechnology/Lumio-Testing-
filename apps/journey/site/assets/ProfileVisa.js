import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";

const { jsx, jsxs } = jsxRuntime();
const visaClasses = {
  482: "Skills in Demand (formerly Temporary Skill Shortage)",
  494: "Skilled Employer Sponsored Regional (Provisional)",
  491: "Skilled Work Regional (Provisional)",
  485: "Temporary Graduate",
  500: "Student",
  820: "Partner (Temporary, onshore)",
  309: "Partner (Provisional, offshore)",
  "010": "Bridging Visa A",
  "020": "Bridging Visa B",
  "030": "Bridging Visa C",
  "040": "Bridging Visa D",
  "041": "Bridging Visa D",
  "050": "Bridging Visa E",
  "051": "Bridging Visa E",
};

function dateInputValue(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
}

export function ProfileVisa({ profile, update }) {
  const subclass = profile.visaSubclass ?? "";
  const visaClass = visaClasses[subclass];
  return jsxs("div", {
    className: "profile-visa",
    children: [
      jsx("h3", { children: "Visa details" }),
      jsxs("div", {
        className: "visa-fields",
        children: [
          jsxs("label", { className: "fld", children: [
            jsx("span", { className: "fl", children: "Visa subclass *" }),
            jsx("input", {
              id: "profile-visa-subclass", className: "inp", list: "profile-visa-options",
              inputMode: "numeric", maxLength: 3, required: true, pattern: "[0-9]{3}",
              placeholder: "e.g. 482", value: subclass,
              onChange: event => update({ visaSubclass: event.target.value.replace(/[^0-9]/g, "").slice(0, 3) }),
            }),
            jsx("datalist", { id: "profile-visa-options", children: Object.entries(visaClasses).map(([code, label]) => jsx("option", { value: code, label }, code)) }),
          ] }),
          jsxs("label", { className: "fld", children: [
            jsx("span", { className: "fl", children: "Visa expiry date *" }),
            jsx("input", {
              id: "profile-visa-expiry", className: "inp", type: "date", required: true,
              value: dateInputValue(profile.visaExpiry),
              onChange: event => {
                const date = event.target.value;
                update({ visaExpiry: date ? new Date(date + "T00:00:00") : null });
              },
            }),
          ] }),
          jsxs("label", { className: "fld", children: [
            jsx("span", { className: "fl", children: "Work rights" }),
            jsx("select", {
              className: "sel", value: profile.visaWorkRights ?? "",
              onChange: event => update({ visaWorkRights: event.target.value }),
              children: ["", "Full work rights", "Limited work rights", "No work rights"].map(value => jsx("option", { value, children: value || "Choose work rights" }, value)),
            }),
          ] }),
        ],
      }),
      jsx("output", { className: "visa-class-label", htmlFor: "profile-visa-subclass", children:
        visaClass || (subclass.length === 3 ? "Other visa · check your grant notice" : "")
      }),
      jsxs("details", { className: "visa-help", children: [
        jsxs("summary", { children: [jsx(AnikaAvatar, { size: 20 }), "Anika · Visa and loan timing"] }),
        jsx("p", { children: "Use the subclass and expiry date on your grant notice or VEVO record. Lenders assess visas differently. Some may ask for 6–12 months remaining when you apply or require the loan to be repaid before your visa expires." }),
      ] }),
    ],
  });
}
