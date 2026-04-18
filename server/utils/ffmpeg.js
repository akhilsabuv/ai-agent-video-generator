const {spawn} = require('child_process');
const {ffmpegPath, ffprobePath} = require('../config');

function runProcess(command, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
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

      reject(new Error(`${label} failed with code ${code}\n${stderr || stdout}`));
    });
  });
}

async function runFfmpeg(args) {
  return runProcess(ffmpegPath, args, 'ffmpeg');
}

async function getDuration(filePath) {
  const {stdout} = await runProcess(
    ffprobePath,
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath
    ],
    'ffprobe'
  );

  return Number.parseFloat(stdout.trim()) || 0;
}

module.exports = {
  runFfmpeg,
  getDuration
};

