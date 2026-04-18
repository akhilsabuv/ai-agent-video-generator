require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs/promises');
const swaggerUi = require('swagger-ui-express');
const {port, videosDir, tempDir} = require('./server/config');
const {getDefaultVoiceId, getVoiceById, voiceCatalog} = require('./server/data/voices');
const {jobStore} = require('./server/state/jobStore');
const {processRegistry} = require('./server/state/processRegistry');
const {ensureAllVoicePreviews, ensureVoicePreview} = require('./server/services/voiceService');
const {generateScriptPreview, runVideoPipeline} = require('./server/services/videoPipelineService');
const {buildSwaggerSpec} = require('./server/docs/swagger');

const app = express();
const swaggerSpec = buildSwaggerSpec(require('./server/config'));

function parseTargetDuration(value) {
  const duration = Number(value || 45);
  return Math.max(15, Math.min(180, duration));
}

function parseOutputFormat(value) {
  const normalized = String(value || 'reel').trim().toLowerCase();
  return normalized === 'video' ? 'video' : 'reel';
}

function parseVoiceId(value) {
  return getVoiceById(String(value || '').trim())?.id || getDefaultVoiceId();
}

function parseNarratorEnabled(value) {
  if (typeof value === 'boolean') {
    return value;
  }

  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'enabled';
}

app.use(cors());
app.use(express.json({limit: '1mb'}));
app.use('/videos', express.static(videosDir));
app.use('/downloads', express.static(videosDir, {
  setHeaders: (res, filePath) => {
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
  }
}));
app.get('/openapi.json', (_req, res) => {
  res.json(swaggerSpec);
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {explorer: true}));

app.get('/health', (_req, res) => {
  res.json({ok: true});
});

app.get('/voices', (_req, res) => {
  res.json({
    voices: voiceCatalog.map((voice) => ({
      ...voice,
      previewUrl: `/voices/${voice.id}/preview`
    }))
  });
});

app.get('/voices/:id/preview', async (req, res) => {
  const voice = getVoiceById(req.params.id);

  if (!voice) {
    return res.status(404).json({error: 'Voice not found.'});
  }

  try {
    const preview = await ensureVoicePreview({
      voiceId: voice.id,
      sampleText: voice.sample,
      outputDir: path.join(tempDir, 'voice-previews')
    });

    return res.sendFile(preview.path);
  } catch (error) {
    console.error(`Failed to generate voice preview for ${voice.id}`, error);
    return res.status(500).json({error: 'Failed to generate voice preview.'});
  }
});

app.get('/jobs/:id', async (req, res) => {
  const job = jobStore.get(req.params.id);

  if (!job) {
    return res.status(404).json({error: 'Job not found.'});
  }

  if (!job.result?.metadataPath) {
    return res.json({
      ...job,
      project:
        job.preview && job.status === 'awaiting_approval'
          ? {
              jobId: job.id,
              prompt: job.prompt,
              mode: job.mode,
              targetDuration: job.targetDuration,
              outputFormat: job.outputFormat,
              voiceId: job.voiceId,
              narratorEnabled: job.narratorEnabled,
              script: job.preview.script || '',
              scenes: job.preview.scenes || [],
              logs: job.logs || []
            }
          : undefined
    });
  }

  try {
    const metadata = JSON.parse(await fs.readFile(job.result.metadataPath, 'utf8'));

    return res.json({
      ...job,
      project: {
        jobId: job.id,
        prompt: job.prompt,
        mode: job.mode,
        targetDuration: job.targetDuration,
        outputFormat: job.outputFormat,
        voiceId: job.voiceId,
        narratorEnabled: job.narratorEnabled,
        script: metadata.scriptPackage?.script || '',
        scenes: metadata.scriptPackage?.scenes || [],
        voiceProvider: metadata.voiceover?.provider || 'unknown',
        narratorProvider: metadata.narrator?.provider || 'none',
        selectedVoiceId: metadata.voiceover?.voiceId || job.voiceId || getDefaultVoiceId(),
        narratorVideoPath: metadata.narrator?.path || '',
        finalVideoPath: metadata.finalVideoPath,
        videoUrl: job.result.videoUrl,
        downloadUrl: job.result.downloadUrl,
        subtitlesUrl: metadata.subtitlesUrl || job.result.subtitlesUrl || '',
        subtitlesDownloadUrl: metadata.subtitlesDownloadUrl || job.result.subtitlesDownloadUrl || '',
        filesUrl: metadata.filesUrl || job.result.filesUrl || '',
        metadataPath: job.result.metadataPath,
        duration: metadata.duration || 0,
        videoFormat: metadata.videoFormat || job.result.videoFormat || 'MP4',
        videoSizeBytes: metadata.videoSizeBytes || job.result.videoSizeBytes || 0,
        logs: job.logs || []
      }
    });
  } catch (error) {
    console.error(`Failed to hydrate job ${job.id}`, error);
    return res.json(job);
  }
});

