// Architecture tests need a real full composition without playground-only files.
// Standalone validation points at its already-installed copy instead.
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";

import { composeTemplate } from "../scripts/compose-template.mjs";

async function fixtureRoot() {
  const override = process.env.NEXT_FOUNDATION_API_TEMPLATE;
  if (override) return path.resolve(override);
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-fixture-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  await composeTemplate(dir);
  return dir;
}

export const templateRoot = await fixtureRoot();
