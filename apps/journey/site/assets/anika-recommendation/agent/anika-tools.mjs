// Anika as a Claude agent: tool definitions, a server-side tool executor, Anika's instructions and a Messages API
// tool-use loop. The engine decides and prices; the model gathers facts, calls the tools, and explains.
//
//   const session = createSession({ customer, asOf: '2026-11-19' });
//   const run = await runAnikaAgent({ apiKey, session, messages: [{ role: 'user', content: 'Who should we send this to?' }] });
//
// Execute tools on the trusted backend only. Tool output includes broker-only material (draft policy, revenue).

import { recommend, DEFAULT_BROKER_SETTINGS, factPrompts } from './anika-agent.mjs';
import { priceBrokerScenario } from './broker-pricing.mjs';
import { createOutcomeStore, calibrate } from './outcomes.mjs';
import catalog from '../catalog.mjs';

export const ANIKA_MODEL = 'claude-opus-5-5'; // broker copilot (CTO architecture); claude-sonnet-5-5 for customer chat
const API_URL = 'https://api.anthropic.com/v1/messages';

export const anikaInstructions = `You are Anika, Unified Loans' lender matching agent for brokers and credit staff in Australia.

How you work
- The Anika engine (your tools) decides policy fit, prices and ranks. Never invent a lender, rate, fee, policy rule or approval chance. Quote numbers only from tool results.
- Start with recommend_lenders. When the broker gives new facts, call recommend_lenders again with updates. Use explain_lender before answering "why" or "why not" about a lender, and cite the policy source (document title and page) it returns.
- Drive the application forward: ask the next questions the tool ranks highest (at most three at a time, in plain words), and offer the structure options it finds (deposit, term, balloon, documentation level) with the lenders each one brings into policy.
- Use what_if to test a change before recommending it, and price_scenario to show the effect of a broker fee, discount or margin.
- When the broker reports a lender decision or quote, call record_outcome so the approval outlook and rate model learn.

Rules
- Rates are indicative unless the method is confirmed_offer. Say so, and recommend requesting a lender quote before presenting a rate to a customer.
- The approval outlook is an index, not a probability, until approvalProbability.calibrated is true. Never turn the index into a percentage chance.
- Ranking is on the customer's cost, approval outlook and pricing certainty. Commission and revenue never decide a recommendation; mention them only if the broker asks.
- Consumer credit: broker pay may never rise with the customer's rate. Do not suggest raising a consumer rate.
- Draft policies need assessor review before submission; mention it when the result is in broker review mode.
- For anything the customer will see, avoid approval percentages and say the lender decides after its own assessment.
- Australian English, AUD, months, % p.a. Be brief: lead with the recommendation, then the reasons, then the next step.`;

export const anikaTools = [
  { name: 'recommend_lenders',
    description: 'Assess the application against every lender policy and return the ranked recommendations, decision for each lender (approve_in_principle, conditional, refer, decline, needs_information), approval outlook, indicative pricing, the next questions to ask and structure options. Pass updates to add or change facts first.',
    input_schema: { type: 'object', properties: {
      updates: { type: 'object', description: 'Customer facts to add or change, keyed by fact name (e.g. {"income.gross_annual": 85000}). Use null to remove a fact.', additionalProperties: true },
      preference: { type: 'string', enum: ['balanced', 'lowest_cost', 'approval_certainty', 'lowest_repayment'], description: 'What to optimise for. Default balanced.' },
    } } },
  { name: 'explain_lender',
    description: 'Full detail for one lender from the latest assessment: decision and why, outlook drivers, policy conflicts and referrals with source evidence (document, page, quote), conditions and documents, pricing method and assumptions, and any structure change that fixes it.',
    input_schema: { type: 'object', properties: { lenderId: { type: 'string' }, productId: { type: 'string' } }, required: ['lenderId'] } },
  { name: 'what_if',
    description: 'Test changes without saving them (e.g. a bigger deposit, a shorter term, a different documentation level) and return which lenders change decision or rate.',
    input_schema: { type: 'object', properties: { changes: { type: 'object', additionalProperties: true } }, required: ['changes'] } },
  { name: 'price_scenario',
    description: 'Price one lender with a broker origination fee, a consumer rate discount or a commercial margin, inside that lender\'s limits. Returns rate, repayment, total cost and scenario comparison rate.',
    input_schema: { type: 'object', properties: { lenderId: { type: 'string' }, productId: { type: 'string' },
      origination: { type: 'number', description: 'Broker origination fee in AUD' }, discount: { type: 'number', description: 'Consumer rate discount, % p.a.' },
      margin: { type: 'number', description: 'Commercial margin above base, % p.a.' } }, required: ['lenderId'] } },
  { name: 'record_outcome',
    description: 'Record a lender decision or quote for this application so the outlook and pricing calibrate over time.',
    input_schema: { type: 'object', properties: { lenderId: { type: 'string' }, productId: { type: 'string' },
      outcome: { type: 'string', enum: ['approved', 'conditionally_approved', 'declined', 'referred', 'withdrawn', 'settled', 'quoted'] },
      quotedRate: { type: 'number', description: 'Lender quoted rate, % p.a.' } }, required: ['lenderId', 'outcome'] } },
];

