// Backend-independent authentication adapter and session storage contracts.
//
// Feature and route code never imports a concrete identity vendor or backend DTO. Swapping a
// custom REST gateway for an OIDC BFF, Better Auth, or an enterprise session service requires
// implementing `AuthAdapter` in `src/lib/auth/` with zero changes in features, layouts, or RBAC.
import type { SerializedAuthenticationError } from "./errors";
import type { AuthUser, LoginInput, PublicSession, Session } from "./types";

/** Declares which lifecycle operations a backend adapter supports. */
export interface AuthAdapterCapabilities {
  /** Whether the backend supports exchanging refresh credentials for a renewed session/token. */
  readonly refresh: boolean;
  /** Whether the backend exposes a remote session/token revocation endpoint on logout. */
  readonly revoke: boolean;
  /** Preferred credential model of the backend (`"opaque"` session ID, `"token"`, or `"hybrid"`). */
  readonly sessionMode: "opaque" | "token" | "hybrid";
}

/** Normalized authentication payload returned by `AuthAdapter.login` and `AuthAdapter.refresh`. */
export interface AuthenticationResult {
  readonly user: AuthUser;
  /** Overall session expiration timestamp (ISO-8601 UTC). */
  readonly expiresAt: string;
  /** Session issuance timestamp (ISO-8601 UTC). Defaults to server clock when omitted. */
  readonly issuedAt?: string;
  /** Opaque backend session identifier when issued by the backend. */
  readonly sessionId?: string;
  /** Short-lived backend access token when issued by a token-based backend. */
  readonly accessToken?: string;
  /** Refresh token when issued by a token-based backend (may rotate on refresh). */
  readonly refreshToken?: string;
  /** Access token expiration timestamp (ISO-8601 UTC) when distinct from `expiresAt`. */
  readonly accessTokenExpiresAt?: string;
  /** Refresh token expiration timestamp (ISO-8601 UTC). */
  readonly refreshTokenExpiresAt?: string;
}

/** Input passed to `AuthAdapter.getSession` to verify an active session with the backend. */
export interface SessionLookupInput {
  readonly sessionId?: string;
  readonly accessToken?: string;
  readonly signal?: AbortSignal;
}

/** Authoritative session verification outcome returned by `AuthAdapter.getSession`. */
export type SessionVerificationResult =
  | {
      readonly status: "authenticated";
      readonly user: AuthUser;
      readonly expiresAt?: string;
      readonly sessionId?: string;
    }
  | {
      readonly status: "unauthenticated";
    }
  | {
      readonly status: "expired";
    };

/** Input passed to `AuthAdapter.refresh` when supported by the adapter. */
export interface RefreshInput {
  readonly sessionId?: string;
  readonly refreshToken?: string;
  readonly accessToken?: string;
  readonly signal?: AbortSignal;
}

/** Input passed to `AuthAdapter.logout` when remote revocation is supported. */
export interface LogoutInput {
  readonly sessionId?: string;
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly signal?: AbortSignal;
}

/** Outcome of remote backend revocation during logout. */
export interface LogoutResult {
  /** `true` only when the backend confirmed session/token revocation. */
  readonly revoked: boolean;
  readonly reason: "revoked" | "unsupported" | "backend-unreachable" | "backend-rejected";
}

/**
 * Backend-independent authentication adapter contract.
 *
 * Implementations validate untrusted backend responses (for example with Zod) and throw
 * `AuthenticationError` on invalid credentials, rejected refresh tokens, or temporary outages.
 */
export interface AuthAdapter {
  readonly name: string;
  readonly capabilities: AuthAdapterCapabilities;
  login(
    this: void,
    input: LoginInput,
    options?: { readonly signal?: AbortSignal },
  ): Promise<AuthenticationResult>;
  getSession(this: void, input: SessionLookupInput): Promise<SessionVerificationResult>;
  refresh?(this: void, input: RefreshInput): Promise<AuthenticationResult>;
  logout?(this: void, input: LogoutInput): Promise<LogoutResult>;
}

/** Client-safe result of a server login operation (Server Action or Route Handler). */
export type LoginOperationResult =
  | {
      readonly status: "authenticated";
      readonly session: PublicSession;
      readonly redirectTo: string;
    }
  | {
      readonly status: "failed";
      readonly error: SerializedAuthenticationError;
    };

/** Client-safe result of a server logout operation. */
export interface LogoutOperationResult {
  /** Local cookies and local session state were cleared. */
  readonly localCleared: true;
  /** `true` only when the upstream backend confirmed revocation. */
  readonly remoteRevoked: boolean;
  readonly revocationStatus: "revoked" | "not-supported" | "no-session" | "backend-failed";
  readonly redirectTo: string;
}

/**
 * Optional server-side session storage contract for deployments whose backend tokens exceed
 * browser cookie size limits (~4 KB) and therefore store `Session` records in an external store
 * while keeping only an opaque session handle in the `HttpOnly` cookie.
 *
 * The base template ships no Redis or database dependency; consumers provide an implementation
 * when needed.
 */
export interface SessionStore {
  get(id: string): Promise<Session | null>;
  set(session: Session): Promise<void>;
  delete(id: string): Promise<void>;
}
