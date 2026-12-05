#!/usr/bin/env node
import { EXIT } from "./exit-codes.js";
import { runCreateCli } from "./run.js";

process.on("SIGINT", () => {
  process.exitCode = EXIT.CANCEL;
  process.exit(EXIT.CANCEL);
});

const result = await runCreateCli(process.argv.slice(2));
process.exitCode = result.exitCode;
