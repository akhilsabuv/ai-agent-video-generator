const fs = require('fs/promises');
const path = require('path');
const {spawn} = require('child_process');
const {
  ffmpegPath,
  museTalkPythonPath,
  museTalkRoot,
  museTalkAvatarImage,
  museTalkVersion,
  museTalkFps,
  museTalkBatchSize,
  museTalkBBoxShift,
  museTalkExtraMargin,
  museTalkUseFloat16
} = require('../config');
const {ensureDir, fileExists, writeJson} = require('../utils/fs');
const {processRegistry} = require('../state/processRegistry');
const {runFfmpeg, getDuration} = require('../utils/ffmpeg');

function getMuseTalkPaths() {
  const scriptPath = path.join(museTalkRoot, 'scripts', 'inference.py');
  const version = museTalkVersion === 'v1' ? 'v1' : 'v15';

  if (version === 'v1') {
    return {
      scriptPath,
      version,
      unetModelPath: path.join(museTalkRoot, 'models', 'musetalk', 'pytorch_model.bin'),
      unetConfigPath: path.join(museTalkRoot, 'models', 'musetalk', 'musetalk.json'),
      whisperDir: path.join(museTalkRoot, 'models', 'whisper')
    };
  }

  return {
    scriptPath,
    version: 'v15',
    unetModelPath: path.join(museTalkRoot, 'models', 'musetalkV15', 'unet.pth'),
    unetConfigPath: path.join(museTalkRoot, 'models', 'musetalkV15', 'musetalk.json'),
    whisperDir: path.join(museTalkRoot, 'models', 'whisper')
  };
}

function createMuseTalkProgressParser(onProgress, {startPercent, endPercent, label}) {
  let buffer = '';

  return (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r|\n/);
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }

      if (line.includes('Loaded inference config')) {
        onProgress?.({
          percent: startPercent,
          phase: 'prepare',
          message: `${label}: Loaded MuseTalk config`
        });
        continue;
      }

      if (line.includes('Extracting landmarks')) {
        onProgress?.({
          percent: Math.max(startPercent, Math.round(startPercent + (endPercent - startPercent) * 0.15)),
          phase: 'landmarks',
          message: `${label}: Extracting face landmarks`
        });
        continue;
      }

      if (line.includes('Using saved coordinates')) {
        onProgress?.({
          percent: Math.max(startPercent, Math.round(startPercent + (endPercent - startPercent) * 0.2)),
          phase: 'landmarks',
          message: `${label}: Reusing saved face coordinates`
        });
        continue;
      }

      if (line.includes('Starting inference')) {
        onProgress?.({
          percent: Math.max(startPercent, Math.round(startPercent + (endPercent - startPercent) * 0.35)),
          phase: 'inference',
          message: `${label}: Generating lip-sync frames`
        });
        continue;
      }

      const tqdmMatch = line.match(/(\d+)%\|/);
      if (tqdmMatch) {
        const partial = Number(tqdmMatch[1]);
        onProgress?.({
          percent: Math.max(
            startPercent,
            Math.min(endPercent - 2, Math.round(startPercent + ((endPercent - startPercent) * partial) / 100))
          ),
          phase: 'inference',
          message: `${label}: Rendering frames (${partial}%)`
        });
        continue;
      }

      if (line.includes('Padding generated images')) {
        onProgress?.({
          percent: Math.max(startPercent, Math.round(startPercent + (endPercent - startPercent) * 0.82)),
          phase: 'compose',
          message: `${label}: Compositing generated frames`
        });
        continue;
      }

      if (line.includes('Results saved to')) {
        onProgress?.({
          percent: endPercent,
          phase: 'done',
          message: `${label}: MuseTalk segment ready`
        });
      }
    }
  };
}

