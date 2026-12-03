import { JourneyIcon } from "./JourneyIcon.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { R as loanTypes, o as useJourney, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { n as Button, r as Actions } from "./Button-BQk14aoZ.js";
import { t as Check } from "./check-BEQhtXIm.js";
import { r as useChoiceAdvance, t as choiceHint } from "./choiceAdvance-VT02Wg-v.js";

const { jsx, jsxs } = jsxRuntime();
const logo = new URL("./lumio-wordmark-light.png", import.meta.url).href;
const heroArtwork = new URL("./lumio-young-founders.webp", import.meta.url).href;
const preparation = {
  personal: [
    "A current driver licence or passport and a mobile phone for verification.",
    "Your two most recent payslips if you’re employed, or recent income records if you’re self-employed.",
    "Recent loan and credit card balances. Have the last 90 days of bank statements handy if you prefer PDF upload to connecting your bank.",
    "A vehicle quote or seller details if you’ve already found what you want to buy.",
  ],
  business: [
    "Your ABN, registered business name and the details of any directors or guarantors.",
    "Recent business financial statements or your latest tax return, if requested.",
    "The last 90 days of business bank statements if you prefer PDF upload to connecting your bank.",
    "A supplier quote or invoice for the vehicle or equipment, if you have one.",
  ],
};

const dashboardFeatures = [
  { icon: "car", title: "Browse vehicles", description: "Compare vehicles in the marketplace." },
  { icon: "repayments", title: "Track your application", description: "See your status and any details we still need." },
  { icon: "support", title: "Message your assessor", description: "Ask questions and follow up in one place." },
  { icon: "debt", title: "Review existing loans", description: "Explore ways to manage your loans." },
  { icon: "purpose-education", title: "Education Hub", description: "Learn about finance at your own pace." },
  { icon: "loan-details", title: "Apply again", description: "Start another application from your dashboard." },
];

const choices = [
  { id: "personal", icon: "personal", title: "Personal finance", description: "For your next car or a personal expense." },
  { id: "business", icon: "bizunsecured", title: "Business finance", description: "For work vehicles, equipment or day to day business costs." },
];

