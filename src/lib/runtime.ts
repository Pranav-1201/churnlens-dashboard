/**
 * Build-time switches that describe the deployment this bundle was built for.
 *
 * READ_ONLY mirrors the API's CHURNLENS_ENV=production behaviour: the server refuses to
 * train or accept uploads, so the interface must not offer to. The server stays the
 * authority (it answers 403); this flag only stops the UI from showing controls that
 * can never work.
 */
export const READ_ONLY: boolean = import.meta.env.VITE_READ_ONLY === "true";

/**
 * The one currency symbol. The Telco dataset's charges are in US dollars (roadmap Q17,
 * DEC-014). It used to be a user setting defaulting to the rupee, so the same screen could
 * show both a rupee total and a dollar what-if.
 */
export const CURRENCY = "$";
