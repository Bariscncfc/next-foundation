import { ContentCard } from "@/components/shared/content/content-card";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** Stand-in for a sign-in form: P5 ships the layout only (forms arrive with P8/P9). */
export function AuthPlaceholder({ alternate }: { alternate: { href: string; label: string } }) {
  return (
    <ContentCard
      as="h1"
      title="Sign in to Acme"
      description="Playground demonstration of AuthLayout."
      footer={
        <Button asChild variant="link" className="px-0">
          <Link href={alternate.href}>{alternate.label}</Link>
        </Button>
      }
    >
      <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        Your authentication form goes here. This layout is presentational and ships no form, session
        handling, or validation.
      </div>
    </ContentCard>
  );
}
