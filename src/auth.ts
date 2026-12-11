// Sign-in against the core-services Cognito pool (SRP, no client secret).
// Invariants: we send the ID token, never the access token, because tenant claims
// live on the ID token. Failure modes: an expired session returns undefined and the
// app shows the sign-in screen; a first sign-in with a temporary password needs a new one.
import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
} from "amazon-cognito-identity-js";
import { COGNITO } from "./config";

const pool = new CognitoUserPool({ UserPoolId: COGNITO.userPoolId, ClientId: COGNITO.clientId });

export interface Identity {
  email: string;
  tenantId?: string;
  clientId?: string;
  groups: string[];
}

export type SignInResult = { status: "ok" } | { status: "new_password_required" };

let pending: CognitoUser | undefined;

export function signIn(email: string, password: string): Promise<SignInResult> {
  const user = new CognitoUser({ Username: email, Pool: pool });
  return new Promise((resolve, reject) => {
    user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
      onSuccess: () => resolve({ status: "ok" }),
      onFailure: reject,
      newPasswordRequired: () => {
        pending = user;
        resolve({ status: "new_password_required" });
      },
    });
  });
}

export function completeNewPassword(newPassword: string): Promise<void> {
  const user = pending;
  if (!user) return Promise.reject(new Error("No sign-in in progress"));
  return new Promise((resolve, reject) => {
    user.completeNewPasswordChallenge(newPassword, {}, { onSuccess: () => resolve(), onFailure: reject });
  });
}

/** getSession refreshes the tokens with the refresh token when the ID token has expired. */
function currentSession(): Promise<CognitoUserSession | undefined> {
  const user = pool.getCurrentUser();
  if (!user) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    user.getSession((err: Error | null, session: CognitoUserSession | null) =>
      resolve(err || !session?.isValid() ? undefined : session),
    );
  });
}

export async function getIdToken(): Promise<string> {
  const session = await currentSession();
  if (!session) throw new Error("Not signed in");
  return session.getIdToken().getJwtToken();
}

export async function getIdentity(): Promise<Identity | undefined> {
  const session = await currentSession();
  if (!session) return undefined;
  const p = session.getIdToken().payload;
  return {
    email: String(p.email ?? ""),
    tenantId: p["custom:tenantId"],
    clientId: p["custom:clientId"],
    groups: (p["cognito:groups"] as string[] | undefined) ?? [],
  };
}

export function signOut(): void {
  pool.getCurrentUser()?.signOut();
}
