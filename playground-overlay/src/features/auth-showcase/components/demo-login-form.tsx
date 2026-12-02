"use client";

import { useLocale } from "next-intl";
import { type FormEvent, useState } from "react";

import { ContentCard } from "@/components/shared/content/content-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { Link, localizeHref } from "@/i18n/navigation";

import { DEMO_IDENTITY_CARDS } from "../schemas/auth-showcase.schema";

export function DemoLoginForm({
  returnTo,
  sanitizedReturnTo,
}: {
  readonly returnTo?: string;
  readonly sanitizedReturnTo: string;
}) {
  const { login } = useAuth();
  const locale = useLocale();
  const [identifier, setIdentifier] = useState("ada@demo.example");
  const [secret, setSecret] = useState("demo-admin-pass");
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submitCredentials(nextIdentifier: string, nextSecret: string) {
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});
    try {
      const result = await login({
        identifier: nextIdentifier,
        secret: nextSecret,
        returnTo: returnTo ?? localizeHref("/showcase/auth", locale),
      });
      if (result.status === "failed") {
        setErrorMessage(result.error.message);
        const mappedFields: Record<string, string> = {};
        for (const issue of result.error.fieldErrors) {
          if (issue.field && !mappedFields[issue.field]) {
            mappedFields[issue.field] = issue.message;
          }
        }
        setFieldErrors(mappedFields);
      }
    } finally {
      setPending(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCredentials(identifier, secret);
  }

  return (
    <div className="flex flex-col gap-6">
      <ContentCard
        as="h1"
        title="Sign in to Acme Workspace"
        description="Playground-only demonstration of server-mediated authentication. Credentials below are local synthetic fixtures—never real accounts."
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Validated destination: <code className="font-mono">{sanitizedReturnTo}</code>
            </span>
            <Link href="/showcase/auth/split" className="underline underline-offset-4">
              View split-screen AuthLayout
            </Link>
          </div>
        }
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-4" noValidate>
          {errorMessage ? (
            <Alert variant="destructive">
              <AlertTitle>Sign-in failed</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor="demo-auth-identifier">Email (demo fixture)</Label>
            <Input
              id="demo-auth-identifier"
              name="identifier"
              type="email"
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              aria-invalid={Boolean(fieldErrors.identifier)}
              aria-describedby={fieldErrors.identifier ? "demo-auth-identifier-error" : undefined}
              disabled={pending}
            />
            {fieldErrors.identifier ? (
              <p id="demo-auth-identifier-error" className="text-xs text-destructive">
                {fieldErrors.identifier}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="demo-auth-secret">Demo passphrase</Label>
            <Input
              id="demo-auth-secret"
              name="secret"
              type="password"
              autoComplete="current-password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              aria-invalid={Boolean(fieldErrors.secret)}
              aria-describedby={fieldErrors.secret ? "demo-auth-secret-error" : undefined}
              disabled={pending}
            />
            {fieldErrors.secret ? (
              <p id="demo-auth-secret-error" className="text-xs text-destructive">
                {fieldErrors.secret}
              </p>
            ) : null}
          </div>

          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </ContentCard>

      <ContentCard
        as="h2"
        title="Demonstration identities (fixture only)"
        description="Select a fixture identity to prefill or sign in immediately."
      >
        <ul className="flex flex-col gap-3">
          {DEMO_IDENTITY_CARDS.map((card) => (
            <li key={card.identifier} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{card.label}</span>
                <Badge variant="outline">{card.tenantId}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{card.summary}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {card.identifier} / {card.demoSecret}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => {
                    setIdentifier(card.identifier);
                    setSecret(card.demoSecret);
                    void submitCredentials(card.identifier, card.demoSecret);
                  }}
                >
                  Sign in as {card.label.split(" ")[0]}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </ContentCard>
    </div>
  );
}
