const fs = require('fs/promises');
const path = require('path');

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, {recursive: true});
}

async function ensureProjectDirs(config) {
  await Promise.all([
    ensureDir(config.videosDir),
    ensureDir(config.tempDir),
    ensureDir(config.assetsDir),
    ensureDir(path.join(config.assetsDir, 'music'))
  ]);
}

async function writeJson(filePath, value) {
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

async function readJson(filePath) {
  const contents = await fs.readFile(filePath, 'utf8');
  return JSON.parse(contents);
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  ensureDir,
  ensureProjectDirs,
  readJson,
  writeJson,
  fileExists
};