app.get('/jobs', (req, res) => {
  const limit = Math.max(1, Math.min(50, Number(req.query.limit || 20)));
  return res.json({
    jobs: jobStore.list(limit)
  });
});

app.get('/jobs/:id/files', async (req, res) => {
  const job = jobStore.get(req.params.id);

  if (!job?.result?.metadataPath) {
    return res.status(404).send('Generated files not found.');
  }

  try {
    const metadata = JSON.parse(await fs.readFile(job.result.metadataPath, 'utf8'));
    const outputDir = path.dirname(metadata.finalVideoPath || '');
    const entries = await fs.readdir(outputDir, {withFileTypes: true});
    const links = entries
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const href = `/videos/${job.id}/${encodeURIComponent(entry.name)}`;
        return `<li><a href="${href}" target="_blank" rel="noreferrer">${entry.name}</a></li>`;
      })
      .join('');

    return res.type('html').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Generated Files</title>
    <style>
      body { margin: 0; font-family: "IBM Plex Sans", system-ui, sans-serif; background: #08111f; color: #eff6ff; }
      main { max-width: 760px; margin: 48px auto; padding: 32px; border-radius: 24px; background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(255,255,255,0.08); }
      h1 { margin-top: 0; font-size: 2rem; }
      p { color: #9fb4d0; }
      code { color: #5eead4; }
      ul { padding-left: 20px; }
      li + li { margin-top: 10px; }
      a { color: #5eead4; text-decoration: none; }
      a:hover { text-decoration: underline; }
    </style>
  </head>
  <body>
    <main>
      <h1>Generated Files</h1>
      <p>Job ID: <code>${job.id}</code></p>
      <p>Folder: <code>${outputDir}</code></p>
      <ul>${links || '<li>No generated files found.</li>'}</ul>
    </main>
  </body>
</html>`);
  } catch (error) {
    console.error(`Failed to list files for job ${req.params.id}`, error);
    return res.status(500).send('Failed to load generated files.');
  }
});

app.post('/jobs/:id/cancel', async (req, res) => {
  const job = jobStore.cancel(req.params.id);
  const killedProcesses = await processRegistry.killJobProcesses(req.params.id);

  if (!job) {
    if (killedProcesses > 0) {
      return res.json({
        id: req.params.id,
        status: 'cancelled',
        stage: 'cancelled',
        message: `Stopped ${killedProcesses} running process${killedProcesses === 1 ? '' : 'es'}.`
      });
    }

    return res.status(404).json({error: 'Job not found.'});
  }

  if (killedProcesses > 0) {
    job.logs.push({
      stage: job.stage || 'queued',
      message: `Stopped ${killedProcesses} running process${killedProcesses === 1 ? '' : 'es'}.`,
      timestamp: new Date().toISOString()
    });
  }

  return res.json(job);
});

app.post('/jobs/:id/retry', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const mode = String(req.body?.mode || 'hybrid').trim().toLowerCase();
  const targetDuration = parseTargetDuration(req.body?.targetDuration);
  const outputFormat = parseOutputFormat(req.body?.outputFormat);
  const voiceId = parseVoiceId(req.body?.voiceId);
  const narratorEnabled = parseNarratorEnabled(req.body?.narratorEnabled);
  const stage = String(req.body?.stage || 'script').trim().toLowerCase();
  const supportedModes = new Set(['stock', 'motion', 'hybrid']);
  const supportedStages = new Set(['script', 'visuals', 'voice', 'narrator', 'subtitles', 'assembly']);
  const jobId = String(req.params.id || '').trim();

  if (!jobId) {
    return res.status(400).json({error: 'Job id is required.'});
  }

  if (!prompt) {
    return res.status(400).json({error: 'Prompt is required.'});
  }

  if (!supportedModes.has(mode)) {
    return res.status(400).json({error: 'Mode must be one of: stock, motion, hybrid.'});
  }

  if (!supportedStages.has(stage)) {
    return res.status(400).json({error: 'Stage must be one of: script, visuals, voice, narrator, subtitles, assembly.'});
  }

  try {
    jobStore.create(jobId, prompt, mode, targetDuration, outputFormat, voiceId, narratorEnabled);
    jobStore.appendLog(jobId, stage, `Restart requested from ${stage}.`);
    const result = await runVideoPipeline({
      jobId,
      prompt,
      mode,
      targetDuration,
      outputFormat,
      voiceId,
      narratorEnabled,
      startFrom: stage
    });
    return res.json(result);
  } catch (error) {
    if (error.code === 'JOB_CANCELLED') {
      return res.status(409).json({
        error: 'Generation cancelled.',
        jobId
      });
    }

    jobStore.fail(jobId, error);
    console.error(error);
    return res.status(500).json({
      error: error.message || 'Failed to retry video generation.',
      jobId
    });
  }
});

app.post('/jobs/:id/approve', async (req, res) => {
  const jobId = String(req.params.id || '').trim();
  const prompt = String(req.body?.prompt || '').trim();
  const mode = String(req.body?.mode || 'hybrid').trim().toLowerCase();
  const existingJob = jobStore.get(jobId);
  const targetDuration = parseTargetDuration(req.body?.targetDuration || existingJob?.targetDuration);
  const outputFormat = parseOutputFormat(req.body?.outputFormat || existingJob?.outputFormat);
  const voiceId = parseVoiceId(req.body?.voiceId || existingJob?.voiceId);
  const narratorEnabled = parseNarratorEnabled(req.body?.narratorEnabled ?? existingJob?.narratorEnabled);

  if (!existingJob) {
    return res.status(404).json({error: 'Job not found.'});
  }

  if (existingJob.status === 'processing') {
    return res.status(202).json({
      ok: true,
      jobId,
      status: existingJob.status,
      stage: existingJob.stage
    });
  }

  Object.assign(existingJob, {
    prompt: prompt || existingJob.prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    status: 'processing',
    stage: 'visuals',
    error: '',
    updatedAt: new Date().toISOString()
  });

  runVideoPipeline({
    jobId,
    prompt: prompt || existingJob.prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    startFrom: 'visuals'
  }).catch((error) => {
    if (error.code === 'JOB_CANCELLED') {
      return;
    }

    jobStore.fail(jobId, error);
    console.error(error);
  });

  return res.status(202).json({
    ok: true,
    jobId,
    status: 'processing',
    stage: 'visuals'
  });
});

app.post('/generate-script', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const mode = String(req.body?.mode || 'hybrid').trim().toLowerCase();
  const targetDuration = parseTargetDuration(req.body?.targetDuration);
  const outputFormat = parseOutputFormat(req.body?.outputFormat);
  const voiceId = parseVoiceId(req.body?.voiceId);
  const narratorEnabled = parseNarratorEnabled(req.body?.narratorEnabled);
  const supportedModes = new Set(['stock', 'motion', 'hybrid']);
  const jobId = String(req.body?.jobId || crypto.randomUUID()).trim();

  if (!prompt) {
    return res.status(400).json({error: 'Prompt is required.'});
  }

  if (!supportedModes.has(mode)) {
    return res.status(400).json({error: 'Mode must be one of: stock, motion, hybrid.'});
  }

  try {
    jobStore.create(jobId, prompt, mode, targetDuration, outputFormat, voiceId, narratorEnabled);
    const result = await generateScriptPreview({
      jobId,
      prompt,
      mode,
      targetDuration,
      outputFormat,
      voiceId,
      narratorEnabled
    });
    return res.json(result);
  } catch (error) {
    if (error.code === 'JOB_CANCELLED') {
      return res.status(409).json({
        error: 'Generation cancelled.',
        jobId
      });
    }

    jobStore.fail(jobId, error);
    console.error(error);
    return res.status(500).json({
      error: error.message || 'Failed to generate script.',
      jobId
    });
  }
});

app.post('/generate-video', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const mode = String(req.body?.mode || 'hybrid').trim().toLowerCase();
  const targetDuration = parseTargetDuration(req.body?.targetDuration);
  const outputFormat = parseOutputFormat(req.body?.outputFormat);
  const voiceId = parseVoiceId(req.body?.voiceId);
  const narratorEnabled = parseNarratorEnabled(req.body?.narratorEnabled);
  const supportedModes = new Set(['stock', 'motion', 'hybrid']);

  if (!prompt) {
    return res.status(400).json({error: 'Prompt is required.'});
  }

  if (!supportedModes.has(mode)) {
    return res.status(400).json({error: 'Mode must be one of: stock, motion, hybrid.'});
  }

  const jobId = String(req.body?.jobId || crypto.randomUUID()).trim();

  try {
    jobStore.create(jobId, prompt, mode, targetDuration, outputFormat, voiceId, narratorEnabled);
    const result = await runVideoPipeline({
      jobId,
      prompt,
      mode,
      targetDuration,
      outputFormat,
      voiceId,
      narratorEnabled
    });
    return res.json(result);
  } catch (error) {
    if (error.code === 'JOB_CANCELLED') {
      return res.status(409).json({
        error: 'Generation cancelled.',
        jobId
      });
    }

    jobStore.fail(jobId, error);
    console.error(error);
    return res.status(500).json({
      error: error.message || 'Failed to generate video.',
      jobId
    });
  }
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
  console.log('Preparing fixed voice previews in the background...');

  ensureAllVoicePreviews(path.join(tempDir, 'voice-previews'), console)
    .then(() => {
      console.log('Voice previews are ready.');
    })
    .catch((error) => {
      console.error('Failed to prebuild voice previews', error);
    });
});
