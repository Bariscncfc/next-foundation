// Reference authentication adapter for an external REST backend.
//
// Built on P6's native `fetch` HTTP client (`HttpClient`). It enforces:
//   - runtime response validation with Zod (default schemas or validated custom mappers);
//   - `retry: false` on every authentication call (mutations never auto-retry);
//   - `redirect: "error"` so credentials are never forwarded across HTTP redirects;
//   - uniform login error normalization (`"invalid-credentials"`) to prevent account enumeration;
//   - explicit distinction between invalid/expired sessions and temporary 5xx/network outages.
import { z } from "zod";

import { isApiError } from "@/lib/api/errors";
import { createHttpClient } from "@/lib/api/http-client";
import type { FetchLike, HttpClient } from "@/lib/api/types";

import type {
  AuthAdapter,
  AuthenticationResult,
  LogoutInput,
  LogoutResult,
  RefreshInput,
  SessionLookupInput,
  SessionVerificationResult,
} from "../contracts";
import { AuthenticationError, normalizeAdapterError } from "../errors";
import type { LoginInput } from "../types";
import { authUserSchema, isoTimestampSchema, loginInputSchema, sanitizeAuthUser } from "../types";

export const restAuthResultSchema = z.object({
  user: authUserSchema,
  expiresAt: isoTimestampSchema,
  issuedAt: isoTimestampSchema.optional(),
  sessionId: z.string().trim().min(16).max(512).optional(),
  accessToken: z.string().min(1).max(4096).optional(),
  refreshToken: z.string().min(1).max(4096).optional(),
  accessTokenExpiresAt: isoTimestampSchema.optional(),
  refreshTokenExpiresAt: isoTimestampSchema.optional(),
});

const defaultSessionEnvelopeSchema = z.object({
  authenticated: z.boolean().optional(),
  user: authUserSchema.nullable().optional(),
  expiresAt: isoTimestampSchema.optional(),
  sessionId: z.string().trim().min(16).max(512).optional(),
});

export interface RestAuthEndpoints {
  /** POST endpoint accepting login credentials. Default `"/auth/login"`. */
  readonly login?: string;
  /** GET endpoint verifying the active session or current user. Default `"/auth/session"`. */
  readonly session?: string;
  /** POST endpoint exchanging refresh credentials, or `false` when unsupported. Default `"/auth/refresh"`. */
  readonly refresh?: string | false;
  /** POST endpoint revoking the current session/tokens, or `false` when unsupported. Default `"/auth/logout"`. */
  readonly logout?: string | false;
}

export type RestCredentialTransport =
  /** Sends `Authorization: Bearer <accessToken>` (or `sessionId` when no `accessToken` is present). */
  | { readonly kind: "bearer" }
  /** Sends an explicit session header (for example `x-session-id`) carrying `sessionId`. */
  | { readonly kind: "header"; readonly headerName: string };

export interface RestAuthAdapterOptions {
  /**
   * Pre-configured P6 `HttpClient`, or `baseUrl` (+ optional `fetch` / `timeout`) from which an
   * isolated client with `retry: false` and `redirect: "error"` is created.
   */
  readonly client?: HttpClient;
  readonly baseUrl?: string | (() => string | undefined);
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
  readonly endpoints?: RestAuthEndpoints;
  readonly sessionMode?: "opaque" | "token" | "hybrid";
  readonly credentialTransport?: RestCredentialTransport;
  /** Maps `LoginInput` to the JSON body expected by the backend's login endpoint. */
  readonly mapLoginRequest?: (input: LoginInput) => unknown;
  /** Maps the raw JSON login response into `AuthenticationResult` before Zod validation. */
  readonly mapLoginResponse?: (raw: unknown) => unknown;
  /** Maps the raw JSON session response into `SessionVerificationResult` or `null`. */
  readonly mapSessionResponse?: (raw: unknown) => SessionVerificationResult;
  /** Maps `RefreshInput` to the JSON body expected by the backend's refresh endpoint. */
  readonly mapRefreshRequest?: (input: RefreshInput) => unknown;
  /** Maps the raw JSON refresh response into `AuthenticationResult` before Zod validation. */
  readonly mapRefreshResponse?: (raw: unknown) => unknown;
  /** Maps `LogoutInput` to the JSON body expected by the backend's logout endpoint. */
  readonly mapLogoutRequest?: (input: LogoutInput) => unknown;
}

