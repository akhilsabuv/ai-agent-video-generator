const path = require('path');
const fs = require('fs/promises');
const {publicBackendUrl, tempDir, videosDir} = require('../config');
const {jobStore} = require('../state/jobStore');
const {ensureDir, ensureProjectDirs, writeJson, readJson, fileExists} = require('../utils/fs');
const {generateScriptPackage} = require('./scriptService');
const {generateVisual} = require('./visualService');
const {generateVoiceover} = require('./voiceService');
const {generateNarratorVideo, createNarratorBypass} = require('./narratorService');
const {createSubtitlesFile} = require('./subtitleService');
const {assembleVideo} = require('./videoAssemblyService');

const resumeStages = ['script', 'visuals', 'voice', 'narrator', 'subtitles', 'assembly'];

function createCancelledError() {
  const error = new Error('Generation cancelled.');
  error.code = 'JOB_CANCELLED';
  return error;
}

function ensureJobActive(jobId) {
  if (jobStore.isCancelled(jobId)) {
    throw createCancelledError();
  }
}

function getStageIndex(stage) {
  return Math.max(0, resumeStages.indexOf(stage));
}

async function readRequiredJson(filePath, label) {
  if (!(await fileExists(filePath))) {
    throw new Error(`Cannot resume from this stage because ${label} is missing.`);
  }

  return readJson(filePath);
}

async function ensureRequiredFile(filePath, label) {
  if (!(await fileExists(filePath))) {
    throw new Error(`Cannot resume from this stage because ${label} is missing.`);
  }
}

async function generateScriptPreview({
  jobId,
  prompt,
  mode,
  targetDuration = 45,
  outputFormat = 'reel',
  voiceId = 'af_sarah',
  narratorEnabled = false
}) {
  await ensureProjectDirs(require('../config'));

  const tempJobDir = path.join(tempDir, jobId);
  const scriptPackagePath = path.join(tempJobDir, 'script-package.json');
  await ensureDir(tempJobDir);

  const log = (stage, message) => jobStore.appendLog(jobId, stage, message);
  const setStageProgress = (stage, data) => jobStore.setProgress(jobId, stage, data);

  ensureJobActive(jobId);
  log('script', 'Generating script and scene plan');
  setStageProgress('script', {percent: 20, state: 'active', message: 'Generating script and scene plan'});
  const scriptPackage = await generateScriptPackage(prompt, targetDuration);
  ensureJobActive(jobId);

  if (!scriptPackage.script || !scriptPackage.scenes.length) {
    throw new Error('Script generation returned empty content.');
  }

  await writeJson(scriptPackagePath, scriptPackage);
  setStageProgress('script', {percent: 100, state: 'done', message: 'Script ready for approval'});
  jobStore.awaitApproval(jobId, {
    preview: {
      script: scriptPackage.script,
      scenes: scriptPackage.scenes,
      targetDuration,
      outputFormat,
      voiceId,
      narratorEnabled
    }
  });

  return {
    jobId,
    prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    script: scriptPackage.script,
    scenes: scriptPackage.scenes,
    approvalRequired: true,
    logs: jobStore.get(jobId)?.logs || []
  };
}