export function LoanUseScreen() {
  const { state, updateState, next } = useJourney();
  const advance = useChoiceAdvance();

  function select(loanUse) {
    if (loanUse !== state.loanUse) {
      updateState({ loanUse, loanType: loanTypes[loanUse][0].id, completedScreens: [] });
    }
  }

  return jsxs("div", {
    className: "screen-enter lumio-welcome",
    children: [
      jsx("img", { className: "lw-logo", src: logo, alt: "Lumio Finance" }),
      jsxs("header", {
        className: "lw-hero lw-brand-hero",
        children: [
          jsxs("div", {
            className: "lw-intro",
            children: [
              jsx("h1", { children: "Finance for what’s next." }),
              jsx("p", { className: "lw-subtitle", children: "Your next car. Your side business. Your next big step." }),
            ],
          }),
          jsx("img", { className: "lw-hero-art", src: heroArtwork, alt: "", width: 768, height: 768, fetchPriority: "high" }),
        ],
      }),
      jsx("ul", {
        className: "lw-apply-benefits",
        "aria-label": "Applying online with Lumio",
        children: [
          {
            icon: jsx(JourneyIcon, { name: "identity" }),
            title: "Apply safely online",
            description: "Use the official Lumio website and a private connection when entering personal or financial details. Use sample details in this demo.",
          },
          {
            icon: jsxs("span", { className: "lw-device-icon", "aria-hidden": true, children: [
              jsx("span", { className: "lw-device-desktop" }),
              jsx("span", { className: "lw-device-tablet" }),
              jsx("span", { className: "lw-device-phone" }),
            ] }),
            title: "Apply wherever you are",
            description: "At home or at work, open the Lumio website in your browser on your phone, tablet or computer.",
          },
          {
            icon: jsx(AnikaAvatar, { size: 56 }),
            title: "Anika AI, every step",
            description: "Anika explains what you’ll need, guides you through each section and helps you compare your finance options.",
          },
        ].map(({ icon, title, description }) => jsxs("li", {
          children: [
            jsx("div", { className: "lw-benefit-art", "aria-hidden": true, children: icon }),
            jsx("h2", { children: title }),
            jsx("p", { children: description }),
          ],
        }, title)),
      }),
      jsxs("section", {
        className: "lw-choice",
        "aria-labelledby": "lu-question",
        children: [
          jsx("h2", { id: "lu-question", children: "What would you like to finance?" }),
          jsx("span", { id: "lu-hint", className: "sr-only", children: "Press Enter to choose and continue." }),
          jsx("div", {
            className: "lu-grid",
            role: "radiogroup",
            "aria-labelledby": "lu-question",
            children: choices.map(({ id, icon, title, description }) => {
              const selected = state.loanUse === id;
              function selectAndAdvance(event) {
                select(id);
                advance?.(event.currentTarget);
              }
              return jsxs("button", {
                type: "button",
                role: "radio",
                "aria-checked": selected,
                "aria-describedby": "lu-hint",
                className: selected ? "lu-card on" : "lu-card",
                onClick: () => select(id),
                onDoubleClick: selectAndAdvance,
                onKeyDown: event => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    selectAndAdvance(event);
                  }
                },
                title: choiceHint,
                children: [
                  jsx("span", { className: "lu-ring", "aria-hidden": true, children: selected && jsx(Check, { size: 13, strokeWidth: 3 }) }),
                  jsx(JourneyIcon, { name: icon, className: "lw-choice-art" }),
                  jsxs("span", { className: "lw-option", children: [
                    jsx("span", { className: "lu-title", children: title }),
                    jsx("span", { className: "lu-desc", children: description }),
                  ] }),
                ],
              }, id);
            }),
          }),
          jsxs("aside", {
            className: "lw-preparation",
            "aria-label": "Before you start",
            children: [
              jsxs("div", { className: "lw-preparation-intro", children: [
                jsx(AnikaAvatar, { size: 46, className: "lw-anika-inline" }),
                jsxs("div", { children: [
                  jsx("h3", { children: "Before you start" }),
                  jsxs("p", { children: [
                    jsx("strong", { children: "Allow about 15–25 minutes" }),
                    " if your details are handy. Business applications and identity checks can take longer.",
                  ] }),
                ] }),
              ] }),
              jsxs("details", {
                children: [
                  jsx("summary", { children: state.loanUse === "business" ? "What to have ready for business finance" : "What to have ready for personal finance" }),
                  jsx("ul", { children: preparation[state.loanUse === "business" ? "business" : "personal"].map(item => jsx("li", { children: item }, item)) }),
                  jsx("p", { children: "You can start now. Anika will show you what you need as you go." }),
                ],
              }),
            ],
          }),
          jsxs(Actions, { children: [jsx("span", {}), jsx(Button, { onClick: next, children: "Continue →" })] }),
        ],
      }),
      jsxs("section", {
        className: "lw-dashboard",
        "aria-labelledby": "lw-dashboard-title",
        children: [
          jsxs("header", {
            children: [
              jsxs("div", { children: [
                jsx("h2", { id: "lw-dashboard-title", children: "Your Lumio dashboard" }),
                jsx("p", { children: "Sign in to track your application, message your assessor and manage your loans." }),
              ] }),
              jsxs("div", { className: "lw-dashboard-actions", children: [
                jsx("a", { href: "./dashboard/?signin=1", children: "Sign in to your dashboard →" }),
                jsx("a", { className: "lw-dashboard-sample", href: "./dashboard/?preview=1", children: "Explore a sample dashboard" }),
              ] }),
            ],
          }),
          jsx("ul", {
            children: dashboardFeatures.map(({ icon, title, description }) => jsxs("li", {
              children: [
                jsx(JourneyIcon, { name: icon, className: "lw-feature-art" }),
                jsxs("div", { children: [jsx("h3", { children: title }), jsx("p", { children: description })] }),
              ],
            }, title)),
          }),
        ],
      }),
    ],
  });
}