function buildCredentialHeaders(
  transport: RestCredentialTransport,
  credentials: { readonly sessionId?: string; readonly accessToken?: string },
): Record<string, string> {
  if (transport.kind === "header") {
    if (credentials.sessionId === undefined || credentials.sessionId === "") {
      return {};
    }
    return { [transport.headerName]: credentials.sessionId };
  }

  const token = credentials.accessToken ?? credentials.sessionId;
  if (token === undefined || token === "") {
    return {};
  }
  return { authorization: `Bearer ${token}` };
}

function validateAuthResult(candidate: unknown): AuthenticationResult {
  const parsed = restAuthResultSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new AuthenticationError({
      kind: "unexpected",
      cause: parsed.error,
    });
  }
  const data = parsed.data;
  if (data.sessionId === undefined && data.accessToken === undefined) {
    throw new AuthenticationError({
      kind: "unexpected",
    });
  }
  return {
    user: sanitizeAuthUser(data.user),
    expiresAt: data.expiresAt,
    ...(data.issuedAt === undefined ? {} : { issuedAt: data.issuedAt }),
    ...(data.sessionId === undefined ? {} : { sessionId: data.sessionId }),
    ...(data.accessToken === undefined ? {} : { accessToken: data.accessToken }),
    ...(data.refreshToken === undefined ? {} : { refreshToken: data.refreshToken }),
    ...(data.accessTokenExpiresAt === undefined
      ? {}
      : { accessTokenExpiresAt: data.accessTokenExpiresAt }),
    ...(data.refreshTokenExpiresAt === undefined
      ? {}
      : { refreshTokenExpiresAt: data.refreshTokenExpiresAt }),
  };
}

function defaultMapSessionResponse(raw: unknown): SessionVerificationResult {
  // Support both `{ user, expiresAt, sessionId }` envelopes and direct `AuthUser` responses.
  const envelope = defaultSessionEnvelopeSchema.safeParse(raw);
  if (
    envelope.success &&
    (envelope.data.user !== undefined || envelope.data.authenticated !== undefined)
  ) {
    if (envelope.data.authenticated === false || envelope.data.user == null) {
      return { status: "unauthenticated" };
    }
    return {
      status: "authenticated",
      user: sanitizeAuthUser(envelope.data.user),
      ...(envelope.data.expiresAt === undefined ? {} : { expiresAt: envelope.data.expiresAt }),
      ...(envelope.data.sessionId === undefined ? {} : { sessionId: envelope.data.sessionId }),
    };
  }

  const directUser = authUserSchema.safeParse(raw);
  if (directUser.success) {
    return {
      status: "authenticated",
      user: sanitizeAuthUser(directUser.data),
    };
  }

  throw new AuthenticationError({
    kind: "unexpected",
    cause: envelope.error,
  });
}

function resolveHttpClient(options: RestAuthAdapterOptions): HttpClient {
  if (options.client !== undefined) return options.client;
  if (options.baseUrl === undefined) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
    });
  }
  return createHttpClient({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
    timeout: options.timeoutMs ?? 10_000,
    retry: false,
    redirect: "error",
  });
}

/**
 * Creates a backend-independent REST `AuthAdapter` wired to configurable HTTP endpoints.
 */
