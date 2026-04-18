const fs = require('fs/promises');
const path = require('path');
const {spawn} = require('child_process');
const {
  definitionsDir,
  generatedTsxArchiveDir,
  videosDir,
  remotionDir,
  remotionEntry,
  remotionGeneratedFile,
  publicBackendUrl
} = require('../config');
const {ensureDirectory, writeJson} = require('../utils/fs');
const {createGeneratedTsx} = require('./tsxGenerator');

async function prepareAssets(id, definition) {
  await Promise.all([
    ensureDirectory(definitionsDir),
    ensureDirectory(generatedTsxArchiveDir),
    ensureDirectory(videosDir)
  ]);

  const definitionPath = path.join(definitionsDir, `${id}.json`);
  const archiveTsxPath = path.join(generatedTsxArchiveDir, `${id}.tsx`);
  const remotionTsx = createGeneratedTsx(definition);

  await Promise.all([
    writeJson(definitionPath, definition),
    fs.writeFile(archiveTsxPath, remotionTsx, 'utf8'),
    fs.writeFile(remotionGeneratedFile, remotionTsx, 'utf8')
  ]);
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: {...process.env, ...options.env},
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({stdout, stderr});
        return;
      }

      reject(new Error(`Render command failed with code ${code}\n${stderr || stdout}`));
    });
  });
}

async function renderVideo(id) {
  const outputPath = path.join(videosDir, `${id}.mp4`);
  const remotionBinary = path.join(remotionDir, 'node_modules', '.bin', 'remotion');
  const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || process.env.PUPPETEER_EXECUTABLE_PATH;
  const renderArgs = ['render', remotionEntry, 'GeneratedVideo', outputPath];

  if (browserExecutable) {
    renderArgs.push(`--browser-executable=${browserExecutable}`);
  }

  await runCommand(remotionBinary, renderArgs, {
    cwd: remotionDir
  });

  return {
    outputPath,
    videoUrl: `${publicBackendUrl}/videos/${id}.mp4`
  };
}

async function generateAndRenderVideo(id, definition) {
  await prepareAssets(id, definition);
  return renderVideo(id);
}

module.exports = {
  generateAndRenderVideo
};
