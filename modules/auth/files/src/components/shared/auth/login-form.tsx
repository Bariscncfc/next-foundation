"use client";

import { type FormEvent, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/utils/cn";

export interface LoginFormLabels {
  readonly title?: string;
  readonly description?: string;
  readonly identifierLabel?: string;
  readonly secretLabel?: string;
  readonly submitLabel?: string;
  readonly pendingLabel?: string;
  readonly errorTitle?: string;
}

export interface LoginFormProps {
  /** Untrusted post-login destination; sanitized again on the server. */
  readonly returnTo?: string;
  readonly labels?: LoginFormLabels;
  readonly className?: string;
  /** Prefill for local development only; leave empty in production UIs. */
  readonly defaultIdentifier?: string;
}

const DEFAULT_LABELS = {
  title: "Sign in",
  description: "Enter your credentials to continue.",
  identifierLabel: "Email or username",
  secretLabel: "Password",
  submitLabel: "Sign in",
  pendingLabel: "Signing in…",
  errorTitle: "Sign-in failed",
} as const satisfies Required<LoginFormLabels>;

/**
 * Minimal credential form for `/login`. Uses `useAuth().login` (Server Actions or same-origin
 * endpoints). Presentational only — validation and authentication stay on the server.
 */
export function LoginForm({
  returnTo,
  labels,
  className,
  defaultIdentifier = "",
}: LoginFormProps) {
  const { login } = useAuth();
  const copy = { ...DEFAULT_LABELS, ...labels };
  const [identifier, setIdentifier] = useState(defaultIdentifier);
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit() {
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});
    try {
      const result = await login({
        identifier,
        secret,
        ...(returnTo === undefined ? {} : { returnTo }),
      });
      if (result.status === "failed") {
        setErrorMessage(result.error.message);
        const mapped: Record<string, string> = {};
        for (const issue of result.error.fieldErrors) {
          if (issue.field && mapped[issue.field] === undefined) {
            mapped[issue.field] = issue.message;
          }
        }
        setFieldErrors(mapped);
      }
    } finally {
      setPending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {errorMessage ? (
          <Alert variant="destructive">
            <AlertTitle>{copy.errorTitle}</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor="auth-login-identifier">{copy.identifierLabel}</Label>
          <Input
            id="auth-login-identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            aria-invalid={Boolean(fieldErrors.identifier)}
            aria-describedby={
              fieldErrors.identifier ? "auth-login-identifier-error" : undefined
            }
            disabled={pending}
            required
          />
          {fieldErrors.identifier ? (
            <p id="auth-login-identifier-error" className="text-xs text-destructive">
              {fieldErrors.identifier}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="auth-login-secret">{copy.secretLabel}</Label>
          <Input
            id="auth-login-secret"
            name="secret"
            type="password"
            autoComplete="current-password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            aria-invalid={Boolean(fieldErrors.secret)}
            aria-describedby={fieldErrors.secret ? "auth-login-secret-error" : undefined}
            disabled={pending}
            required
          />
          {fieldErrors.secret ? (
            <p id="auth-login-secret-error" className="text-xs text-destructive">
              {fieldErrors.secret}
            </p>
          ) : null}
        </div>

        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? copy.pendingLabel : copy.submitLabel}
        </Button>
      </form>
    </div>
  );
}
