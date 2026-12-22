import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWatch = process.argv.includes('--watch');

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: isWatch,
  minify: !isWatch,
  external: ['electron'],
  alias: {
    '@shared': path.resolve(rootDir, 'src/shared'),
    '@core': path.resolve(rootDir, 'src/core'),
  },
};

const configs = [
  {
    ...commonOptions,
    entryPoints: [path.resolve(rootDir, 'src/main/index.ts')],
    outfile: path.resolve(rootDir, 'dist-electron/main.cjs'),
  },
  {
    ...commonOptions,
    entryPoints: [path.resolve(rootDir, 'src/preload/index.ts')],
    outfile: path.resolve(rootDir, 'dist-electron/preload.cjs'),
  },
  {
    ...commonOptions,
    entryPoints: [path.resolve(rootDir, 'src/core/workers/scanWorker.ts')],
    outfile: path.resolve(rootDir, 'dist-electron/scanWorker.cjs'),
  },
];

async function run() {
  if (isWatch) {
    const contexts = await Promise.all(configs.map((cfg) => esbuild.context(cfg)));
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('[PureDisk] Watching Electron main & preload bundles...');
  } else {
    await Promise.all(configs.map((cfg) => esbuild.build(cfg)));
    console.log('[PureDisk] Built Electron main & preload bundles.');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
