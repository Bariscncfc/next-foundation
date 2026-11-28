import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { serverEnv } from "@/config/env.server";

const capabilities = [
  {
    title: "Next.js App Router",
    description: "Routes, layouts, and boundaries use native App Router conventions.",
  },
  {
    title: "Server Components first",
    description:
      "Pages render on the server by default and ship no client JavaScript unless needed.",
  },
  {
    title: "Strict TypeScript",
    description: "Strict compiler checks, indexed access safety, and the @/* path alias.",
  },
  {
    title: "Design system",
    description: "shadcn/ui primitives on semantic Tailwind CSS v4 tokens, in light and dark.",
  },
  {
    title: "Validated environment",
    description: "Zod contracts keep server-only and public variables separate.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-12 px-6 py-16 sm:px-10">
      <header className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold tracking-widest text-muted-foreground uppercase">
            Next Foundation
          </p>
          <ThemeSwitcher />
        </div>
        <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          A server-first foundation for Next.js applications.
        </h1>
        <p className="max-w-2xl text-lg text-pretty text-muted-foreground">
          This starter page is a React Server Component. Replace it with your application and keep
          the conventions that help it grow.
        </p>
      </header>

      <section aria-labelledby="capabilities-heading">
        <h2 id="capabilities-heading" className="sr-only">
          Foundation capabilities
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((capability) => (
            <li key={capability.title} className="flex">
              <Card className="w-full">
                <CardHeader>
                  <CardTitle>
                    <h3>{capability.title}</h3>
                  </CardTitle>
                  <CardDescription>{capability.description}</CardDescription>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted-foreground">
        Rendered on the server in <code className="font-mono">{serverEnv.NODE_ENV}</code> mode. Edit{" "}
        <code className="font-mono">src/app/page.tsx</code> to get started.
      </p>
    </main>
  );
}
