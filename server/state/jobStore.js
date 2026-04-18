const jobs = new Map();

function now() {
  return new Date().toISOString();
}

function create(
  id,
  prompt,
  mode = 'hybrid',
  targetDuration = 45,
  outputFormat = 'reel',
  voiceId = 'af_sarah',
  narratorEnabled = false
) {
  const job = {
    id,
    prompt,
    mode,
    targetDuration,
    outputFormat,
    voiceId,
    narratorEnabled,
    cancelled: false,
    status: 'queued',
    stage: 'queued',
    progress: {},
    logs: [],
    createdAt: now(),
    updatedAt: now()
  };

  jobs.set(id, job);
  return job;
}

function appendLog(id, stage, message) {
  const job = jobs.get(id);

  if (!job) {
    return;
  }

  job.status = 'processing';
  job.stage = stage;
  job.updatedAt = now();
  job.logs.push({
    stage,
    message,
    timestamp: now()
  });

  console.log(`[job:${id}] [${stage}] ${message}`);
}

function setProgress(id, stage, data = {}) {
  const job = jobs.get(id);

  if (!job) {
    return;
  }

  job.progress = {
    ...(job.progress || {}),
    [stage]: {
      ...(job.progress?.[stage] || {}),
      ...data,
      updatedAt: now()
    }
  };
  job.updatedAt = now();
}

function clearProgress(id, stage) {
  const job = jobs.get(id);

  if (!job?.progress) {
    return;
  }

  if (!stage) {
    job.progress = {};
    job.updatedAt = now();
    return;
  }

  if (job.progress[stage]) {
    delete job.progress[stage];
    job.updatedAt = now();
  }
}

function complete(id, data) {
  const job = jobs.get(id);

  if (!job) {
    return;
  }

  Object.assign(job, data, {
    status: 'completed',
    cancelled: false,
    stage: 'completed',
    progress: {
      ...(job.progress || {}),
      completed: {
        percent: 100,
        message: 'Video generation completed.',
        updatedAt: now()
      }
    },
    updatedAt: now(),
    completedAt: now()
  });
}

function awaitApproval(id, data = {}) {
  const job = jobs.get(id);

  if (!job) {
    return;
  }

  Object.assign(job, data, {
    status: 'awaiting_approval',
    cancelled: false,
    stage: 'script',
    progress: {
      ...(job.progress || {}),
      script: {
        percent: 100,
        message: 'Script ready for approval.',
        updatedAt: now()
      }
    },
    updatedAt: now()
  });
}

function fail(id, error) {
  const job = jobs.get(id);

  if (!job) {
    return;
  }

  if (job.cancelled) {
    return;
  }

  job.status = 'failed';
  job.stage = job.stage || job.logs[job.logs.length - 1]?.stage || 'queued';
  job.updatedAt = now();
  job.error = error.message || 'Unknown error';
  job.logs.push({
    stage: 'failed',
    message: job.error,
    timestamp: now()
  });
  job.progress = {
    ...(job.progress || {}),
    [job.stage || 'queued']: {
      ...(job.progress?.[job.stage || 'queued'] || {}),
      state: 'failed',
      message: job.error,
      updatedAt: now()
    }
  };
}

function cancel(id) {
  const job = jobs.get(id);

  if (!job) {
    return null;
  }

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return job;
  }

  job.cancelled = true;
  job.status = 'cancelled';
  job.updatedAt = now();
  job.logs.push({
    stage: job.stage || 'queued',
    message: 'Generation stopped by user.',
    timestamp: now()
  });
  job.progress = {
    ...(job.progress || {}),
    [job.stage || 'queued']: {
      ...(job.progress?.[job.stage || 'queued'] || {}),
      state: 'cancelled',
      message: 'Generation stopped by user.',
      updatedAt: now()
    }
  };

  return job;
}

function isCancelled(id) {
  return jobs.get(id)?.cancelled === true;
}

function get(id) {
  return jobs.get(id) || null;
}

function list(limit = 20) {
  return Array.from(jobs.values())
    .sort((left, right) => {
      const leftTime = new Date(left.updatedAt || left.createdAt || 0).getTime();
      const rightTime = new Date(right.updatedAt || right.createdAt || 0).getTime();
      return rightTime - leftTime;
    })
    .slice(0, limit);
}

module.exports = {
  jobStore: {
    create,
    appendLog,
    setProgress,
    clearProgress,
    awaitApproval,
    complete,
    fail,
    cancel,
    isCancelled,
    get,
    list
  }
};