function runPython(args, cwd, {onStdout, onStderr, jobId, stage} = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(museTalkPythonPath, args, {
      cwd,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PIP_BREAK_SYSTEM_PACKAGES: '1',
        PYTHONPATH: [museTalkRoot, path.join(museTalkRoot, 'musetalk', 'utils'), process.env.PYTHONPATH || '']
          .filter(Boolean)
          .join(':')
      }
    });

    processRegistry.registerProcess(jobId, stage || 'narrator', child);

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
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve({stdout, stderr});
        return;
      }

      const exitDetail = signal ? `signal ${signal}` : `code ${code}`;
      reject(new Error(`MuseTalk failed with ${exitDetail}\n${stderr || stdout}`));
    });
  });
}

async function verifyMuseTalkRuntime() {
  const requiredModules = ['omegaconf', 'transformers', 'diffusers', 'moviepy', 'librosa', 'soundfile'];
  const {stdout, stderr} = await runPython(
    [
      '-W',
      'ignore',
      '-c',
      [
        'import warnings',
        'import importlib',
        "mods=['omegaconf','transformers','diffusers','moviepy','librosa','soundfile']",
        'try:\n'
          + '    from requests.exceptions import RequestsDependencyWarning\n'
          + '    warnings.filterwarnings("ignore", category=RequestsDependencyWarning)\n'
          + 'except Exception:\n'
          + '    pass',
        'missing=[]',
        'for mod in mods:\n'
          + '    try:\n'
          + '        importlib.import_module(mod)\n'
          + '    except Exception:\n'
          + '        missing.append(mod)',
        'print(",".join(missing))'
      ].join('\n')
    ],
    museTalkRoot || process.cwd(),
    {}
  );

  const output = stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .pop() || '';
  const missing = output
    .split(',')
    .map((value) => value.trim())
    .filter((value) => requiredModules.includes(value));

  if (missing.length) {
    throw new Error(`MuseTalk runtime is missing Python packages: ${missing.join(', ')}.`);
  }

  if (stderr && /RequestsDependencyWarning/.test(stderr)) {
    console.warn('MuseTalk runtime emitted a requests dependency warning during verification; continuing.');
  }
}

async function extractAudioSegment(inputPath, outputPath, startSeconds, durationSeconds) {
  await runFfmpeg([
    '-y',
    '-ss',
    String(startSeconds),
    '-t',
    String(durationSeconds),
    '-i',
    inputPath,
    '-c:a',
    'pcm_s16le',
    outputPath
  ]);
}

async function createAvatarBaseVideo({avatarImagePath, outputPath, durationSeconds}) {
  await runFfmpeg([
    '-y',
    '-loop',
    '1',
    '-i',
    avatarImagePath,
    '-t',
    String(durationSeconds),
    '-vf',
    `fps=${museTalkFps},scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x101826`,
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    outputPath
  ]);
}

