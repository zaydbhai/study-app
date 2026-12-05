import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const hostingerDir = path.join(root, 'hostinger');
const outDir = path.join(root, 'hostinger-upload');

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory not found. Run "npm run build" first.');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 1. Copy compiled React frontend from dist/, excluding temporary chat attachment folder
fs.cpSync(distDir, outDir, {
  recursive: true,
  force: true,
  filter: (src) => {
    const rel = path.relative(distDir, src).replace(/\\/g, '/');
    return rel !== 'assets/aistudio' && !rel.startsWith('assets/aistudio/');
  },
});

// 2. Copy Hostinger .htaccess and PHP API endpoints
fs.cpSync(hostingerDir, outDir, { recursive: true, force: true });

// 3. Copy data/ and resources/ if present
const dataSrc = path.join(root, 'data');
if (fs.existsSync(dataSrc)) {
  fs.cpSync(dataSrc, path.join(outDir, 'data'), { recursive: true, force: true });
}

const resourcesSrc = path.join(root, 'resources');
if (fs.existsSync(resourcesSrc)) {
  fs.cpSync(resourcesSrc, path.join(outDir, 'resources'), { recursive: true, force: true });
}

console.log('Hostinger upload bundle created at: hostinger-upload/');
