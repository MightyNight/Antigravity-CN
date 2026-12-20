import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '2.1.0';
const zipName = `Antigravity-CN-v${version}.zip`;

const distDir = path.join(rootDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outZip = path.join(distDir, zipName);
if (fs.existsSync(outZip)) fs.unlinkSync(outZip);

const includeItems = [
  'plugin.json',
  'mcp_config.json',
  'hooks.json',
  'package.json',
  'package-lock.json',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'README.md',
  'README.en.md',
  'CHANGELOG.md',
  'install.ps1',
  'install.sh',
  '一键安装.bat',
  'assets',
  'app',
  'core',
  'hooks',
  'scripts',
  'server',
  'skills',
];

const stageDir = path.join(os.tmpdir(), `antigravity-cn-release-${process.pid}-${Date.now()}`);
const stageRoot = path.join(stageDir, 'Antigravity-CN');
fs.mkdirSync(stageRoot, { recursive: true });

try {
  for (const item of includeItems) {
    const src = path.join(rootDir, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(stageRoot, item);
    fs.cpSync(src, dst, {
      recursive: true,
      filter: (srcPath) => {
        const base = path.basename(srcPath);
        if (base === '.data' || base === '.git' || base === 'node_modules') return false;
        if (/\.(log|err|tmp|bak)$/i.test(base)) return false;
        if (path.relative(rootDir, srcPath).replace(/\\/g, '/') === 'scripts/build-dict.mjs') return false;
        return true;
      },
    });
  }

  // Normalize script encodings & line endings in stageRoot so Release ZIP works on any OS/locale
  const normalizeStagedScripts = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        normalizeStagedScripts(full);
        continue;
      }
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.bat') || lower.endsWith('.cmd')) {
        const raw = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
        const crlf = raw.replace(/\r?\n/g, '\r\n');
        fs.writeFileSync(full, Buffer.from(crlf, 'utf8'));
      } else if (lower.endsWith('.ps1')) {
        const raw = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
        const crlf = raw.replace(/\r?\n/g, '\r\n');
        fs.writeFileSync(full, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(crlf, 'utf8')]));
      } else if (lower.endsWith('.sh')) {
        const raw = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
        const lf = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        fs.writeFileSync(full, Buffer.from(lf, 'utf8'));
      }
    }
  };
  normalizeStagedScripts(stageRoot);

  if (process.platform === 'win32') {
    const psScript = `
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory('${stageRoot.replace(/'/g, "''")}', '${outZip.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $true, [System.Text.Encoding]::UTF8)
`;
    const psFile = path.join(stageDir, 'zip.ps1');
    fs.writeFileSync(psFile, psScript, 'utf8');
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psFile], { stdio: 'inherit' });
  } else {
    execFileSync('zip', ['-r', '-q', outZip, 'Antigravity-CN'], { cwd: stageDir, stdio: 'inherit' });
  }

  const sizeKB = (fs.statSync(outZip).size / 1024).toFixed(1);
  console.log(`Release archive created -> ${outZip} (${sizeKB} KB)`);

  const zipSha = crypto.createHash('sha256').update(fs.readFileSync(outZip)).digest('hex');
  const shaPath = path.join(distDir, 'SHA256SUMS.txt');
  fs.writeFileSync(shaPath, `${zipSha}  ${zipName}\n`, 'utf8');
  console.log(`SHA256SUMS.txt created -> ${shaPath} (${zipSha})`);
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
