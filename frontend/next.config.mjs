import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {createRequire} from 'module';

const require = createRequire(import.meta.url);
const packageJson = require('./package.json');
const frontendRoot = process.cwd();
const candidateWorkspaceRoots = [path.resolve(frontendRoot, '..'), frontendRoot];

function resolveProjectPath(...segments) {
  for (const root of candidateWorkspaceRoots) {
    const targetPath = path.join(root, ...segments);

    if (fs.existsSync(targetPath)) {
      return targetPath;
    }
  }

  return path.join(frontendRoot, ...segments);
}

function collectFiles(targetPath) {
  if (!fs.existsSync(targetPath)) {
    return [];
  }

  const stat = fs.statSync(targetPath);

  if (stat.isFile()) {
    return [targetPath];
  }

  return fs
    .readdirSync(targetPath, {withFileTypes: true})
    .flatMap((entry) => {
      const entryPath = path.join(targetPath, entry.name);

      if (entry.isDirectory()) {
        if (['node_modules', '.git', '.next', 'generated', 'videos', 'temp'].includes(entry.name)) {
          return [];
        }

        return collectFiles(entryPath);
      }

      return entry.isFile() ? [entryPath] : [];
    });
}

function createSourceFingerprint() {
  const trackedPaths = [
    resolveProjectPath('app'),
    resolveProjectPath('components'),
    resolveProjectPath('package.json'),
    resolveProjectPath('next.config.mjs'),
    resolveProjectPath('index.js'),
    resolveProjectPath('server')
  ];
  const files = trackedPaths.flatMap((targetPath) => collectFiles(targetPath)).sort();
  const hash = crypto.createHash('sha1');

  files.forEach((filePath) => {
    hash.update(path.relative(frontendRoot, filePath));
    hash.update(fs.readFileSync(filePath));
  });

  return hash.digest('hex').slice(0, 8);
}

const sourceFingerprint = createSourceFingerprint();

const nextConfig = {
  output: 'standalone',
  env: {
    NEXT_PUBLIC_APP_VERSION: `v${packageJson.version}-${sourceFingerprint}`
  }
};

export default nextConfig;