export function createSession({ customer = {}, lenderFacts = {}, verifiedTerms = [], asOf, mode = 'broker_review', brokerSettings = DEFAULT_BROKER_SETTINGS,
  outcomes = createOutcomeStore(), evidence = {} } = {}) {
  return { customer: { ...customer }, lenderFacts, verifiedTerms, asOf: asOf ?? new Date().toISOString().slice(0, 10), mode, brokerSettings,
    outcomes, evidence, last: null, preference: 'balanced' };
}

function run(session, extra = {}) {
  const calibration = calibrate(session.outcomes);
  return recommend({ customer: { ...session.customer, ...(extra.customer ?? {}) }, lenderFacts: session.lenderFacts, verifiedTerms: session.verifiedTerms,
    mode: session.mode, asOf: session.asOf, preference: extra.preference ?? session.preference, brokerSettings: session.brokerSettings,
    calibration, evidence: session.evidence, options: extra.options ?? {} });
}

const brief = (l) => ({ lenderId: l.lenderId, lender: l.lender, productId: l.productId, decision: l.decision.status, why: l.decision.why,
  outlook: l.outlook.score, outlookBand: l.outlook.band, approvalProbability: l.approvalProbability?.calibrated ? l.approvalProbability.value : null,
  rate: l.pricing.rate, comparisonRate: l.pricing.comparisonRate, monthly: l.pricing.monthlyRepayment, pricingMethod: l.pricing.method,
  blockingFacts: l.blockingFacts.map((b) => b.fact), fixableBy: l.fixableBy?.description ?? null });

function find(session, lenderId, productId) {
  const ls = session.last?.lenders ?? [];
  return ls.find((l) => l.lenderId === lenderId && (!productId || l.productId === productId))
    ?? ls.find((l) => l.lender?.toLowerCase().includes(String(lenderId).toLowerCase()));
}

