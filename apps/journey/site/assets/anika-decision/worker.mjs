// Runs the Anika decision engine (anika.mjs) off the main thread, so a decision (about 0.5 s: lender match, two
// affordability passes, 5Cs risk, framework) never makes typing in the journey stutter.
// Message in:  { id, app, asOf }       Message out: { id, decision } or { id, error }
import { decide } from "./anika.mjs";

self.onmessage = event => {
  const { id, app, asOf } = event.data ?? {};
  try {
    const decision = decide(app, { asOf });
    // The audit block repeats every input fact; the journey keeps its own state, so it isn't sent back.
    if (decision?.audit) decision.audit = { ...decision.audit, inputs: undefined };
    self.postMessage({ id, decision });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
