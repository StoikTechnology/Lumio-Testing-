// The Anika decision engine (anika-0.3, from the "Anika Decision Preview" artifact, 1 December 2026) runs on the
// journey's own lender agent and catalog, so Anika Live and the decision use the same lender policies and pricing.
// This file replaces the engine's vendor/pack/index.mjs; nothing else in src/ needs to change for a new pack release.
export { match } from "../anika-recommendation/agent/match.mjs";
export { recommend, AGENT_VERSION } from "../anika-recommendation/agent/anika-agent.mjs";
export { createOutcomeStore, calibrate, approvalFromCalibration } from "../anika-recommendation/agent/outcomes.mjs";
export { default as catalog } from "../anika-recommendation/catalog.mjs";
export { default as jsonLogic } from "../anika-recommendation/logic.mjs";
