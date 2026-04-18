const path = require('path');
const fs = require('fs/promises');
const {pexelsApiKey, pexelsApiBaseUrl} = require('../config');
const {fetchJson, downloadFile, withRetry} = require('../utils/http');
const {runFfmpeg} = require('../utils/ffmpeg');

function getOutputConfig(outputFormat = 'reel') {
  if (outputFormat === 'video') {
    return {
      width: 1280,
      height: 720,
      orientation: 'landscape'
    };
  }

  return {
    width: 1080,
    height: 1920,
    orientation: 'portrait'
  };
}

function pickVideoFile(video, outputFormat = 'reel') {
  const {width: targetWidth, height: targetHeight} = getOutputConfig(outputFormat);

  return (video.video_files || [])
    .filter((file) => file.file_type === 'video/mp4')
    .sort((a, b) => {
      const aScore = Math.abs((a.width || targetWidth) - targetWidth) + Math.abs((a.height || targetHeight) - targetHeight);
      const bScore = Math.abs((b.width || targetWidth) - targetWidth) + Math.abs((b.height || targetHeight) - targetHeight);
      return aScore - bScore;
    })[0];
}

function scoreVideo(video, targetDuration, outputFormat) {
  const durationPenalty = Math.abs((video.duration || targetDuration) - targetDuration);
  const width = pickVideoFile(video, outputFormat)?.width || 0;
  return (width / 100) - durationPenalty;
}

async function searchPexelsVideos(keywords, duration, outputFormat = 'reel') {
  if (!pexelsApiKey) {
    throw new Error('PEXELS_API_KEY is missing.');
  }

  const {orientation} = getOutputConfig(outputFormat);
  const query = encodeURIComponent(keywords.join(' '));
  const url = `${pexelsApiBaseUrl}/search?query=${query}&per_page=12&orientation=${orientation}&size=large`;
  const response = await fetchJson(url, {
    headers: {
      Authorization: pexelsApiKey
    }
  });

  const videos = (response.videos || [])
    .filter((video) => pickVideoFile(video, outputFormat))
    .sort((a, b) => scoreVideo(b, duration, outputFormat) - scoreVideo(a, duration, outputFormat));

  if (!videos.length) {
    throw new Error(`No stock footage found for keywords: ${keywords.join(', ')}`);
  }

  return videos;
}

async function normalizeClip(sourcePath, outputPath, duration, outputFormat = 'reel') {
  const {width, height} = getOutputConfig(outputFormat);

  await runFfmpeg([
    '-y',
    '-stream_loop',
    '-1',
    '-i',
    sourcePath,
    '-t',
    String(duration),
    '-vf',
    `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30,format=yuv420p`,
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    outputPath
  ]);
}

async function fetchStockVideo({scene, sceneIndex, tempJobDir, log, outputFormat = 'reel'}) {
  const downloadsDir = path.join(tempJobDir, 'downloads');
  const clipsDir = path.join(tempJobDir, 'clips');

  await fs.mkdir(downloadsDir, {recursive: true});
  await fs.mkdir(clipsDir, {recursive: true});

  const sceneLabel = `scene-${String(sceneIndex + 1).padStart(2, '0')}`;
  const searchTerms = [...(scene.keywords || []), scene.visual].filter(Boolean).slice(0, 5);

  log('visuals', `Searching stock footage for ${sceneLabel}: ${searchTerms.join(', ')}`);

  const candidates = await searchPexelsVideos(searchTerms, scene.duration, outputFormat);
  let selected = null;
  let normalizedPath = null;

  for (const candidate of candidates.slice(0, 5)) {
    const file = pickVideoFile(candidate, outputFormat);

    if (!file?.link) {
      continue;
    }

    const sourcePath = path.join(downloadsDir, `${sceneLabel}-source.mp4`);
    const outputPath = path.join(clipsDir, `${sceneLabel}.mp4`);

    try {
      await withRetry(() => downloadFile(file.link, sourcePath), 3);
      await normalizeClip(sourcePath, outputPath, scene.duration, outputFormat);
      selected = candidate;
      normalizedPath = outputPath;
      break;
    } catch (error) {
      log('visuals', `Retrying stock clip for ${sceneLabel}: ${error.message}`);
    }
  }

  if (!selected || !normalizedPath) {
    throw new Error(`Unable to prepare stock footage for ${sceneLabel}.`);
  }

  return {
    sceneIndex,
    path: normalizedPath,
    duration: scene.duration,
    visualType: 'stock',
    outputFormat,
    source: {
      id: selected.id,
      url: selected.url,
      image: selected.image,
      user: selected.user
    }
  };
}

module.exports = {
  fetchStockVideo
};
