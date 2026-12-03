/**
 * The member's broker as shown in the dashboard. Lumio is the brokerage; Sarah Anderson is the
 * member's analyst (as elsewhere in the dashboard). `org` must match the brokerage's AutoPass org id;
 * set NEXT_PUBLIC_AUTOPASS_BROKER_ORG at build time for live.
 */
export const LUMIO_BROKER = {
  org: process.env.NEXT_PUBLIC_AUTOPASS_BROKER_ORG || "broker-lumio",
  name: "Lumio Finance",
  person: "Sarah Anderson",
  personId: "staff:sarah", // preview only; live messages carry author_role from the gateway
};
