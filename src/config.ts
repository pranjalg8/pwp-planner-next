// Where the app's backend lives: core-services on AWS (us-west-2).
// Invariants: these are public identifiers, not secrets; every call is authorized by
// the signed-in user's Cognito ID token, and tenant/client come from that token only.
// Source: core-services docs/USING_CORE_SERVICES.md section 3.

export const COGNITO = {
  userPoolId: "us-west-2_WMOgHf6cc",
  clientId: "1kb3vbjtm4ppcme9g0hgt37fhk",
};

export const API = {
  db: "https://1bf7lx4i1b.execute-api.us-west-2.amazonaws.com/prod",
  files: "https://yy0ex309b6.execute-api.us-west-2.amazonaws.com/prod",
  audit: "https://y2knioroed.execute-api.us-west-2.amazonaws.com/prod",
  share: "https://phkjggotx9.execute-api.us-west-2.amazonaws.com/prod",
  tenants: "https://3lyvwwq4ul.execute-api.us-west-2.amazonaws.com/prod",
} as const;

/** The core-services tenant that owns all wedding data. */
export const TENANT = "wedding";

/** First day of the wedding week, used for the countdown on Home. Change here if dates move. */
export const FIRST_DAY = "2027-02-13";

/** How the couple is named on the guest reply page. */
export const HOSTS = "Pranjal & Paridhi";
