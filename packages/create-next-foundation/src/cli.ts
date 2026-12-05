#!/usr/bin/env node
import { EXIT } from "./exit-codes.js";
import { runCreateCli } from "./run.js";

const controller = new AbortController();

process.on("SIGINT", () => {
  controller.abort();
  process.exitCode = EXIT.CANCEL;
  process.exit(EXIT.CANCEL);
});

const result = await runCreateCli(process.argv.slice(2), { signal: controller.signal });
process.exitCode = result.exitCode;