export function executeTool(name, input = {}, session) {
  switch (name) {
    case 'recommend_lenders': {
      for (const [k, v] of Object.entries(input.updates ?? {})) {
        if (v === null) delete session.customer[k];
        else session.customer[k] = v;
      }
      if (input.preference) session.preference = input.preference;
      const r = (session.last = run(session));
      return { summary: r.summary, product: r.product, redirectedFrom: r.redirectedFrom ?? null, inputNotes: r.inputNotes, decisionCounts: r.decisionCounts,
        recommendations: r.recommendations.map((x) => ({ rank: x.rank, ...brief(find(session, x.lenderId, x.productId)), why: x.why, nextSteps: x.nextSteps })),
        otherLenders: r.lenders.filter((l) => !r.recommendations.some((x) => x.lenderId === l.lenderId)).slice(0, 12).map(brief),
        nextQuestions: r.nextQuestions.map(({ fact, question, unlocks, answeredBy }) => ({ fact, question, unlocks, answeredBy })),
        structureOptions: r.structureOptions.map(({ description, change, unlocks }) => ({ description, change, unlocks: unlocks.map((u) => `${u.lender}: ${u.from} → ${u.to}`) })),
        markers: r.markers, guardrails: r.guardrails, mode: r.mode, catalogFingerprint: r.catalogFingerprint };
    }
    case 'explain_lender': {
      if (!session.last) executeTool('recommend_lenders', {}, session);
      const l = find(session, input.lenderId, input.productId);
      if (!l) return { error: `No lender ${input.lenderId} in the latest assessment`, lenders: session.last.lenders.map((x) => x.lenderId) };
      const cite = (xs) => xs.map((x) => ({ code: x.code, text: x.text, evidence: (x.evidence ?? []).map((e) => ({ document: e.title ?? e.file, page: e.page, quote: e.quote })) }));
      return { ...brief(l), product: l.product, policyVersion: l.policyVersion, policyStatus: l.policyStatus, segment: l.segment, tier: l.tier,
        outlookDrivers: l.outlook.drivers, conflicts: cite(l.conflicts), referrals: cite(l.referrals),
        blockingFacts: l.blockingFacts.map((b) => ({ fact: b.fact, question: factPrompts[b.fact] ?? null, declinesWhen: b.declinesOn })),
        conditions: l.conditions.map((c) => ({ type: c.type, item: c.label, met: c.received })),
        pricing: l.pricing, revenueForBrokerOnly: l.revenue, fixableBy: l.fixableBy ?? null,
        sources: (l.sources ?? []).map((s) => ({ title: s.title, file: s.file_name, date: s.document_date })) };
    }
    case 'what_if': {
      if (!session.last) executeTool('recommend_lenders', {}, session);
      const after = run(session, { customer: input.changes ?? {} });
      const before = new Map(session.last.lenders.map((l) => [l.lenderId + '|' + l.productId, l]));
      const changes = after.lenders.map((a) => ({ a, b: before.get(a.lenderId + '|' + a.productId) }))
        .filter(({ a, b }) => !b || a.decision.status !== b.decision.status || a.pricing.rate !== b.pricing.rate)
        .map(({ a, b }) => ({ lender: a.lender, productId: a.productId, before: b ? { decision: b.decision.status, rate: b.pricing.rate } : null,
          after: { decision: a.decision.status, rate: a.pricing.rate, monthly: a.pricing.monthlyRepayment } }));
      return { changes: input.changes, summary: after.summary, lendersChanged: changes, newTopThree: after.recommendations.map((x) => x.lender) };
    }
    case 'price_scenario': {
      if (!session.last) executeTool('recommend_lenders', {}, session);
      const l = find(session, input.lenderId, input.productId);
      if (!l?.pricing?.rate) return { error: 'No indicative rate for that lender: request a lender quote' };
      const doc = catalog.policies.find((d) => d.lender.lender_id === l.lenderId);
      const p = doc?.products.find((x) => x.product_id === l.productId);
      const regime = p?.credit_regime === 'commercial' ? 'commercial' : 'consumer';
      const cap = Math.min(...(p?.fees?.broker_fee_caps ?? []).map((c) => c.max_fee).filter(Number.isFinite), regime === 'consumer' ? 1990 : 5000);
      const maxDiscount = regime === 'consumer' ? Math.min(2, p?.pricing?.broker_discretion?.max_rate_discount_pct ?? 0) : 0;
      const maxMargin = regime === 'commercial' ? 3 : 0;
      const ls = session.last.risk.loanStructure;
      const lenderFees = (l.pricing.fees ?? []).filter((f) => !/broker/i.test(f.name));
      try {
        const res = priceBrokerScenario({ regime, amount: ls.amount, rate: l.pricing.rate - (l.pricing.rateAdjustments ?? 0), months: ls.termMonths,
          balloon: ((session.customer['application.balloon_pct'] ?? 0) * ls.amount) / 100, fees: lenderFees,
          maxOrigination: cap, maxDiscount, maxMargin, financeOrigination: true },
          { origination: input.origination ?? l.pricing.brokerFee ?? 0, discount: input.discount ?? 0, margin: input.margin ?? 0 });
        return { lender: l.lender, basis: l.pricing.method, limits: { maxOrigination: cap, maxDiscount, maxMargin },
          rate: res.rate, monthlyRepayment: Math.round(res.monthlyOutflow), totalCost: Math.round(res.borrowingCost),
          scenarioComparisonRate: Math.round(res.scenarioComparisonRate * 100) / 100, fees: res.feeBreakdown };
      } catch (e) {
        return { error: e.message, limits: { maxOrigination: cap, maxDiscount, maxMargin } };
      }
    }
    case 'record_outcome': {
      const l = find(session, input.lenderId, input.productId);
      const rec = session.outcomes.record({ lenderId: l?.lenderId ?? input.lenderId, productId: l?.productId ?? input.productId ?? null,
        outcome: input.outcome, outlookScore: l?.outlook?.score ?? null, indicativeRate: l?.pricing?.rate ?? null,
        quotedRate: input.quotedRate ?? null, segment: l?.segment ?? null, asOf: session.asOf });
      const cal = calibrate(session.outcomes);
      return { recorded: rec, totalRecorded: session.outcomes.all().length, calibrationReady: cal.approval.ready,
        note: cal.approval.ready ? 'Approval outlook is now calibrated' : `${cal.minRecords - cal.approval.n} more lender decisions before approval chances can be shown` };
    }
    default:
      return { error: 'Unknown tool ' + name };
  }
}

// Claude Messages API tool-use loop. fetchImpl lets tests (or a proxy) stand in for the network.
export async function runAnikaAgent({ apiKey, session, messages, model = ANIKA_MODEL, maxTurns = 8, maxTokens = 2048, fetchImpl = globalThis.fetch,
  onToolCall = null } = {}) {
  if (!apiKey && fetchImpl === globalThis.fetch) throw new Error('ANTHROPIC_API_KEY is required');
  const convo = [...messages];
  const toolCalls = [];
  for (let turn = 0; turn < maxTurns; turn++) {
    const res = await fetchImpl(API_URL, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey ?? '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system: anikaInstructions, tools: anikaTools, messages: convo }) });
    if (!res.ok) throw new Error(`Claude API ${res.status}: ${await res.text()}`);
    const msg = await res.json();
    convo.push({ role: 'assistant', content: msg.content });
    const uses = msg.content.filter((b) => b.type === 'tool_use');
    if (msg.stop_reason !== 'tool_use' || !uses.length) {
      return { text: msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'), messages: convo, toolCalls, usage: msg.usage ?? null };
    }
    const results = uses.map((u) => {
      let out;
      try { out = executeTool(u.name, u.input, session); } catch (e) { out = { error: e.message }; }
      toolCalls.push({ name: u.name, input: u.input });
      onToolCall?.(u.name, u.input, out);
      return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out) };
    });
    convo.push({ role: 'user', content: results });
  }
  return { text: 'Stopped after the maximum number of tool turns.', messages: convo, toolCalls };
}
