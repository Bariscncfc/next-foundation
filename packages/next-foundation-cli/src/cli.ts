#!/usr/bin/env node
import { readFileSync } from "node:fs";

const NAME = "next-foundation-cli";

const HELP = `${NAME}

Adds modules, runs generators, and checks project health.
The add, generate, and doctor commands are not implemented yet (planned for P21-P22).

Usage:
  ${NAME} [options]

Options:
  -h, --help     Show this help message
  -v, --version  Show the CLI version
`;

function readVersion(): string {
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string };
  return manifest.version;
}

function main(args: readonly string[]): number {
  const [first] = args;

  if (first === undefined || first === "-h" || first === "--help") {
    process.stdout.write(HELP);
    return 0;
  }

  if (first === "-v" || first === "--version") {
    process.stdout.write(`${readVersion()}\n`);
    return 0;
  }

  process.stderr.write(
    `${NAME}: unknown option or command "${first}"\nRun "${NAME} --help" for usage.\n`,
  );
  return 2;
}

process.exitCode = main(process.argv.slice(2));
