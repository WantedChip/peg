import { spawn, execSync } from 'node:child_process';

const processes = [];
let shuttingDown = false;

function terminateProcess(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
      return;
    } catch {
      // Fall back to child.kill() if taskkill fails
    }
  }
  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore process already exited
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of processes) {
    terminateProcess(child);
  }
  process.exit(exitCode);
}

function launch(name, args) {
  const child = spawn(process.execPath, ['scripts/runner.js', ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  processes.push(child);

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      const exitCode = typeof code === 'number' ? code : signal ? 1 : 0;
      console.log(`[dev:all] ${name} exited (${signal ?? code ?? 0}); stopping remaining processes.`);
      shutdown(exitCode);
    }
  });

  return child;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

launch('worker:dev', ['wrangler', 'dev', '--port', '8787']);
launch('vite', ['vite']);
