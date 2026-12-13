// The deploy image overlays these files on public/. Local development can
// keep serving the original ES modules directly from the same URLs.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const outdir = '.local/client';
const { metafile } = await build({
  entryPoints: ['public/app.js', 'public/view3d.js'],
  outdir, bundle: true, splitting: true, format: 'esm', target: 'es2022',
  minify: true, metafile: true, logLevel: 'info',
  // Keep the independently started feed a single module instance, and
  // leave Three's two cacheable vendor files on the Walk-only path.
  external: ['./village-connection.js', '/vendor/*'],
  plugins: [{
    name: 'village-urls',
    setup(builder) {
      builder.onResolve({ filter: /^\// }, ({ path }) => path.startsWith('/vendor/')
        ? { path, external: true }
        : { path: resolve(path.startsWith('/engine/') ? '.' : 'public', path.slice(1)) });
    },
  }],
});

// Request shared code alongside the entry point. The dynamic Walk import
// and all of its exclusive dependencies stay off the initial page load.
const entry = metafile.outputs[outdir + '/app.js'];
const links = entry.imports.filter(i => !i.external && i.kind === 'import-statement')
  .map(i => '<link rel="modulepreload" href="/' + basename(i.path) + '">');
const html = await readFile('public/index.html', 'utf8');
await writeFile(outdir + '/index.html', html.replace('<!-- shared modules -->', links.join('\n  ')));