export function createRestAuthAdapter(options: RestAuthAdapterOptions): AuthAdapter {
  const client = resolveHttpClient(options);
  const loginEndpoint = options.endpoints?.login ?? "/auth/login";
  const sessionEndpoint = options.endpoints?.session ?? "/auth/session";
  const refreshEndpoint =
    options.endpoints?.refresh === undefined ? "/auth/refresh" : options.endpoints.refresh;
  const logoutEndpoint =
    options.endpoints?.logout === undefined ? "/auth/logout" : options.endpoints.logout;
  const transport: RestCredentialTransport = options.credentialTransport ?? { kind: "bearer" };
  const sessionMode = options.sessionMode ?? "hybrid";

  async function login(
    input: LoginInput,
    callOptions?: { readonly signal?: AbortSignal },
  ): Promise<AuthenticationResult> {
    const validatedInput = loginInputSchema.safeParse(input);
    if (!validatedInput.success) {
      throw new AuthenticationError({
        kind: "invalid-input",
        fieldErrors: validatedInput.error.issues.map((issue) => ({
          field: issue.path.map(String).join("."),
          message: issue.message,
        })),
      });
    }

    const requestBody = options.mapLoginRequest
      ? options.mapLoginRequest(validatedInput.data)
      : {
          identifier: validatedInput.data.identifier,
          secret: validatedInput.data.secret,
          ...(validatedInput.data.rememberMe === undefined
            ? {}
            : { rememberMe: validatedInput.data.rememberMe }),
          ...(validatedInput.data.tenantId === undefined
            ? {}
            : { tenantId: validatedInput.data.tenantId }),
          ...(validatedInput.data.metadata === undefined
            ? {}
            : { metadata: validatedInput.data.metadata }),
        };

    try {
      const raw = await client.post<unknown>(loginEndpoint, {
        json: requestBody,
        signal: callOptions?.signal,
        retry: false,
        cache: "no-store",
        redirect: "error",
      });
      const mapped = options.mapLoginResponse ? options.mapLoginResponse(raw) : raw;
      return validateAuthResult(mapped);
    } catch (error) {
      throw normalizeAdapterError(error, "login");
    }
  }

  async function getSession(input: SessionLookupInput): Promise<SessionVerificationResult> {
    const headers = buildCredentialHeaders(transport, input);
    if (Object.keys(headers).length === 0) {
      return { status: "unauthenticated" };
    }

    try {
      const raw = await client.get<unknown>(sessionEndpoint, {
        headers,
        signal: input.signal,
        retry: false,
        cache: "no-store",
        redirect: "error",
      });
      const result = options.mapSessionResponse
        ? options.mapSessionResponse(raw)
        : defaultMapSessionResponse(raw);

      if (result.status === "authenticated") {
        const verifiedUser = authUserSchema.safeParse(result.user);
        if (!verifiedUser.success) {
          throw new AuthenticationError({ kind: "unexpected", cause: verifiedUser.error });
        }
        if (
          result.expiresAt !== undefined &&
          !isoTimestampSchema.safeParse(result.expiresAt).success
        ) {
          throw new AuthenticationError({ kind: "unexpected" });
        }
        return {
          status: "authenticated",
          user: sanitizeAuthUser(verifiedUser.data),
          ...(result.expiresAt === undefined ? {} : { expiresAt: result.expiresAt }),
          ...(result.sessionId === undefined ? {} : { sessionId: result.sessionId }),
        };
      }
      return result;
    } catch (error) {
      const normalized = normalizeAdapterError(error, "session");
      if (normalized.kind === "unauthenticated") {
        return { status: "unauthenticated" };
      }
      if (normalized.kind === "session-expired") {
        return { status: "expired" };
      }
      throw normalized;
    }
  }

  const refresh =
    refreshEndpoint === false
      ? undefined
      : async (input: RefreshInput): Promise<AuthenticationResult> => {
          if (input.refreshToken === undefined && input.sessionId === undefined) {
            throw new AuthenticationError({ kind: "refresh-rejected" });
          }

          const headers = buildCredentialHeaders(transport, {
            sessionId: input.sessionId,
            accessToken: input.accessToken,
          });
          const requestBody = options.mapRefreshRequest
            ? options.mapRefreshRequest(input)
            : {
                ...(input.refreshToken === undefined ? {} : { refreshToken: input.refreshToken }),
                ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
              };

          try {
            const raw = await client.post<unknown>(refreshEndpoint, {
              headers,
              json: requestBody,
              signal: input.signal,
              retry: false,
              cache: "no-store",
              redirect: "error",
            });
            const mapped = options.mapRefreshResponse ? options.mapRefreshResponse(raw) : raw;
            return validateAuthResult(mapped);
          } catch (error) {
            throw normalizeAdapterError(error, "refresh");
          }
        };

  const logout =
    logoutEndpoint === false
      ? undefined
      : async (input: LogoutInput): Promise<LogoutResult> => {
          const headers = buildCredentialHeaders(transport, {
            sessionId: input.sessionId,
            accessToken: input.accessToken,
          });
          const requestBody = options.mapLogoutRequest
            ? options.mapLogoutRequest(input)
            : {
                ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
                ...(input.refreshToken === undefined ? {} : { refreshToken: input.refreshToken }),
              };

          try {
            await client.post(logoutEndpoint, {
              headers,
              json: requestBody,
              parse: "none",
              signal: input.signal,
              retry: false,
              cache: "no-store",
              redirect: "error",
            });
            return { revoked: true, reason: "revoked" };
          } catch (error) {
            if (isApiError(error) && error.kind === "cancelled") {
              throw normalizeAdapterError(error, "logout");
            }
            if (
              isApiError(error) &&
              error.kind === "http" &&
              error.status !== undefined &&
              error.status < 500
            ) {
              return { revoked: false, reason: "backend-rejected" };
            }
            return { revoked: false, reason: "backend-unreachable" };
          }
        };

  return Object.freeze({
    name: "rest",
    capabilities: Object.freeze({
      refresh: refreshEndpoint !== false,
      revoke: logoutEndpoint !== false,
      sessionMode,
    }),
    login,
    getSession,
    ...(refresh === undefined ? {} : { refresh }),
    ...(logout === undefined ? {} : { logout }),
  });
}
