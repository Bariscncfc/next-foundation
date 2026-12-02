import {
  BoldIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  ItalicIcon,
  MailIcon,
  PlusIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UnderlineIcon,
} from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { ConfirmDeleteDemo } from "./_components/confirm-delete-demo";
import { ToastDemo } from "./_components/toast-demo";

export const metadata: Metadata = {
  title: "Design system",
  description: "Playground-only showcase of the Next Foundation design system.",
  robots: { index: false, follow: false },
};

// Class names are written out in full so Tailwind CSS can detect them.
const swatches = [
  { name: "background", className: "bg-background text-foreground" },
  { name: "card", className: "bg-card text-card-foreground" },
  { name: "popover", className: "bg-popover text-popover-foreground" },
  { name: "primary", className: "bg-primary text-primary-foreground" },
  { name: "secondary", className: "bg-secondary text-secondary-foreground" },
  { name: "muted", className: "bg-muted text-muted-foreground" },
  { name: "accent", className: "bg-accent text-accent-foreground" },
  { name: "destructive", className: "bg-destructive text-destructive-foreground" },
  { name: "success", className: "bg-success text-success-foreground" },
  { name: "warning", className: "bg-warning text-warning-foreground" },
  { name: "info", className: "bg-info text-info-foreground" },
] as const;

const lines = [
  { name: "border", className: "border-border" },
  { name: "input", className: "border-input" },
  { name: "ring", className: "border-ring" },
] as const;

const buttonVariantNames = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;

