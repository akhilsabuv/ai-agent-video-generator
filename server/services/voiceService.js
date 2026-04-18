const fs = require('fs/promises');
const path = require('path');
const {spawn} = require('child_process');
const {
  pythonPath,
  kokoroVoice,
  kokoroLanguage,
  kokoroSpeed,
  kokoroProvider,
  kokoroScriptPath
} = require('../config');
const {getVoiceById, getDefaultVoiceId} = require('../data/voices');
const {ensureDir, fileExists} = require('../utils/fs');
const {runFfmpeg} = require('../utils/ffmpeg');
const {voiceCatalog} = require('../data/voices');
const {processRegistry} = require('../state/processRegistry');

const previewGenerationCache = new Map();

function splitIntoChunks(text, maxLength = 350) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
      continue;
    }

    if (`${current} ${sentence}`.length <= maxLength) {
      current = `${current} ${sentence}`;
      continue;
    }

    chunks.push(current);
    current = sentence;
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.length ? chunks : [text.trim()];
}

function runPython(args, {onStdout, onStderr, jobId, stage} = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonPath, args, {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PIP_BREAK_SYSTEM_PACKAGES: '1'
      }
    });
    processRegistry.registerProcess(jobId, stage || 'voice', child);

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdout += text;
      onStdout?.(text);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      onStderr?.(text);
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({stdout, stderr});
        return;
      }

      reject(new Error(`Kokoro TTS failed with code ${code}\n${stderr || stdout}`));
    });
  });
}

async function generateChunkWav(text, outputPath, voiceId, options = {}) {
  const selectedVoice = getVoiceById(voiceId)?.id || getDefaultVoiceId(kokoroVoice);

  await runPython([
    kokoroScriptPath,
    '--text',
    text,
    '--output',
    outputPath,
    '--voice',
    selectedVoice,
    '--lang',
    kokoroLanguage,
    '--speed',
    String(kokoroSpeed),
    '--provider',
    kokoroProvider
  ], options);
}

async function writeConcatManifest(paths, outputPath) {
  const lines = paths.map((filePath) => `file '${filePath.replace(/'/g, "'\\''")}'`);
  await fs.writeFile(outputPath, `${lines.join('\n')}\n`, 'utf8');
}

async function concatWavs(wavPaths, outputPath, manifestPath) {
  await writeConcatManifest(wavPaths, manifestPath);
  await runFfmpeg([
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    manifestPath,
    '-c',
    'copy',
    outputPath
  ]);
}

async function generateVoiceover(script, outputPath, log, voiceId, progress, jobId) {
  const voiceDir = path.dirname(outputPath);
  const rawWavPath = path.join(voiceDir, 'narration.wav');
  const finalMp3Path = path.join(voiceDir, 'narration_final.mp3');
  const chunks = splitIntoChunks(script);
  const chunkWavs = [];
  const selectedVoice = getVoiceById(voiceId)?.id || getDefaultVoiceId(kokoroVoice);

  log('voice', `Generating local Kokoro narration in ${chunks.length} chunk(s) with ${selectedVoice}`);
  progress?.({
    percent: 5,
    phase: 'chunking',
    completedChunks: 0,
    totalChunks: chunks.length,
    message: `Preparing ${chunks.length} voice chunk(s)`
  });

  for (const [index, chunk] of chunks.entries()) {
    const chunkPath = path.join(voiceDir, `narration_chunk_${String(index + 1).padStart(2, '0')}.wav`);
    progress?.({
      percent: Math.max(8, Math.round((index / chunks.length) * 70)),
      phase: 'tts',
      completedChunks: index,
      totalChunks: chunks.length,
      message: `Generating chunk ${index + 1} of ${chunks.length}`
    });
    await generateChunkWav(chunk, chunkPath, selectedVoice, {jobId, stage: 'voice'});
    chunkWavs.push(chunkPath);
    progress?.({
      percent: Math.max(12, Math.round(((index + 1) / chunks.length) * 70)),
      phase: 'tts',
      completedChunks: index + 1,
      totalChunks: chunks.length,
      message: `Finished chunk ${index + 1} of ${chunks.length}`
    });
  }

  if (chunkWavs.length === 1) {
    await fs.copyFile(chunkWavs[0], rawWavPath);
  } else {
    await concatWavs(chunkWavs, rawWavPath, path.join(voiceDir, 'narration_chunks.txt'));
  }

  log('voice', 'Converting WAV to MP3');
  progress?.({
    percent: 82,
    phase: 'convert',
    completedChunks: chunks.length,
    totalChunks: chunks.length,
    message: 'Converting WAV to MP3'
  });
  await runFfmpeg([
    '-y',
    '-i',
    rawWavPath,
    '-q:a',
    '2',
    outputPath
  ]);

  log('voice', 'Normalizing narration volume');
  progress?.({
    percent: 92,
    phase: 'normalize',
    completedChunks: chunks.length,
    totalChunks: chunks.length,
    message: 'Normalizing narration volume'
  });
  await runFfmpeg([
    '-y',
    '-i',
    outputPath,
    '-filter:a',
    'loudnorm',
    finalMp3Path
  ]);

  return {
    provider: 'kokoro-local',
    voiceId: selectedVoice,
    path: finalMp3Path,
    rawWavPath
  };
}

async function ensureVoicePreview({voiceId, sampleText, outputDir}) {
  const selectedVoice = getVoiceById(voiceId)?.id || getDefaultVoiceId(kokoroVoice);
  const previewDir = path.join(outputDir, selectedVoice);
  const rawMp3Path = path.join(previewDir, 'preview.mp3');
  const finalMp3Path = path.join(previewDir, 'preview_final.mp3');

  await ensureDir(previewDir);

  if (await fileExists(finalMp3Path)) {
    return {
      voiceId: selectedVoice,
      path: finalMp3Path
    };
  }

  if (previewGenerationCache.has(selectedVoice)) {
    return previewGenerationCache.get(selectedVoice);
  }

  const generationPromise = (async () => {
    const wavPath = path.join(previewDir, 'preview.wav');
    await generateChunkWav(sampleText, wavPath, selectedVoice);

    await runFfmpeg([
      '-y',
      '-i',
      wavPath,
      '-q:a',
      '2',
      rawMp3Path
    ]);

    await runFfmpeg([
      '-y',
      '-i',
      rawMp3Path,
      '-filter:a',
      'loudnorm',
      finalMp3Path
    ]);

    return {
      voiceId: selectedVoice,
      path: finalMp3Path
    };
  })();

  previewGenerationCache.set(selectedVoice, generationPromise);

  try {
    return await generationPromise;
  } finally {
    previewGenerationCache.delete(selectedVoice);
  }
}

async function ensureAllVoicePreviews(outputDir, logger = console) {
  for (const voice of voiceCatalog) {
    try {
      await ensureVoicePreview({
        voiceId: voice.id,
        sampleText: voice.sample,
        outputDir
      });
      logger.log(`[voice-preview] Ready: ${voice.id}`);
    } catch (error) {
      logger.error(`[voice-preview] Failed for ${voice.id}: ${error.message}`);
    }
  }
}

module.exports = {
  generateVoiceover,
  ensureVoicePreview,
  ensureAllVoicePreviews
};
