import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const BLOCKED_PATHS = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
  '/apply_patch2.py',
  '/index.html.bak',
]);

app.use((req, res, next) => {
  const normalized = path.posix.normalize(req.path);
  const segments = normalized.split('/').filter(Boolean);
  const hasHiddenSegment = segments.some(seg => seg.startsWith('.'));
  if (
    BLOCKED_PATHS.has(normalized) ||
    hasHiddenSegment ||
    normalized === '/tests' ||
    normalized.startsWith('/tests/') ||
    normalized === '/node_modules' ||
    normalized.startsWith('/node_modules/') ||
    normalized.endsWith('.bak') ||
    normalized.endsWith('.py')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(__dirname, { dotfiles: 'ignore' }));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
