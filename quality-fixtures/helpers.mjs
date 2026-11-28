// Shared helpers for the quality-tooling fixture suites.
//
// Fixture files live under quality-fixtures/cases/ (excluded from the repository ESLint and
// Prettier runs) and start with a header comment declaring the expected outcome:
//
//   // expect: clean
//   // expect: boundaries/dependencies
//   // expect: @typescript-eslint/no-floating-promises, @typescript-eslint/no-unused-vars
//
// A "clean" file must produce no messages. Otherwise the set of reported rule IDs must equal the
// declared set exactly, so a fixture proves that one specific rule (and only that rule) fired.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const HEADER = /^\/\/ expect: (.+)$/;

/** Returns every fixture file (relative POSIX path) under `root` that declares an expectation. */
export function listFixtureFiles(root) {
  const files = [];
  const walk = (relativeDir) => {
    for (const entry of readdirSync(path.join(root, relativeDir), { withFileTypes: true })) {
      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(relativePath);
      else if (readExpectation(path.join(root, relativePath)) !== undefined)
        files.push(relativePath);
    }
  };
  walk("");
  return files.sort();
}

/** @returns {{ clean: boolean, rules: string[] } | undefined} */
export function readExpectation(file) {
  const firstLine = readFileSync(file, "utf8").split("\n", 1)[0] ?? "";
  const match = HEADER.exec(firstLine);
  if (!match?.[1]) return undefined;
  const declared = match[1].split(",").map((rule) => rule.trim());
  return declared.length === 1 && declared[0] === "clean"
    ? { clean: true, rules: [] }
    : { clean: false, rules: declared.sort() };
}

/**
 * Lints every fixture file once and registers one test per file.
 *
 * @param {object} options
 * @param {import("eslint").ESLint} options.eslint ESLint instance whose cwd contains the fixtures.
 * @param {string} options.cwd Directory that contains the fixture files.
 * @param {string[]} options.files Fixture files relative to `cwd`.
 */
export async function registerFixtureTests({ eslint, cwd, files }) {
  assert.ok(files.length > 0, `No fixture files with an "// expect:" header found in ${cwd}`);
  const results = await eslint.lintFiles(files);
  const byFile = new Map(results.map((result) => [path.relative(cwd, result.filePath), result]));

  for (const file of files) {
    const expectation = readExpectation(path.join(cwd, file));
    test(`${expectation?.clean ? "passes" : "fails"}: ${file}`, () => {
      const result = byFile.get(path.normalize(file));
      assert.ok(result, `ESLint did not lint ${file} (is it ignored?)`);
      const fatal = result.messages.filter((message) => message.fatal);
      assert.deepEqual(
        fatal.map((message) => message.message),
        [],
        `${file}: parse error`,
      );
      const actual = [
        ...new Set(result.messages.map((message) => message.ruleId ?? "(none)")),
      ].sort();
      assert.deepEqual(
        actual,
        expectation?.rules,
        `${file}: expected ${expectation?.clean ? "no messages" : expectation?.rules.join(", ")}, ` +
          `got ${actual.join(", ") || "no messages"}\n` +
          result.messages
            .map(
              (message) =>
                `  ${message.line}:${message.column} ${message.ruleId} ${message.message}`,
            )
            .join("\n"),
      );
    });
  }
}
