const fs = require('fs/promises');
const path = require('path');
const {
  backgroundMusicPath,
  narratorOverlayWidthVideo,
  narratorOverlayWidthReel
} = require('../config');
const {runFfmpeg, getDuration} = require('../utils/ffmpeg');
const {fileExists} = require('../utils/fs');

function concatFileLine(filePath) {
  return `file '${filePath.replace(/'/g, "'\\''")}'`;
}

async function writeConcatManifest(clipPaths, manifestPath) {
  const manifest = clipPaths.map((clipPath) => concatFileLine(clipPath)).join('\n');
  await fs.writeFile(manifestPath, `${manifest}\n`, 'utf8');
}

async function concatVideoClips(clipPaths, outputPath, manifestPath) {
  await writeConcatManifest(clipPaths, manifestPath);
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

async function mixAudio(narrationPath, mixedAudioPath) {
  const hasMusic = await fileExists(backgroundMusicPath);

  if (!hasMusic) {
    return narrationPath;
  }

  await runFfmpeg([
    '-y',
    '-i',
    narrationPath,
    '-stream_loop',
    '-1',
    '-i',
    backgroundMusicPath,
    '-filter_complex',
    '[1:a]volume=0.12[a1];[0:a][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]',
    '-map',
    '[aout]',
    '-c:a',
    'aac',
    mixedAudioPath
  ]);

  return mixedAudioPath;
}

async function renderFinalVideo({concatVideoPath, audioPath, outputPath}) {
  await runFfmpeg([
    '-y',
    '-i',
    concatVideoPath,
    '-i',
    audioPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-shortest',
    outputPath
  ]);
}

async function renderFinalVideoWithNarrator({
  concatVideoPath,
  narrator,
  audioPath,
  outputPath,
  outputFormat = 'reel'
}) {
  const overlayMargin = outputFormat === 'video' ? 36 : 28;
  const overlayWidth = outputFormat === 'video' ? narratorOverlayWidthVideo : narratorOverlayWidthReel;

  await runFfmpeg([
    '-y',
    '-i',
    concatVideoPath,
    '-i',
    narrator.path,
    '-i',
    audioPath,
    '-filter_complex',
    `[1:v]scale=${overlayWidth}:-2[narrator];` +
      `[0:v][narrator]overlay=W-w-${overlayMargin}:H-h-${overlayMargin}:shortest=1[vout]`,
    '-map',
    '[vout]',
    '-map',
    '2:a:0',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-shortest',
    outputPath
  ]);
}

async function assembleVideo({
  clipPaths,
  narrationPath,
  narrator,
  subtitlesPath,
  outputDir,
  tempJobDir,
  log,
  outputFormat = 'reel'
}) {
  const concatManifestPath = path.join(tempJobDir, 'concat.txt');
  const concatVideoPath = path.join(tempJobDir, 'visuals.mp4');
  const mixedAudioPath = path.join(tempJobDir, 'mixed-audio.m4a');
  const finalPath = path.join(outputDir, 'final.mp4');
  const finalSubtitlesPath = path.join(outputDir, 'subtitles.srt');

  log('assembly', `Concatenating ${clipPaths.length} prepared clips`);
  await concatVideoClips(clipPaths, concatVideoPath, concatManifestPath);

  log('assembly', 'Preparing final audio mix');
  const finalAudioPath = await mixAudio(narrationPath, mixedAudioPath);

  if (narrator?.enabled && narrator?.path) {
    log('assembly', 'Rendering final MP4 with full-length narrator overlay');
    await renderFinalVideoWithNarrator({
      concatVideoPath,
      narrator,
      audioPath: finalAudioPath,
      outputPath: finalPath,
      outputFormat
    });
  } else {
    log('assembly', 'Rendering final MP4 without narrator overlay');
    await renderFinalVideo({
      concatVideoPath,
      audioPath: finalAudioPath,
      outputPath: finalPath
    });
  }

  log('assembly', 'Copying subtitles as separate SRT file');
  await fs.copyFile(subtitlesPath, finalSubtitlesPath);

  const duration = await getDuration(finalPath);

  return {
    finalPath,
    finalSubtitlesPath,
    duration,
    outputFormat
  };
}

module.exports = {
  assembleVideo
};
