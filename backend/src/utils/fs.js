const fs = require('fs/promises');

async function ensureDirectory(directoryPath) {
  await fs.mkdir(directoryPath, {recursive: true});
}

async function writeJson(filePath, value) {
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

module.exports = {
  ensureDirectory,
  writeJson
};

