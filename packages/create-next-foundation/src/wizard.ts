import * as p from "@clack/prompts";
import {
  type LoadedModuleCatalog,
  type LoadedProfileCatalog,
  PROFILE_IDS,
  type ProfileId,
} from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";
import { selectableAddonModuleIds } from "./features.js";
import { detectPackageManager } from "./package-manager.js";
import { PACKAGE_MANAGERS, type PackageManager, type ParsedCreateFlags } from "./types.js";

export type WizardResult = {
  directory: string;
  profile: ProfileId;
  features: string[];
  packageManager: PackageManager;
  initGit: boolean;
};

function throwIfCancelled(value: unknown): void {
  if (p.isCancel(value)) {
    p.cancel("Setup cancelled.");
    throw new CliError("Cancelled.", EXIT.CANCEL);
  }
}

/**
 * Interactive @clack/prompts wizard. Only call when `canUseInteractivePrompts()` is true.
 * Pre-supplied flags skip the corresponding prompts.
 */
export async function runWizard(
  flags: ParsedCreateFlags,
  catalogs: { modules: LoadedModuleCatalog; profiles: LoadedProfileCatalog },
): Promise<WizardResult> {
  p.intro("create-next-foundation");

  let directory = flags.directory;
  if (directory === undefined) {
    const answer = await p.text({
      message: "Where should we create your project?",
      placeholder: "my-app",
      validate(value) {
        if (!value || value.trim().length === 0) return "Project directory is required.";
        return undefined;
      },
    });
    throwIfCancelled(answer);
    directory = String(answer).trim();
  }

  let profile = flags.template;
  if (profile === undefined) {
    const options = PROFILE_IDS.map((id) => {
      const manifest = catalogs.profiles.manifests.get(id);
      return {
        value: id,
        label: manifest?.name ?? id,
        hint: manifest?.description,
      };
    });
    const answer = await p.select({
      message: "Which project profile?",
      options,
      initialValue: "minimal" satisfies ProfileId,
    });
    throwIfCancelled(answer);
    profile = answer as ProfileId;
  }

  const profileManifest = catalogs.profiles.manifests.get(profile);
  if (profileManifest === undefined) {
    throw new CliError(`Unknown profile "${profile}".`, EXIT.VALIDATION);
  }

  let features = flags.features ?? [];
  if (flags.features === undefined) {
    const addons = selectableAddonModuleIds(catalogs.modules.manifests, profileManifest.modules);
    const recommended = new Set(profileManifest.recommended);
    const answer = await p.multiselect({
      message: "Additional modules (Space to toggle, Enter to confirm)",
      options: addons.map((id) => {
        const manifest = catalogs.modules.manifests.get(id);
        return {
          value: id,
          label: id,
          hint: recommended.has(id)
            ? `recommended — ${manifest?.description ?? ""}`
            : (manifest?.description ?? ""),
        };
      }),
      required: false,
    });
    throwIfCancelled(answer);
    features = [...(answer as string[])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  let packageManager = flags.packageManager;
  if (packageManager === undefined) {
    const detected = detectPackageManager();
    const answer = await p.select({
      message: "Package manager",
      options: PACKAGE_MANAGERS.map((pm) => ({
        value: pm,
        label: pm,
        hint: pm === detected ? "detected" : undefined,
      })),
      initialValue: detected,
    });
    throwIfCancelled(answer);
    packageManager = answer as PackageManager;
  }

  let initGit = !flags.skipGit;
  if (!flags.skipGit) {
    const answer = await p.confirm({
      message: "Initialize a Git repository?",
      initialValue: true,
    });
    throwIfCancelled(answer);
    initGit = Boolean(answer);
  }

  return {
    directory,
    profile,
    features,
    packageManager,
    initGit,
  };
}

/** Confirm the resolved plan before handing off to generation (skipped for --yes / --dry-run). */
export async function confirmPlan(summary: string): Promise<void> {
  p.note(summary, "Resolved configuration");
  const answer = await p.confirm({
    message: "Create project with this configuration?",
    initialValue: true,
  });
  throwIfCancelled(answer);
  if (!answer) {
    p.cancel("Setup cancelled.");
    throw new CliError("Cancelled.", EXIT.CANCEL);
  }
}
