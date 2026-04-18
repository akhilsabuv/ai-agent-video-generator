const {spawnSync} = require('child_process');

const processesByJob = new Map();

function getBucket(jobId) {
  if (!processesByJob.has(jobId)) {
    processesByJob.set(jobId, new Set());
  }

  return processesByJob.get(jobId);
}

function registerProcess(jobId, stage, child) {
  if (!jobId || !child?.pid) {
    return () => {};
  }

  const entry = {
    stage,
    pid: child.pid,
    child
  };
  const bucket = getBucket(jobId);
  bucket.add(entry);

  const cleanup = () => {
    const current = processesByJob.get(jobId);

    if (!current) {
      return;
    }

    current.delete(entry);

    if (current.size === 0) {
      processesByJob.delete(jobId);
    }
  };

  child.once('close', cleanup);
  child.once('exit', cleanup);
  child.once('error', cleanup);

  return cleanup;
}

function killEntry(entry, signal = 'SIGTERM') {
  try {
    process.kill(-entry.pid, signal);
    return true;
  } catch {
    try {
      entry.child.kill(signal);
      return true;
    } catch {
      return false;
    }
  }
}

function killByJobPattern(jobId, signal = 'TERM') {
  if (!jobId) {
    return false;
  }

  const result = spawnSync(
    'sh',
    [
      '-lc',
      [
        `pkill -${signal} -f '${jobId}' >/dev/null 2>&1 || true`,
        `pkill -${signal} -f 'SadTalker/inference.py.*${jobId}' >/dev/null 2>&1 || true`,
        `pkill -${signal} -f 'scripts.inference.*${jobId}' >/dev/null 2>&1 || true`,
        `pkill -${signal} -f 'MuseTalk.*${jobId}' >/dev/null 2>&1 || true`,
        `pkill -${signal} -f 'tts_kokoro.py.*${jobId}' >/dev/null 2>&1 || true`,
        `pgrep -f '${jobId}' >/dev/null 2>&1`
      ].join('; ')
    ],
    {stdio: 'ignore'}
  );

  return result.status === 0;
}

function sleepSync(milliseconds) {
  spawnSync('sleep', [String(milliseconds / 1000)], {stdio: 'ignore'});
}

function killJobProcesses(jobId) {
  const bucket = processesByJob.get(jobId);
  let killed = 0;

  if (bucket?.size) {
    for (const entry of [...bucket]) {
      if (killEntry(entry, 'SIGTERM')) {
        killed += 1;
      }
    }
  }

  if (killByJobPattern(jobId, 'TERM')) {
    killed = Math.max(killed, 1);
  }

  sleepSync(1_500);

  if (bucket?.size) {
    for (const entry of [...bucket]) {
      killEntry(entry, 'SIGKILL');
    }
  }

  if (killByJobPattern(jobId, 'KILL')) {
    killed = Math.max(killed, 1);
  }

  return killed;
}

module.exports = {
  processRegistry: {
    registerProcess,
    killJobProcesses
  }
};
