import { dt as stepNumber, o as useJourney, s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
import { n as Primary, r as Actions, t as Back } from "./Button-BQk14aoZ.js";
import { t as ScreenHeader } from "./ScreenHeader-wPV9TNuH.js";
import { AnikaAvatar } from "./AnikaPresence.js";
import { t as Icon } from "./Icon-WHWbIJbM.js";
const { jsx, jsxs } = jsxRuntime();

const documents = [
  { id: 2, title: "Privacy Statement and Consent", file: "lumio-privacy-statement-and-consent.pdf", text: "I have read the Privacy Statement and agree to the privacy and credit reporting consent it sets out." },
  { id: 4, title: "Credit Guide", file: "lumio-credit-guide.pdf", text: "I acknowledge that I have received and read the Credit Guide." },
  { id: 5, title: "Terms and Conditions", file: "lumio-application-terms.html", text: "I have read and agree to the application Terms and Conditions." },
];
const documentUrl = file => new URL(`../legal/${file}`, import.meta.url).href;

export function PrivacyScreen() {
  const { state, toggleConsent, next, prev, flow } = useJourney();
  const isDirector = flow === "director";
  const declarations = [
    { id: 0, title: "Application declaration", text: "I confirm the information I provided is true and correct to the best of my knowledge. I am using my own identity and have permission to provide any information about other people where required." },
    { id: 1, title: "Credit checks and lender sharing", text: "I authorise Lumio Finance to request a credit report and share my application with lenders as described in the privacy and credit reporting consent." },
    ...documents,
    ...(isDirector ? [{ id: 3, title: state.portalKind === "joint" ? "Joint borrower declaration" : "Director declaration",
      text: state.portalKind === "joint"
        ? "I understand each joint borrower can be liable for the full loan. I confirm I live at the same address as the main applicant and am married to them or in a de facto relationship with them."
        : `I understand I may be asked to guarantee the loan to ${state.directorEntity || "the business"}. I will receive the guarantee and a recommendation to get independent legal advice before I sign.` }] : []),
  ];
  const accepted = declarations.every(({ id }) => state.checkedConsents?.includes(id));
  return jsxs("div", { className: "screen-enter", children: [
    jsx(ScreenHeader, { eyebrow: `Step ${stepNumber("privacy")}`, title: "Privacy and", titleGradient: "consent",
      sub: "Read the documents and confirm each declaration before continuing." }),
    jsxs("section", { className: "card consent-agreements", "aria-label": "Required declarations", children: [
      jsxs("header", { children: [jsx(AnikaAvatar,{size:36}),jsxs("div",{children:[jsx("h2",{children:"Review and agree"}),jsx("p",{children:"Open each document to read the full text. These are sample documents for the preview."})]})] }),
      ...declarations.map(({ id, title, file, text }) => jsxs("div", { className: "consent-agreement", "data-req": `consent-${id}`, children: [
        jsxs("div", { className:"consent-agreement-head", children: [
          jsx("h3",{children:title}),
          file && jsxs("a",{href:documentUrl(file),target:"_blank",rel:"noopener noreferrer",children:["Read ",title," ",jsx(Icon,{name:"ExternalLink",size:14,"aria-hidden":true})]}),
        ] }),
        jsxs("label", { children: [jsx("input",{type:"checkbox",checked:state.checkedConsents?.includes(id)??false,onChange:()=>toggleConsent(id),required:true}),jsx("span",{children:text})] }),
      ] },id)),
      jsx("p",{className:"consent-email-note",role:"status",children:accepted
        ? "Anika · All declarations are selected. Email delivery is unavailable in this preview. You can open or save the Privacy Statement and Credit Guide above for your records."
        : "All declarations are required."}),
    ] }),
    jsxs(Actions,{children:[jsx(Back,{onClick:prev,children:"← Back"}),jsx(Primary,{onClick:next,children:isDirector?"Submit my profile →":"Continue →"})]}),
  ] });
}
