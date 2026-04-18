const path = require('path');
const fs = require('fs');
const ffmpegPath = require('ffmpeg-static');
const ffprobe = require('ffprobe-static');
const {getDefaultVoiceId} = require('./data/voices');

const projectRoot = path.resolve(__dirname, '..');
const defaultPythonPath = fs.existsSync('/opt/venv/bin/python') ? '/opt/venv/bin/python' : 'python3';
const resolvedPythonPath =
  process.env.PYTHON_PATH && fs.existsSync(process.env.PYTHON_PATH) ? process.env.PYTHON_PATH : defaultPythonPath;
const resolveBinary = (preferredPath, fallbackCommand) => {
  if (preferredPath && fs.existsSync(preferredPath)) {
    return preferredPath;
  }

  return fallbackCommand;
};

module.exports = {
  port: Number(process.env.PORT || 3001),
  publicBackendUrl: process.env.PUBLIC_BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`,
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  pexelsApiKey: process.env.PEXELS_API_KEY || '',
  pexelsApiBaseUrl: 'https://api.pexels.com/videos',
  pythonPath: resolvedPythonPath,
  kokoroVoice: getDefaultVoiceId(process.env.KOKORO_VOICE || 'af_sarah'),
  kokoroLanguage: process.env.KOKORO_LANGUAGE || 'en-us',
  kokoroSpeed: Number(process.env.KOKORO_SPEED || 1),
  kokoroProvider: process.env.KOKORO_PROVIDER || 'auto',
  kokoroScriptPath: path.join(projectRoot, 'server', 'tts_kokoro.py'),
  museTalkPythonPath:
    process.env.MUSE_TALK_PYTHON_PATH && fs.existsSync(process.env.MUSE_TALK_PYTHON_PATH)
      ? process.env.MUSE_TALK_PYTHON_PATH
      : resolvedPythonPath,
  museTalkRoot: process.env.MUSE_TALK_ROOT || path.join(projectRoot, 'MuseTalk'),
  museTalkAvatarImage:
    process.env.MUSE_TALK_AVATAR_IMAGE || path.join(projectRoot, 'assets', 'narrator', 'avatar.png'),
  museTalkVersion: process.env.MUSE_TALK_VERSION || 'v15',
  museTalkFps: Number(process.env.MUSE_TALK_FPS || 10),
  museTalkBatchSize: Number(process.env.MUSE_TALK_BATCH_SIZE || 1),
  museTalkBBoxShift: Number(process.env.MUSE_TALK_BBOX_SHIFT || 0),
  museTalkExtraMargin: Number(process.env.MUSE_TALK_EXTRA_MARGIN || 10),
  museTalkUseFloat16: String(process.env.MUSE_TALK_USE_FLOAT16 || 'false').toLowerCase() === 'true',
  narratorSegmentSeconds: Number(process.env.NARRATOR_SEGMENT_SECONDS || 2),
  narratorOverlayWidthVideo: Number(process.env.NARRATOR_OVERLAY_WIDTH_VIDEO || 220),
  narratorOverlayWidthReel: Number(process.env.NARRATOR_OVERLAY_WIDTH_REEL || 180),
  projectRoot,
  videosDir: path.join(projectRoot, 'videos'),
  tempDir: path.join(projectRoot, 'temp'),
  assetsDir: path.join(projectRoot, 'assets'),
  backgroundMusicPath: path.join(projectRoot, 'assets', 'music', 'background.mp3'),
  ffmpegPath: resolveBinary(ffmpegPath, 'ffmpeg'),
  ffprobePath: resolveBinary(ffprobe.path, 'ffprobe'),
  outputWidth: 1280,
  outputHeight: 720,
  fps: 30
};