const releases = Array.from({ length: 24 }, (_, index) => `v1.${24 - index}.0`);

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="font-heading text-2xl font-semibold tracking-tight">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default async function DesignSystemPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-14 px-4 py-10 sm:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold tracking-widest text-muted-foreground uppercase">
            Playground only
          </p>
          <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance">
            Design system
          </h1>
          <p className="max-w-2xl text-pretty text-muted-foreground">
            Semantic tokens and shadcn/ui primitives from <code>templates/base</code>. This route
            comes from <code>playground-overlay/</code> and never ships in generated applications.
          </p>
        </div>
        <ThemeSwitcher />
      </header>

      <Section
        id="colors"
        title="Color tokens"
        description="Each surface shows its paired foreground."
      >
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {swatches.map((swatch) => (
            <li
              key={swatch.name}
              className={`flex h-20 flex-col justify-end rounded-lg border p-3 ${swatch.className}`}
            >
              <span className="text-sm font-medium">{swatch.name}</span>
              <code className="text-xs opacity-90">--{swatch.name}</code>
            </li>
          ))}
          {lines.map((line) => (
            <li
              key={line.name}
              className={`flex h-20 flex-col justify-end rounded-lg border-2 bg-background p-3 ${line.className}`}
            >
              <span className="text-sm font-medium">{line.name}</span>
              <code className="text-xs text-muted-foreground">--{line.name}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="typography"
        title="Typography"
        description="System font stack and Tailwind's type scale; headings use font-heading."
      >
        <Card>
          <CardContent className="flex flex-col gap-4">
            <p className="font-heading text-4xl font-semibold tracking-tight">Heading 1</p>
            <p className="font-heading text-3xl font-semibold tracking-tight">Heading 2</p>
            <p className="font-heading text-2xl font-semibold tracking-tight">Heading 3</p>
            <p className="font-heading text-xl font-semibold">Heading 4</p>
            <p className="max-w-prose leading-7">
              Body text uses <code className="font-mono text-sm">text-base</code> with relaxed
              leading for comfortable reading across long paragraphs.
            </p>
            <p className="text-sm text-muted-foreground">
              Muted text supports secondary information.
            </p>
            <p className="text-xs text-muted-foreground">Caption text for metadata and hints.</p>
          </CardContent>
        </Card>
      </Section>

      <Section
        id="buttons"
        title="Buttons"
        description="Variants, sizes, icons, and disabled state."
      >
        <div className="flex flex-wrap items-center gap-2">
          {buttonVariantNames.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
          <Button>
            <MailIcon data-icon="inline-start" aria-hidden="true" />
            With icon
          </Button>
          <Button size="icon" variant="outline" aria-label="Add item">
            <PlusIcon aria-hidden="true" />
          </Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Toggle aria-label="Toggle bold" variant="outline">
            <BoldIcon aria-hidden="true" />
          </Toggle>
          <ToggleGroup type="multiple" variant="outline" spacing={0} aria-label="Text formatting">
            <ToggleGroupItem value="bold" aria-label="Bold">
              <BoldIcon aria-hidden="true" />
            </ToggleGroupItem>
            <ToggleGroupItem value="italic" aria-label="Italic">
              <ItalicIcon aria-hidden="true" />
            </ToggleGroupItem>
            <ToggleGroupItem value="underline" aria-label="Underline">
              <UnderlineIcon aria-hidden="true" />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </Section>

      <Section
        id="forms"
        title="Form primitives"
        description="Every control has a visible label; invalid fields set aria-invalid and describe the error."
      >
        <Card>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="ds-name">Name</Label>
              <Input id="ds-name" placeholder="Ada Lovelace" autoComplete="name" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ds-email">Email</Label>
              <Input
                id="ds-email"
                type="email"
                defaultValue="not-an-email"
                aria-invalid="true"
                aria-describedby="ds-email-error"
              />
              <p id="ds-email-error" className="text-sm text-destructive">
                Enter a valid email address.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ds-disabled">Disabled</Label>
              <Input id="ds-disabled" disabled defaultValue="Read only value" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ds-plan">Plan</Label>
              <Select defaultValue="team">
                <SelectTrigger id="ds-plan" className="w-full">
                  <SelectValue placeholder="Select a plan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="team">Team</SelectItem>
                  <SelectItem value="enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2 md:col-span-2">
              <Label htmlFor="ds-message">Message</Label>
              <Textarea id="ds-message" placeholder="How can we help?" />
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Checkbox id="ds-terms" defaultChecked />
                <Label htmlFor="ds-terms">Accept terms</Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="ds-checkbox-disabled" disabled />
                <Label htmlFor="ds-checkbox-disabled">Disabled option</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="ds-notifications" defaultChecked />
                <Label htmlFor="ds-notifications">Email notifications</Label>
              </div>
            </div>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm font-medium">Contact preference</legend>
              <RadioGroup defaultValue="email">
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="email" id="ds-contact-email" />
                  <Label htmlFor="ds-contact-email">Email</Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="phone" id="ds-contact-phone" />
                  <Label htmlFor="ds-contact-phone">Phone</Label>
                </div>
              </RadioGroup>
            </fieldset>
          </CardContent>
        </Card>
      </Section>

      <Section
        id="display"
        title="Cards, badges, and avatars"
        description="Status badges pair color with text."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Project Atlas</CardTitle>
              <CardDescription>Updated 2 hours ago</CardDescription>
              <CardAction>
                <Badge variant="success">Active</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Failed</Badge>
              <Badge variant="success">Passed</Badge>
              <Badge variant="warning">Pending</Badge>
              <Badge variant="info">Beta</Badge>
            </CardContent>
            <CardFooter className="gap-3">
              <Avatar>
                <AvatarFallback>AL</AvatarFallback>
              </Avatar>
              <div className="flex flex-col">
                <span className="text-sm font-medium">Ada Lovelace</span>
                <span className="text-xs text-muted-foreground">Owner</span>
              </div>
            </CardFooter>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Loading state</CardTitle>
              <CardDescription>Skeletons reserve space while content streams in.</CardDescription>
            </CardHeader>
            <CardContent>
              <div role="status" className="flex items-center gap-4">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
                <span className="sr-only">Loading profile…</span>
              </div>
              <Separator className="my-4" />
              <ScrollArea className="h-32 rounded-md border">
                <ul className="p-3 text-sm" aria-label="Releases">
                  {releases.map((release) => (
                    <li key={release} className="py-1">
                      {release}
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section
        id="alerts"
        title="Alerts and notifications"
        description="Alerts combine an icon, a title, and text. Toasts announce through a live region."
      >
        <div className="grid gap-3 md:grid-cols-2">
          <Alert>
            <InfoIcon aria-hidden="true" />
            <AlertTitle>Heads up</AlertTitle>
            <AlertDescription>Default alerts use the card surface.</AlertDescription>
          </Alert>
          <Alert variant="info">
            <InfoIcon aria-hidden="true" />
            <AlertTitle>Scheduled maintenance</AlertTitle>
            <AlertDescription>The service restarts on Sunday at 02:00 UTC.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <CircleCheckIcon aria-hidden="true" />
            <AlertTitle>Deployment succeeded</AlertTitle>
            <AlertDescription>Version 1.24.0 is live.</AlertDescription>
          </Alert>
          <Alert variant="warning">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertTitle>Certificate expires soon</AlertTitle>
            <AlertDescription>Renew it within 7 days to avoid downtime.</AlertDescription>
          </Alert>
          <Alert variant="destructive" className="md:col-span-2">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>Payment failed</AlertTitle>
            <AlertDescription>
              Update the billing details to keep your subscription.
            </AlertDescription>
          </Alert>
        </div>
        <ToastDemo />
      </Section>

      <Section
        id="overlays"
        title="Overlays"
        description="Focus moves into the overlay, stays trapped, closes with Escape, and returns to the trigger."
      >
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit profile</DialogTitle>
                <DialogDescription>Changes apply after you save.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ds-dialog-name">Display name</Label>
                <Input id="ds-dialog-name" defaultValue="Ada" />
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button>Save</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <ConfirmDeleteDemo />

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Open sheet</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
                <SheetDescription>Narrow down the results.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-2 px-4">
                <Label htmlFor="ds-sheet-search">Search</Label>
                <Input id="ds-sheet-search" placeholder="Keyword" />
              </div>
              <SheetFooter>
                <Button>Apply</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>
              <p className="text-sm">Popovers hold short, non-modal content.</p>
            </PopoverContent>
          </Popover>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Settings">
                <SettingsIcon aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Settings</TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Open menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>My account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  Profile
                  <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem>Billing</DropdownMenuItem>
                <DropdownMenuItem disabled>Team (disabled)</DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Section>

      <Section
        id="navigation"
        title="Tabs and accordion"
        description="Arrow keys move between tabs; Enter or Space toggles accordion items."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <Tabs defaultValue="overview">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="text-muted-foreground">
              A summary of the project.
            </TabsContent>
            <TabsContent value="activity" className="text-muted-foreground">
              Recent changes and events.
            </TabsContent>
            <TabsContent value="settings" className="text-muted-foreground">
              Project configuration.
            </TabsContent>
          </Tabs>
          <Accordion type="single" collapsible>
            <AccordionItem value="tokens">
              <AccordionTrigger>How do I rebrand?</AccordionTrigger>
              <AccordionContent>Change the token values in globals.css.</AccordionContent>
            </AccordionItem>
            <AccordionItem value="components">
              <AccordionTrigger>How do I add components?</AccordionTrigger>
              <AccordionContent>Run the shadcn CLI and review the generated file.</AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </Section>
    </main>
  );
}
