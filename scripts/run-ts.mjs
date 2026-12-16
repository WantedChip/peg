import path from 'node:path';
import { createServer } from 'vite';

/**
 * Executes a TypeScript script through Vite's SSR module loader (`ssrLoadModule`)
 * so TS and JSON imports resolve reliably under standard Node without `vite-node`.
 */
async function main() {
  const rawArgs = process.argv.slice(2);
  let scriptPath = null;
  const scriptArgs = [];

  for (let i = 0; i < rawArgs.length; i += 1) {
    const arg = rawArgs[i];
    if (!scriptPath && arg === '--script' && rawArgs[i + 1]) {
      scriptPath = rawArgs[i + 1];
      i += 1;
    } else if (!scriptPath && !arg.startsWith('-')) {
      scriptPath = arg;
    } else {
      scriptArgs.push(arg);
    }
  }

  if (!scriptPath) {
    console.error('Usage: node scripts/run-ts.mjs <script.ts> [...args]');
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), scriptPath);
  const relativePosix = path.relative(process.cwd(), resolvedPath).split(path.sep).join('/');

  process.argv = [process.execPath, resolvedPath, ...scriptArgs];

  const server = await createServer({
    configFile: false,
    resolve: {
      preserveSymlinks: true,
    },
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });

  try {
    await server.ssrLoadModule(`/${relativePosix}`);
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
