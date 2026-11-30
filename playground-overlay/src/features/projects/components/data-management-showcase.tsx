"use client";

import { ContentCard } from "@/components/shared/content/content-card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/use-auth";
import { getAuthIdentityKey } from "@/lib/auth/client/query-isolation";

import type { ProjectsScope } from "../api/projects.keys";
import { OwnersTable } from "./owners-table";
import { ProjectsCursorTable } from "./projects-cursor-table";
import { ProjectsTable } from "./projects-table";

/**
 * Playground-only CRUD feature built from the template's form and data table infrastructure. A new
 * identity remounts everything below, so no form, selection, or dialog survives a user switch.
 */
export function DataManagementShowcase() {
  const { user } = useAuth();
  const scope: ProjectsScope = user === null ? null : { id: user.id, tenantId: user.tenantId };

  return (
    <div key={getAuthIdentityKey(user) ?? "anonymous"} className="flex flex-col gap-6">
      {user ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          Signed in as <strong className="text-foreground">{user.name ?? user.id}</strong>
          {user.permissions
            .filter((permission) => permission.startsWith("projects:"))
            .map((permission) => (
              <Badge key={permission} variant="outline">
                {permission}
              </Badge>
            ))}
          <span>Sign in as Grace (editor) or Linus (viewer, another tenant) to compare.</span>
        </p>
      ) : null}
      <Tabs defaultValue="server">
        <TabsList>
          <TabsTrigger value="server">Projects (server mode)</TabsTrigger>
          <TabsTrigger value="client">Owners (client mode)</TabsTrigger>
          <TabsTrigger value="cursor">Cursor pagination</TabsTrigger>
        </TabsList>
        <TabsContent value="server" className="pt-4">
          <ProjectsTable scope={scope} />
        </TabsContent>
        <TabsContent value="client" className="pt-4">
          <ContentCard
            as="h2"
            title="Owners"
            description="The whole list is loaded once; search, filter, sort, and pages run in the browser."
          >
            <OwnersTable scope={scope} />
          </ContentCard>
        </TabsContent>
        <TabsContent value="cursor" className="pt-4">
          <ContentCard
            as="h2"
            title="Projects by name"
            description="The backend returns a next cursor and no total, so the table shows no page count."
          >
            <ProjectsCursorTable scope={scope} />
          </ContentCard>
        </TabsContent>
      </Tabs>
    </div>
  );
}
