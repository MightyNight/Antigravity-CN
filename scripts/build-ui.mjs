import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const htmlTemplate = fs.readFileSync(path.join(rootDir, 'app', 'index.html'), 'utf8');

const result = await build({
  entryPoints: [path.join(rootDir, 'app', 'src', 'main.ts')],
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
  platform: 'browser',
  target: 'es2022',
});

const jsCode = result.outputFiles[0].text;
const safeJsCode = jsCode.replace(/<\/script/gi, '<\\/script');
const singleFileHtml = htmlTemplate.replace(
  '<script type="module" src="./src/main.ts"></script>',
  () => `<script type="module">\n${safeJsCode}\n</script>`
);

const doctypeCount = (singleFileHtml.match(/<!DOCTYPE/gi) || []).length;
const scriptCloseCount = (singleFileHtml.match(/<\/script>/gi) || []).length;
if (doctypeCount !== 1 || scriptCloseCount !== 1) {
  throw new Error(`Invalid bundled HTML: doctypeCount=${doctypeCount}, scriptCloseCount=${scriptCloseCount}`);
}

const outDir = path.join(rootDir, 'app', 'dist');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'panel.html');
fs.writeFileSync(outPath, singleFileHtml, 'utf8');
console.log(`Bundled single-file MCP App HTML -> ${outPath} (${(singleFileHtml.length / 1024).toFixed(1)} KB)`);

const serverOutDir = path.join(rootDir, 'server', 'dist');
fs.mkdirSync(serverOutDir, { recursive: true });
const serverOutPath = path.join(serverOutDir, 'server.mjs');
await build({
  entryPoints: [path.join(rootDir, 'server', 'index.mjs')],
  bundle: true,
  minify: false,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  outfile: serverOutPath,
  banner: {
    js: 'import { createRequire as __agyCreateRequire } from "module"; const require = __agyCreateRequire(import.meta.url);',
  },
});
const serverSizeKB = (fs.statSync(serverOutPath).size / 1024).toFixed(1);
console.log(`Bundled single-file MCP Server -> ${serverOutPath} (${serverSizeKB} KB)`);