async function runVideoPipeline({
  jobId,
  prompt,
  mode,
  targetDuration = 45,
  outputFormat = 'reel',
  voiceId = 'af_sarah',
  narratorEnabled = false,
  startFrom = 'script'
}) {
  await ensureProjectDirs(require('../config'));

  const tempJobDir = path.join(tempDir, jobId);
  const outputDir = path.join(videosDir, jobId);
  const metadataPath = path.join(outputDir, 'metadata.json');
  const scriptPackagePath = path.join(tempJobDir, 'script-package.json');
  const visualsPath = path.join(tempJobDir, 'visuals.json');
  const voiceoverPath = path.join(tempJobDir, 'voiceover.json');
  const narratorPackagePath = path.join(tempJobDir, 'narrator.json');
  const narrationPath = path.join(tempJobDir, 'narration.mp3');
  const subtitlesPath = path.join(tempJobDir, 'subtitles.srt');
  const startIndex = getStageIndex(startFrom);

  await ensureDir(tempJobDir);
  await ensureDir(outputDir);

  const log = (stage, message) => jobStore.appendLog(jobId, stage, message);
  const setStageProgress = (stage, data) => jobStore.setProgress(jobId, stage, data);

  let scriptPackage;
  let clipMetadata = [];
  let voiceover;
  let narrator = createNarratorBypass();

  if (startIndex > getStageIndex('script')) {
    scriptPackage = await readRequiredJson(scriptPackagePath, 'the saved script package');
    log('script', `Reusing saved script package to resume from ${startFrom}`);
    setStageProgress('script', {percent: 100, state: 'done', message: 'Saved script reused'});
  } else {
    ensureJobActive(jobId);
    log('script', 'Generating script and scene plan');
    setStageProgress('script', {percent: 20, state: 'active', message: 'Generating script and scene plan'});
    scriptPackage = await generateScriptPackage(prompt, targetDuration);
    ensureJobActive(jobId);

    if (!scriptPackage.script || !scriptPackage.scenes.length) {
      throw new Error('Script generation returned empty content.');
    }

    await writeJson(scriptPackagePath, scriptPackage);
    setStageProgress('script', {percent: 100, state: 'done', message: 'Script generated'});
  }

  if (startIndex > getStageIndex('visuals')) {
    clipMetadata = await readRequiredJson(visualsPath, 'the saved visuals package');
    log('visuals', `Reusing saved visuals to resume from ${startFrom}`);
    setStageProgress('visuals', {percent: 100, state: 'done', message: 'Saved visuals reused'});
  } else {
    ensureJobActive(jobId);
    log('visuals', `Preparing scene visuals in ${mode} mode for ${outputFormat} output`);
    setStageProgress('visuals', {percent: 10, state: 'active', message: 'Preparing scene visuals'});

    for (const [sceneIndex, scene] of scriptPackage.scenes.entries()) {
      ensureJobActive(jobId);
      const clip = await generateVisual(scene, mode, {
        scene,
        mode,
        outputFormat,
        sceneIndex,
        tempJobDir,
        log
      });

      clipMetadata.push(clip);
    }

    await writeJson(visualsPath, clipMetadata);
    setStageProgress('visuals', {percent: 100, state: 'done', message: 'Visuals ready'});
  }

  if (startIndex > getStageIndex('voice')) {
    voiceover = await readRequiredJson(voiceoverPath, 'the saved voiceover package');
    await ensureRequiredFile(voiceover.path, 'the saved narration audio');
    log('voice', `Reusing saved narration to resume from ${startFrom}`);
    setStageProgress('voice', {percent: 100, state: 'done', message: 'Saved narration reused'});
  } else {
    ensureJobActive(jobId);
    log('voice', 'Generating narration audio');
    setStageProgress('voice', {percent: 2, state: 'active', message: 'Starting voice generation'});
    voiceover = await generateVoiceover(
      scriptPackage.script,
      narrationPath,
      log,
      voiceId,
      (data) =>
        setStageProgress('voice', {
          ...data,
          state: 'active'
        }),
      jobId
    );
    await writeJson(voiceoverPath, voiceover);
    setStageProgress('voice', {percent: 100, state: 'done', message: 'Narration ready'});
  }

  if (!narratorEnabled) {
    narrator = createNarratorBypass();
    log('narrator', 'Narrator disabled; skipping MuseTalk render');
    setStageProgress('narrator', {percent: 100, state: 'done', message: 'Narrator skipped'});
  } else if (startIndex > getStageIndex('narrator')) {
    narrator = await readRequiredJson(narratorPackagePath, 'the saved narrator package');
    await ensureRequiredFile(narrator.path, 'the saved narrator video');
    log('narrator', `Reusing saved narrator video to resume from ${startFrom}`);
    setStageProgress('narrator', {percent: 100, state: 'done', message: 'Saved narrator reused'});
  } else {
    ensureJobActive(jobId);
    setStageProgress('narrator', {percent: 2, state: 'active', message: 'Starting MuseTalk narrator'});
    try {
      narrator = await generateNarratorVideo({
        audioPath: voiceover.rawWavPath || voiceover.path,
        tempJobDir,
        jobId,
        log,
        progress: (data) =>
          setStageProgress('narrator', {
            ...data,
            state: 'active'
          })
      });
      await writeJson(narratorPackagePath, narrator);
      setStageProgress('narrator', {percent: 100, state: 'done', message: 'Narrator ready'});
    } catch (error) {
      narrator = createNarratorBypass();
      narrator.provider = 'musetalk-fallback-none';
      narrator.error = error.message || 'Narrator render failed.';
      log('narrator', `MuseTalk unavailable, continuing without narrator: ${narrator.error}`);
      await writeJson(narratorPackagePath, narrator);
      setStageProgress('narrator', {
        percent: 100,
        state: 'failed',
        message: 'Narrator unavailable; continuing without narrator'
      });
    }
  }

  if (startIndex > getStageIndex('subtitles')) {
    await ensureRequiredFile(subtitlesPath, 'the saved subtitles file');
    log('subtitles', `Reusing saved subtitles to resume from ${startFrom}`);
    setStageProgress('subtitles', {percent: 100, state: 'done', message: 'Saved subtitles reused'});
  } else {
    ensureJobActive(jobId);
    log('subtitles', 'Creating subtitle file');
    setStageProgress('subtitles', {percent: 35, state: 'active', message: 'Creating subtitle file'});
    await createSubtitlesFile(scriptPackage.scenes, subtitlesPath);
    setStageProgress('subtitles', {percent: 100, state: 'done', message: 'Subtitles ready'});
  }

  ensureJobActive(jobId);
  setStageProgress('assembly', {percent: 20, state: 'active', message: 'Assembling final video'});
  const assembled = await assembleVideo({
    clipPaths: clipMetadata.map((clip) => clip.path),
    narrationPath: voiceover.path,
    narrator,
    subtitlesPath,
    outputDir,
    tempJobDir,
    log,
    outputFormat
  });

  const videoUrl = `${publicBackendUrl}/videos/${jobId}/final.mp4`;
  const downloadUrl = `${publicBackendUrl}/downloads/${jobId}/final.mp4`;
  const subtitlesUrl = `${publicBackendUrl}/videos/${jobId}/subtitles.srt`;
  const subtitlesDownloadUrl = `${publicBackendUrl}/downloads/${jobId}/subtitles.srt`;
  const filesUrl = `${publicBackendUrl}/jobs/${jobId}/files`;
  const finalVideoStats = await fs.stat(assembled.finalPath);
  const videoFormat = path.extname(assembled.finalPath).replace('.', '').toUpperCase() || 'MP4';
  const videoSizeBytes = finalVideoStats.size;

  const metadata = {
    id: jobId,
    prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    scriptPackage,
    voiceover,
    narrator,
    visuals: clipMetadata,
    subtitlesPath: assembled.finalSubtitlesPath,
    subtitlesUrl,
    subtitlesDownloadUrl,
    filesUrl,
    finalVideoPath: assembled.finalPath,
    videoFormat,
    videoSizeBytes,
    duration: assembled.duration,
    createdAt: new Date().toISOString()
  };

  await writeJson(metadataPath, metadata);

  ensureJobActive(jobId);
  setStageProgress('assembly', {percent: 100, state: 'done', message: 'Final video assembled'});
  jobStore.complete(jobId, {
    result: {
      finalVideoPath: assembled.finalPath,
      videoUrl,
      downloadUrl,
      subtitlesUrl,
      subtitlesDownloadUrl,
      filesUrl,
      metadataPath,
      videoFormat,
      videoSizeBytes
    }
  });

  return {
    jobId,
    prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    script: scriptPackage.script,
    scenes: scriptPackage.scenes,
    voiceProvider: voiceover.provider,
    selectedVoiceId: voiceover.voiceId || voiceId,
    narratorProvider: narrator.provider,
    narratorVideoPath: narrator.path || '',
    finalVideoPath: assembled.finalPath,
    videoFormat,
    videoSizeBytes,
    videoUrl,
    downloadUrl,
    subtitlesUrl,
    subtitlesDownloadUrl,
    filesUrl,
    metadataPath,
    duration: assembled.duration,
    logs: jobStore.get(jobId)?.logs || []
  };
}

module.exports = {
  generateScriptPreview,
  runVideoPipeline
};