async function renderNarratorSegment({
  audioPath,
  resultDir,
  avatarVideoPath,
  taskConfigPath,
  outputName,
  jobId,
  log,
  progress,
  label,
  useSavedCoord
}) {
  const museTalkPaths = getMuseTalkPaths();
  const requiredPaths = [
    {path: museTalkRoot, label: 'MuseTalk root'},
    {path: museTalkPaths.scriptPath, label: 'MuseTalk inference script'},
    {path: museTalkPaths.unetModelPath, label: 'MuseTalk model weights'},
    {path: museTalkPaths.unetConfigPath, label: 'MuseTalk model config'},
    {path: museTalkPaths.whisperDir, label: 'MuseTalk whisper directory'},
    {path: museTalkAvatarImage, label: 'MuseTalk avatar image'}
  ];

  for (const entry of requiredPaths) {
    if (!(await fileExists(entry.path))) {
      throw new Error(`${entry.label} not found at ${entry.path}. Install/configure MuseTalk before enabling narrator.`);
    }
  }

  await verifyMuseTalkRuntime();

  await ensureDir(resultDir);

  await writeJson(taskConfigPath, {
    task_0: {
      video_path: avatarVideoPath,
      audio_path: audioPath,
      result_name: outputName,
      bbox_shift: museTalkBBoxShift
    }
  });

  const ffmpegDir = ffmpegPath.includes(path.sep) ? path.dirname(ffmpegPath) : ffmpegPath;
  const args = [
    '-W',
    'ignore',
    '-m',
    'scripts.inference',
    '--inference_config',
    taskConfigPath,
    '--result_dir',
    resultDir,
    '--unet_model_path',
    museTalkPaths.unetModelPath,
    '--unet_config',
    museTalkPaths.unetConfigPath,
    '--whisper_dir',
    museTalkPaths.whisperDir,
    '--version',
    museTalkPaths.version,
    '--fps',
    String(museTalkFps),
    '--batch_size',
    String(museTalkBatchSize),
    '--bbox_shift',
    String(museTalkBBoxShift),
    '--extra_margin',
    String(museTalkExtraMargin),
    '--ffmpeg_path',
    ffmpegDir
  ];

  if (museTalkUseFloat16) {
    args.push('--use_float16');
  }

  if (useSavedCoord) {
    args.push('--use_saved_coord');
  } else {
    args.push('--saved_coord');
  }

  log('narrator', `Generating ${label.toLowerCase()} narrator video with MuseTalk`);
  const isFullNarrator = label === 'Narrator';
  const parser = createMuseTalkProgressParser(progress, {
    startPercent: isFullNarrator ? 8 : label === 'Intro' ? 8 : 55,
    endPercent: isFullNarrator ? 98 : label === 'Intro' ? 52 : 98,
    label
  });

  const {stdout, stderr} = await runPython(args, museTalkRoot, {
    onStdout: parser,
    onStderr: parser,
    jobId,
    stage: 'narrator'
  });

  const outputPath = path.join(resultDir, museTalkPaths.version, outputName);

  if (!(await fileExists(outputPath))) {
    throw new Error(`MuseTalk finished without producing ${outputName}\n${stderr || stdout}`);
  }

  return outputPath;
}

async function generateNarratorVideo({audioPath, tempJobDir, jobId, log, progress}) {
  const narratorDir = path.join(tempJobDir, 'narrator');
  const resultsDir = path.join(narratorDir, 'result');
  const fullAudioPath = path.join(narratorDir, 'full.wav');
  const avatarVideoPath = path.join(narratorDir, 'avatar-base.mp4');
  const taskConfigPath = path.join(narratorDir, 'full-task.json');
  const outputPath = path.join(narratorDir, 'narrator-full.mp4');

  await ensureDir(narratorDir);
  await ensureDir(resultsDir);

  const totalAudioDuration = await getDuration(audioPath);
  const usableDuration = Math.max(1.5, totalAudioDuration);

  progress?.({
    percent: 3,
    phase: 'prepare',
    message: `Preparing ${usableDuration.toFixed(1)}s full-length MuseTalk narrator`
  });

  await extractAudioSegment(audioPath, fullAudioPath, 0, usableDuration);
  await createAvatarBaseVideo({
    avatarImagePath: museTalkAvatarImage,
    outputPath: avatarVideoPath,
    durationSeconds: usableDuration
  });

  const generatedMp4 = await renderNarratorSegment({
    audioPath: fullAudioPath,
    resultDir: path.join(resultsDir, 'full'),
    avatarVideoPath,
    taskConfigPath,
    outputName: 'full.mp4',
    jobId,
    log,
    progress,
    label: 'Narrator',
    useSavedCoord: false
  });

  await fs.copyFile(generatedMp4, outputPath);

  return {
    enabled: true,
    provider: 'musetalk-local',
    avatarPath: museTalkAvatarImage,
    path: outputPath,
    duration: usableDuration,
    rawPath: '',
    totalAudioDuration
  };
}

function createNarratorBypass() {
  return {
    enabled: false,
    provider: 'none',
    avatarPath: '',
    path: '',
    rawPath: ''
  };
}

module.exports = {
  generateNarratorVideo,
  createNarratorBypass
};
