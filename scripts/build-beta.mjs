import { execFileSync } from 'node:child_process';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPwa } from './build-pwa.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist-beta');
const staging = join(root, '.dist-beta-staging');
const stagedOutput = join(staging, 'output');
await mkdir(staging).catch(error => {
  if (error.code === 'EEXIST') throw new Error('Un’altra build beta è in corso o è stata interrotta. Verifica prima di riavviare.');
  throw error;
});

try {
  // Invalidate the previous local output before compiling this release.
  await rm(output, { recursive: true, force: true });
  execFileSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'], {
    cwd: root,
    stdio: 'inherit',
  });
  const { build } = await import('vite');
  await build({ root, mode: 'beta', build: { outDir: stagedOutput } });
  await buildPwa(stagedOutput);
  await rename(stagedOutput, output);
  console.log('Build beta completata in dist-beta/.');
} finally {
  await rm(staging, { recursive: true, force: true });
}
