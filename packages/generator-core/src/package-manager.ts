import { spawn, type SpawnOptions } from "node:child_process";

export const PACKAGE_MANAGERS = ["pnpm", "npm", "yarn", "bun"] as const;

export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

export function isPackageManager(value: string): value is PackageManager {
  return (PACKAGE_MANAGERS as readonly string[]).includes(value);
}

/** Minimal adapter: install / add / runScript argv builders (no shell interpolation). */
export type PackageManagerAdapter = {
  id: PackageManager;
  installArgs(options?: { offline?: boolean }): string[];
  addArgs(packages: readonly string[], options?: { dev?: boolean }): string[];
  runScriptArgs(script: string, scriptArgs?: readonly string[]): string[];
};

const ADAPTERS: Record<PackageManager, PackageManagerAdapter> = {
  pnpm: {
    id: "pnpm",
    installArgs({ offline } = {}) {
      return offline ? ["install", "--offline"] : ["install"];
    },
    addArgs(packages, { dev } = {}) {
      return ["add", ...(dev ? ["-D"] : []), ...packages];
    },
    runScriptArgs(script, scriptArgs = []) {
      return ["run", script, ...scriptArgs];
    },
  },
  npm: {
    id: "npm",
    installArgs({ offline } = {}) {
      return offline ? ["install", "--offline"] : ["install"];
    },
    addArgs(packages, { dev } = {}) {
      return ["install", ...(dev ? ["--save-dev"] : ["--save"]), ...packages];
    },
    runScriptArgs(script, scriptArgs = []) {
      return scriptArgs.length > 0 ? ["run", script, "--", ...scriptArgs] : ["run", script];
    },
  },
  yarn: {
    id: "yarn",
    installArgs({ offline } = {}) {
      return offline ? ["install", "--offline"] : ["install"];
    },
    addArgs(packages, { dev } = {}) {
      return ["add", ...(dev ? ["--dev"] : []), ...packages];
    },
    runScriptArgs(script, scriptArgs = []) {
      return scriptArgs.length > 0 ? ["run", script, ...scriptArgs] : ["run", script];
    },
  },
  bun: {
    id: "bun",
    installArgs() {
      return ["install"];
    },
    addArgs(packages, { dev } = {}) {
      return ["add", ...(dev ? ["-d"] : []), ...packages];
    },
    runScriptArgs(script, scriptArgs = []) {
      return ["run", script, ...scriptArgs];
    },
  },
};

export function getPackageManagerAdapter(manager: PackageManager): PackageManagerAdapter {
  return ADAPTERS[manager];
}

export type RunPackageManagerResult = {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
};

export type RunPackageManagerInput = {
  manager: PackageManager;
  args: readonly string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  /** When true, inherit stdio for live progress (tests typically keep this false). */
  inheritStdio?: boolean;
};

/**
 * Resolve package-manager spawn argv.
 *
 * On Windows, Node refuses to spawn `.cmd`/`.bat` without a shell (CVE-2024-27980 →
 * `EINVAL`). Prefer `cmd.exe /d /s /c <manager> …` over `shell: true` to avoid DEP0190
 * on Node 24+. Arguments must stay program-authored (no unsanitized user shell text).
 */
export function resolvePackageManagerSpawn(
  manager: PackageManager,
  args: readonly string[] = [],
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === "win32") {
    return {
      command: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", manager, ...args],
    };
  }
  return { command: manager, args: [...args] };
}

/**
 * Spawn a package manager with an argv array (never a shell string) to avoid injection.
 */
export function runPackageManager(input: RunPackageManagerInput): Promise<RunPackageManagerResult> {
  const invocation = resolvePackageManagerSpawn(input.manager, input.args);
  const options: SpawnOptions = {
    cwd: input.cwd,
    env: input.env ?? process.env,
    shell: false,
    stdio: input.inheritStdio ? "inherit" : ["ignore", "pipe", "pipe"],
    windowsHide: true,
  };

  return new Promise((resolve, reject) => {
    if (input.signal?.aborted) {
      reject(
        Object.assign(new Error("Package manager invocation cancelled."), { code: "ABORT_ERR" }),
      );
      return;
    }

    const child = spawn(invocation.command, invocation.args, options);
    let stdout = "";
    let stderr = "";

    if (child.stdout) {
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk;
      });
    }
    if (child.stderr) {
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk;
      });
    }

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    input.signal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (error) => {
      input.signal?.removeEventListener("abort", onAbort);
      reject(error);
    });
    child.on("close", (code, signal) => {
      input.signal?.removeEventListener("abort", onAbort);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

export type InstallDependencies = (input: {
  manager: PackageManager;
  cwd: string;
  offline?: boolean;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  inheritStdio?: boolean;
}) => Promise<RunPackageManagerResult>;

export async function installDependencies(input: {
  manager: PackageManager;
  cwd: string;
  offline?: boolean;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  inheritStdio?: boolean;
}): Promise<RunPackageManagerResult> {
  const adapter = getPackageManagerAdapter(input.manager);
  return runPackageManager({
    manager: input.manager,
    args: adapter.installArgs({ offline: input.offline }),
    cwd: input.cwd,
    env: input.env,
    signal: input.signal,
    inheritStdio: input.inheritStdio,
  });
}
