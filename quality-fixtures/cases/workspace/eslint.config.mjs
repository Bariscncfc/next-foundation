// Fixture-only ESLint config: the same preset blocks as the repository config (without type-aware
// rules, which would need a tsconfig for these virtual packages).
import {
  importHygiene,
  typescriptParser,
  workspaceBoundaries,
} from "@next-foundation/config/eslint";

export default [...typescriptParser(), ...importHygiene(), ...workspaceBoundaries()];
