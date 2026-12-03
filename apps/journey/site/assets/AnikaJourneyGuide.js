import { n as lumioContact } from "./brand-Czh60scU.js";
import { AnikaAvatar, AnikaSpeech } from "./AnikaPresence.js";
import {
  s as jsxRuntime, mt as reactModule, yt as interop,
  x as requiredItems, journeyGuard, hasRequiredItems, p as focusMissing,
} from "./shield-check-BdBqE7n9.js";

const { jsx, jsxs } = jsxRuntime();
const { useState } = interop(reactModule(), 1);

const stages = {
  eligibility: ["Let’s check the basics before you spend time on the application.", "Your answers help us understand which application pathway fits your situation.", "Read each statement and select the ones that apply to you."],
  product: ["Choose the type of finance that fits what you want to do.", "The product determines which details I’ll ask for next.", "Think about what you’re funding and whether you already have an asset in mind."],
  loandetails: ["Tell me how much you need and what you’ll use the funds for.", "The amount, term and any security help describe the finance you’re seeking.", "Have a purchase estimate or quote handy if you have one."],
  business: ["Let’s confirm the details of the business applying.", "The business structure tells us which entity and people need to be included.", "Have the ABN and registered business name handy."],
  directors: ["Add the directors or guarantors requested for this application.", "This identifies who is involved and who may need to provide their own details.", "Have each person’s name and contact details handy."],
  financials: ["Tell me about how the business is trading.", "The figures provide context for the business’s ability to repay.", "Use the reporting period shown and have recent accounts handy if available."],
  businessal: ["List what the business owns and what it owes.", "Existing commitments help give a fuller picture of the business’s financial position.", "Gather current balances and repayments for any business facilities."],
  profile: ["Tell me a little about yourself.", "Your details identify the applicant and give context for the application.", "Have your current contact and address information handy."],
  income: ["Add the income you receive and how often it’s paid.", "The source and frequency help put your income in context alongside your commitments.", "Check a recent payslip or other income record for the figures."],
  assets: ["List the assets you own, or indicate if you have none.", "Assets help describe your financial position alongside your debts.", "Use reasonable current values where the form asks for them."],
  liabilities: ["Add your debts and credit limits, including regular repayments.", "Existing credit and repayments help show what you already have committed.", "Have recent loan and credit card statements handy."],
  expenses: ["Add your usual household spending.", "Regular expenses help put repayments in context with your day-to-day budget.", "Use a typical period and check the frequency shown for each amount."],
  privacy: ["Take a moment to read the notices and review your choices.", "This step explains how application information is handled and what you’re being asked to authorise.", "Read each notice and make your own choices before continuing."],
  digitalsecurity: ["Review the digital currency you’ve chosen to use as security.", "The loan-to-value ratio shows the loan amount as a percentage of the value of the digital currency used as security.", "Use sample data in this preview and review what could happen if the collateral value falls."],
  summary: ["Review what you’ve shared before moving on.", "Checking the summary gives you a chance to correct mistakes before the next stage.", "Check the loan amount, applicant details and financial figures."],
  lenders: ["Compare your preliminary matches and the terms shown.", "The matches help you compare options using the information supplied so far. A lender makes the final decision.", "Check the amount, term, repayments and any conditions before choosing how to proceed."],
  signup: ["Set up access so you can return to your application.", "Your account gives you a place to follow progress and complete any remaining tasks.", "Use sample contact details while exploring this preview."],
  documentsupload: ["Check the requested documents and upload them where prompted.", "Documents support the details entered earlier in the application.", "Use sample files in the preview. In the live journey, use clear, complete documents."],
  connectbanks: ["Review the bank connection step and the options shown.", "Bank data can help check the income and regular repayments you’ve already told us about.", "Review the permissions on screen before choosing how to proceed."],
  verificationstatus: ["Check which items are complete and which still need your attention.", "The status shows progress through verification and any outstanding actions.", "Follow the action listed for each outstanding item."],
  dashboard: ["See where your application stands and what you can do next.", "Your dashboard brings together application updates and outstanding tasks.", "Open any task shown or check back for a status update."],
};

const pathwayGuidance = {
  consumer: {
    eligibility: ["Let’s check the basics for your personal application.", "These questions help us work out which personal finance options to explore with you."],
    product: ["What would you like to finance for yourself or your household?"],
  },
  business: {
    eligibility: ["Let’s check the basics for your business application.", "Your answers help us understand how the business trades and whether business finance is the right pathway.", "Have your ABN handy and think about how the funds will be used."],
    product: ["Choose finance for a business purchase or day-to-day operating costs."],
    summary: ["Review the business and applicant details before you move on.", null, "Check the business name, loan amount, financial figures and people listed."],
  },
  director: {
    profile: ["Let’s confirm your details as a director or guarantor.", "These details help confirm who is providing information for the business application."],
    summary: ["Review the details you’ve provided for the business application."],
  },
};

const guardedStages = new Set(["eligibility", "signup", "connectbanks"]);
const currency = new Intl.NumberFormat("en-AU", {
  style: "currency", currency: "AUD", maximumFractionDigits: 0,
});

export function answerJourneyQuestion(question, context) {
  const input = question.toLowerCase().replace(/[’']/g, "");
  if (/submit|after i apply|after applying/.test(input)) return "After you submit, check your dashboard for updates. If documents are still outstanding, you can upload them there. The team starts assessment once the mandatory documents are received.";
  if (/dependant|dependent/.test(input)) return "Include children and anyone else who relies on you financially. This helps us understand your household costs.";
  if (/address|where i live|living situation/.test(input)) return "Start with where you live now. If the application asks for earlier addresses, add the places you lived before that, most recent first.";
  if (/employment|more than one job|multiple jobs/.test(input)) return "Choose every employment type that applies to your current work. Add the details for each job below so the application reflects your circumstances.";
  if (/comparison rate/.test(input)) return "A comparison rate combines the interest rate and certain fees into one percentage so you can compare loans. Check the loan amount and term used in the example because your costs may differ.";
  if (/contact|human|speak|talk to|support/.test(input)) return "You can email the Lumio team using the link below. They can help with questions about your application.";
  if (/why|privacy|verify/.test(input)) return context.why;
  if (/next|what happens|continue/.test(input)) return context.nextLabel ? `Up next is ${context.nextLabel}. ${context.prepare}` : context.prepare;
  if (/prepare|ready|need|document/.test(input)) return context.prepare;
  return "I can help with this step, what to have ready, or what happens next. For a question about your circumstances, use the link below to contact the Lumio team.";
}

function AskAnika({ why, prepare, nextLabel }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  function ask(value) {
    const text = value.trim();
    if (!text) return;
    setMessages(previous => [...previous, { question:text, answer:answerJourneyQuestion(text,{ why, prepare, nextLabel }) }]);
    setQuestion("");
  }
  return jsxs("section",{className:"journey-ask",children:[
    jsx("h3",{children:"Ask Anika"}),
    jsx("p",{children:"Preview guidance for this step. Please leave out personal details."}),
    jsx("div",{className:"journey-ask-prompts",children:["Why do you need this?","What happens next?"].map(prompt=>
      jsx("button",{type:"button",onClick:()=>ask(prompt),children:prompt},prompt)
    )}),
    jsx("div",{role:"log","aria-label":"Anika conversation",children:messages.map((message,index)=>
      jsxs("div",{className:"journey-ask-turn",children:[
        jsxs("p",{children:[jsx("strong",{children:"You"})," ",message.question]}),
        jsxs("p",{children:[jsx("strong",{children:"Anika"})," ",message.answer]})
      ]},index)
    )}),
    jsxs("form",{onSubmit:event=>{event.preventDefault();ask(question)},children:[
      jsx("input",{className:"inp","aria-label":"Ask Anika a question",placeholder:"Ask about this step",value:question,maxLength:300,onChange:event=>setQuestion(event.target.value)}),
      jsx("button",{type:"submit",disabled:!question.trim(),children:"Send"})
    ]}),
    jsx("a",{href:`mailto:${lumioContact.email}`,children:"Email the Lumio team"})
  ]});
}

export function AnikaJourneyGuide({ stage, flow, nextLabel, state, assessment }) {
  const [checkedState, setCheckedState] = useState(null);
  const instructions = stages[stage];
  if (!instructions || ["profile", "eligibility", "privacy", "businessal"].includes(stage)) return null;

  const tailored = pathwayGuidance[flow]?.[stage] ?? [];
  const [message, why, prepare] = instructions.map((line, index) => tailored[index] ?? line);
  const loanAmount = Number(state.loanAmount);
  const hasLoanDetails = state.completedScreens?.includes(state.currentScreen)
    || stage === "summary" || stage === "lenders";
  const loanContext = flow !== "director" && hasLoanDetails && loanAmount > 0
    && ["loandetails", "summary", "lenders"].includes(stage)
    ? `Requested amount: ${currency.format(loanAmount)}.`
    : null;

  function readMissing() {
    return [
      ...requiredItems(stage, state, assessment),
      ...(guardedStages.has(stage) ? journeyGuard()?.missing ?? [] : []),
    ];
  }

  function checkStep() {
    setCheckedState(state);
    const missing = readMissing();
    if (missing.length) focusMissing(missing);
  }

  const canCheck = hasRequiredItems(stage) || guardedStages.has(stage);
  const checkResult = checkedState === state ? readMissing() : null;
  const labels = [...new Set(checkResult?.map(item => item.label))];

  return jsxs("details", {
    className: "journey-guide",
    children: [
      jsxs("summary", {
        children: [
          jsx(AnikaAvatar, { size: 36 }),
          jsxs("span", {
            children: [
              jsx("strong", { children: "Anika · Your lending guide" }),
              jsx("span", { className: "journey-guide-message", children: jsx(AnikaSpeech, { message }) }),
            ],
          }),
        ],
      }),
      jsxs("div", {
        className: "journey-guide-body",
        children: [
          loanContext && jsx("p", { className: "journey-guide-context", children: loanContext }),
          jsxs("dl", {
            children: [
              jsx("dt", { children: "Why this matters" }), jsx("dd", { children: why }),
              jsx("dt", { children: "What to have ready" }), jsx("dd", { children: prepare }),
              nextLabel && jsx("dt", { children: "Up next" }),
              nextLabel && jsx("dd", { children: nextLabel }),
            ],
          }),
          jsx(AskAnika, { why, prepare, nextLabel }),
          canCheck && jsx("button", { type: "button", onClick: checkStep, children: "Check this step" }),
          jsxs("div", {
            "aria-live": "polite",
            children: [
              labels.length > 0 && jsx("ul", { children: labels.map(label => jsx("li", { children: label }, label)) }),
              checkResult?.length === 0 && jsx("p", { children: "I didn’t find any missing items in this check. Continue to complete the step." }),
            ],
          }),
        ],
      }),
    ],
  });
}
