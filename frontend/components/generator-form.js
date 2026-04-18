'use client';

import {useEffect, useRef, useState} from 'react';
import {ModeSelector} from './mode-selector';
import packageJson from '../package.json';

const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';
const pipelineStages = ['queued', 'script', 'visuals', 'voice', 'narrator', 'subtitles', 'assembly', 'completed'];
const historyStorageKey = 'auto-video-generator-history';
const appVersion = process.env.NEXT_PUBLIC_APP_VERSION || `v${packageJson.version}`;

function HistoryIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
      <path
        d="M12 8v4l2.5 1.5M3.5 12a8.5 8.5 0 1 0 2.2-5.7M3.5 4.5v3.8h3.8"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18">
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path d="M8 6.5v11l9-5.5-9-5.5Z" fill="currentColor" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg aria-hidden="true" className="spinner-icon" fill="none" height="18" viewBox="0 0 24 24" width="18">
      <circle cx="12" cy="12" opacity="0.22" r="9" stroke="currentColor" strokeWidth="2.5" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.5"
      />
    </svg>
  );
}

function OutputFormatSelector({value, onChange, disabled = false}) {
  const options = [
    {value: 'video', label: 'Video'},
    {value: 'reel', label: 'Reel'}
  ];

  return (
    <fieldset className="choice-group">
      <legend>Output Type</legend>
      <div className="choice-grid choice-grid-compact">
        {options.map((option) => (
          <label className={`choice-card ${value === option.value ? 'choice-card-active' : ''}`} key={option.value}>
            <input
              checked={value === option.value}
              disabled={disabled}
              name="output-format"
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function VoiceSelector({value, onChange, voices, disabled = false}) {
  const activeVoice = voices.find((voice) => voice.id === value) || null;

  return (
    <div className="voice-picker">
      <label htmlFor="voice-id">Voice</label>
      <select disabled={disabled} id="voice-id" value={value} onChange={(event) => onChange(event.target.value)}>
        {voices.map((voice) => (
          <option key={voice.id} value={voice.id}>
            {voice.label} - {voice.tone}
          </option>
        ))}
      </select>
      {activeVoice?.previewUrl ? (
        <audio className="voice-preview-player" controls preload="none" src={`${backendUrl}${activeVoice.previewUrl}`}>
          Your browser does not support audio previews.
        </audio>
      ) : null}
    </div>
  );
}

function NarratorSelector({value, onChange, disabled = false}) {
  const options = [
    {value: false, label: 'Without Narrator'},
    {value: true, label: 'With Narrator'}
  ];

  return (
    <fieldset className="choice-group">
      <legend>Narrator</legend>
      <div className="choice-grid">
        {options.map((option) => (
          <label className={`choice-card ${value === option.value ? 'choice-card-active' : ''}`} key={option.label}>
            <input
              checked={value === option.value}
              disabled={disabled}
              name="narrator-mode"
              onChange={() => onChange(option.value)}
              type="radio"
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function GeneratorForm() {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState('hybrid');
  const [outputFormat, setOutputFormat] = useState('reel');
  const [voiceId, setVoiceId] = useState('af_sarah');
  const [narratorEnabled, setNarratorEnabled] = useState(false);
  const [voices, setVoices] = useState([]);
  const [targetDuration, setTargetDuration] = useState('45');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [job, setJob] = useState(null);
  const [history, setHistory] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pollRef = useRef(null);
  const requestAbortRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      let savedHistory = [];

      try {
        const saved = window.localStorage.getItem(historyStorageKey);
        if (saved) {
          savedHistory = JSON.parse(saved);
        }
      } catch {
        savedHistory = [];
      }

      try {
        const voicesResponse = await fetch(`${backendUrl}/voices`);

        if (voicesResponse.ok) {
          const voiceData = await voicesResponse.json();
          const nextVoices = Array.isArray(voiceData.voices) ? voiceData.voices : [];

          if (nextVoices.length && !cancelled) {
            setVoices(nextVoices);
            setVoiceId((currentVoiceId) =>
              nextVoices.some((voice) => voice.id === currentVoiceId) ? currentVoiceId : nextVoices[0].id
            );
          }
        }
      } catch {
        if (!cancelled) {
          setVoices([]);
        }
      }

      try {
        const response = await fetch(`${backendUrl}/jobs?limit=20`);

        if (!response.ok) {
          throw new Error('Failed to load history.');
        }

        const data = await response.json();
        const remoteHistory = (data.jobs || []).map((item) => ({
          jobId: item.id,
          prompt: item.prompt,
          mode: item.mode,
          outputFormat: item.outputFormat || 'reel',
          voiceId: item.voiceId || 'af_sarah',
          narratorEnabled: Boolean(item.narratorEnabled),
          status: item.status,
          stage: item.stage,
          videoUrl: item.result?.videoUrl || '',
          downloadUrl: item.result?.downloadUrl || '',
          subtitlesDownloadUrl: item.result?.subtitlesDownloadUrl || '',
          videoFormat: item.result?.videoFormat || '',
          videoSizeBytes: item.result?.videoSizeBytes || 0,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          error: item.error || '',
          logs: item.logs || []
        }));
        const merged = [...remoteHistory, ...savedHistory]
          .filter((item) => item?.jobId)
          .reduce((accumulator, item) => {
            if (!accumulator.some((entry) => entry.jobId === item.jobId)) {
              accumulator.push(item);
            }

            return accumulator;
          }, [])
          .slice(0, 20);

        if (!cancelled) {
          setHistory(merged);
          window.localStorage.setItem(historyStorageKey, JSON.stringify(merged));
        }
      } catch {
        if (!cancelled) {
          setHistory(savedHistory);
        }
      }
    }

    loadHistory();

    return () => {
      cancelled = true;

      if (pollRef.current) {
        clearInterval(pollRef.current);
      }

      if (requestAbortRef.current) {
        requestAbortRef.current.abort();
      }
    };
  }, []);

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  function getStageStatus(stage) {
    if (!job) {
      return 'pending';
    }

    if (job.status === 'cancelled') {
      if (job.stage === stage) {
        return 'failed';
      }

      const currentIndex = pipelineStages.indexOf(job.stage);
      const stageIndex = pipelineStages.indexOf(stage);
      return stageIndex < currentIndex ? 'done' : 'pending';
    }

    if (job.status === 'failed') {
      if (job.stage === stage) {
        return 'failed';
      }

      const currentIndex = pipelineStages.indexOf(job.stage);
      const stageIndex = pipelineStages.indexOf(stage);
      return stageIndex < currentIndex ? 'done' : 'pending';
    }

    const currentIndex = pipelineStages.indexOf(job.stage);
    const stageIndex = pipelineStages.indexOf(stage);

    if (job.status === 'completed') {
      return 'done';
    }

    if (stageIndex < currentIndex) {
      return 'done';
    }

    if (stageIndex === currentIndex) {
      return 'active';
    }

    return 'pending';
  }

  function startPolling(jobId) {
    stopPolling();

    pollRef.current = setInterval(async () => {
      try {
        const response = await fetch(`${backendUrl}/jobs/${jobId}`);

        if (!response.ok) {
          throw new Error('Failed to fetch job progress.');
        }

        const nextJob = await response.json();
        setJob(nextJob);

        if (nextJob.status === 'awaiting_approval' && nextJob.project) {
          setResult(normalizePreviewPayload(nextJob.project, nextJob));
        } else if (nextJob.project && hasPlayableResult(nextJob.project)) {
          setResult(normalizeResultPayload(nextJob.project, nextJob));
        } else if (nextJob.status === 'completed') {
          setResult((currentResult) => currentResult);
        }

        persistHistory({
          jobId: nextJob.id,
          prompt: nextJob.prompt,
          mode: nextJob.mode,
          outputFormat: nextJob.outputFormat || 'reel',
          voiceId: nextJob.voiceId || 'af_sarah',
          narratorEnabled: Boolean(nextJob.narratorEnabled),
          targetDuration: nextJob.targetDuration,
          status: nextJob.status,
          stage: nextJob.stage,
          videoUrl: nextJob.result?.videoUrl || '',
          downloadUrl: nextJob.result?.downloadUrl || '',
          subtitlesDownloadUrl: nextJob.result?.subtitlesDownloadUrl || '',
          videoFormat: nextJob.result?.videoFormat || '',
          videoSizeBytes: nextJob.result?.videoSizeBytes || 0,
          createdAt: nextJob.createdAt,
          updatedAt: nextJob.updatedAt,
          error: nextJob.error || ''
        });

        if (nextJob.status === 'completed' || nextJob.status === 'failed' || nextJob.status === 'cancelled') {
          stopPolling();
          if (nextJob.status === 'cancelled') {
            setLoading(false);
          }
        }
      } catch (pollError) {
        stopPolling();
        setError(pollError.message || 'Failed to read job progress.');
      }
    }, 1500);
  }

  function persistHistory(entry) {
    setHistory((current) => {
      const next = [entry, ...current.filter((item) => item.jobId !== entry.jobId)].slice(0, 12);
      window.localStorage.setItem(historyStorageKey, JSON.stringify(next));
      return next;
    });
  }

  function isHistoryActive(item) {
    return Boolean(job && item.jobId === job.id);
  }

  function historyTitle(value) {
    const text = String(value || '').trim();

    if (!text) {
      return 'Untitled generation';
    }

    return text.length > 42 ? `${text.slice(0, 42)}...` : text;
  }

  function setDurationPart(part, nextValue) {
    const totalSeconds = Math.max(15, Number(targetDuration || 45));
    const currentMinutes = Math.floor(totalSeconds / 60);
    const currentSeconds = totalSeconds % 60;
    const safeValue = Math.max(0, Number(nextValue || 0));

    if (part === 'minutes') {
      const combined = safeValue * 60 + currentSeconds;
      setTargetDuration(String(Math.max(15, Math.min(180, combined))));
      return;
    }

    const clampedSeconds = Math.min(59, safeValue);
    const combined = currentMinutes * 60 + clampedSeconds;
    setTargetDuration(String(Math.max(15, Math.min(180, combined))));
  }

  function formatBytes(value) {
    const size = Number(value || 0);

    if (!size) {
      return 'Unknown size';
    }

    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getStageIndex(stage) {
    const index = pipelineStages.indexOf(stage);
    return index === -1 ? 0 : index;
  }

  function getExpectedStageStepCount(stage) {
    const defaults = {
      queued: 1,
      script: 2,
      visuals: 8,
      voice: 3,
      narrator: 1,
      subtitles: 2,
      assembly: 3,
      completed: 1
    };

    return defaults[stage] || 1;
  }

  function getRealtimeStageProgress(stage) {
    const progress = job?.progress?.[stage];

    if (!progress || typeof progress.percent !== 'number') {
      return null;
    }

    return {
      percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      state: progress.state || (progress.percent >= 100 ? 'done' : 'active'),
      message: progress.message || ''
    };
  }

  function getLogProgress(entry, index, logs) {
    const realtimeProgress =
      entry.stage === 'voice' || entry.stage === 'narrator' ? getRealtimeStageProgress(entry.stage) : null;
    const safeLogs = Array.isArray(logs) ? logs : [];
    const sameStageEntries = safeLogs.filter((item) => item.stage === entry.stage);
    const stageEntryIndex = sameStageEntries.findIndex(
      (item) => item.timestamp === entry.timestamp && item.message === entry.message
    );
    const position = stageEntryIndex === -1 ? sameStageEntries.length : stageEntryIndex + 1;
    const lastEntry = safeLogs[safeLogs.length - 1];
    const isLatestEntry = index === safeLogs.length - 1;
    const isCurrentStage = job?.stage === entry.stage;
    const currentStageIndex = getStageIndex(job?.stage || 'queued');
    const entryStageIndex = getStageIndex(entry.stage);
    const isPastStage = entryStageIndex < currentStageIndex;
    const isCompletedJob = job?.status === 'completed';
    const isFailedLatest = isLatestEntry && (job?.status === 'failed' || job?.status === 'cancelled');
    const isActive = Boolean(
      job &&
        job.status === 'processing' &&
        isLatestEntry &&
        lastEntry &&
        lastEntry.stage === entry.stage &&
        isCurrentStage
    );

    if (realtimeProgress && isLatestEntry && isCurrentStage) {
      return realtimeProgress;
    }

    if (isCompletedJob || isPastStage || (isCurrentStage && !isLatestEntry)) {
      return {percent: 100, state: 'done'};
    }

    if (isFailedLatest) {
      return {percent: Math.max(5, Math.min(95, Math.round((position / getExpectedStageStepCount(entry.stage)) * 100))), state: 'failed'};
    }

    if (isActive) {
      const expectedSteps = Math.max(position, getExpectedStageStepCount(entry.stage));
      const estimated = Math.round((position / expectedSteps) * 100);
      return {
        percent: Math.max(12, Math.min(92, estimated)),
        state: 'active'
      };
    }

    return {percent: 100, state: 'done'};
  }

  const totalDurationSeconds = Math.max(15, Number(targetDuration || 45));
  const durationMinutes = Math.floor(totalDurationSeconds / 60);
  const durationSeconds = totalDurationSeconds % 60;

  function normalizeResultPayload(payload, fallbackJob = null) {
    if (!payload) {
      return null;
    }

    return {
      jobId: payload.jobId || fallbackJob?.id || '',
      prompt: payload.prompt || fallbackJob?.prompt || '',
      mode: payload.mode || fallbackJob?.mode || 'hybrid',
      outputFormat: payload.outputFormat || fallbackJob?.outputFormat || 'reel',
      voiceId: payload.selectedVoiceId || payload.voiceId || fallbackJob?.voiceId || 'af_sarah',
      narratorEnabled:
        typeof payload.narratorEnabled === 'boolean'
          ? payload.narratorEnabled
          : Boolean(fallbackJob?.narratorEnabled),
      targetDuration: Number(payload.targetDuration || fallbackJob?.targetDuration || 45),
      script: payload.script || '',
      scenes: Array.isArray(payload.scenes) ? payload.scenes : [],
      voiceProvider: payload.voiceProvider || 'unknown',
      narratorProvider: payload.narratorProvider || 'none',
      narratorVideoPath: payload.narratorVideoPath || '',
      finalVideoPath: payload.finalVideoPath || '',
      videoUrl: payload.videoUrl || '',
      downloadUrl: payload.downloadUrl || '',
      subtitlesUrl: payload.subtitlesUrl || '',
      subtitlesDownloadUrl: payload.subtitlesDownloadUrl || '',
      filesUrl: payload.filesUrl || '',
      metadataPath: payload.metadataPath || '',
      duration: Number(payload.duration || 0),
      videoFormat: payload.videoFormat || 'MP4',
      videoSizeBytes: Number(payload.videoSizeBytes || 0),
      logs: Array.isArray(payload.logs) ? payload.logs : []
    };
  }

  function hasPlayableResult(payload) {
    return Boolean(payload?.videoUrl);
  }

  function normalizePreviewPayload(payload, fallbackJob = null) {
    if (!payload) {
      return null;
    }

    return {
      jobId: payload.jobId || fallbackJob?.id || '',
      prompt: payload.prompt || fallbackJob?.prompt || '',
      mode: payload.mode || fallbackJob?.mode || 'hybrid',
      outputFormat: payload.outputFormat || fallbackJob?.outputFormat || 'reel',
      voiceId: payload.voiceId || fallbackJob?.voiceId || 'af_sarah',
      narratorEnabled:
        typeof payload.narratorEnabled === 'boolean'
          ? payload.narratorEnabled
          : Boolean(fallbackJob?.narratorEnabled),
      targetDuration: Number(payload.targetDuration || fallbackJob?.targetDuration || 45),
      script: payload.script || '',
      scenes: Array.isArray(payload.scenes) ? payload.scenes : [],
      logs: Array.isArray(payload.logs) ? payload.logs : []
    };
  }

  async function retryFromStage(stage) {
    if (!job?.id || !prompt.trim() || loading) {
      return;
    }

    setError('');
    setResult(null);
    setLoading(true);

    const controller = new AbortController();
    requestAbortRef.current = controller;

    setJob((currentJob) =>
      currentJob
        ? {
            ...currentJob,
            status: 'processing',
            stage,
            logs: [
              ...(currentJob.logs || []),
              {
                stage,
                message: `Restarting from ${stage}.`,
                timestamp: new Date().toISOString()
              }
            ]
          }
        : currentJob
    );

    persistHistory({
      jobId: job.id,
      prompt,
      mode,
      outputFormat,
      voiceId,
      narratorEnabled,
      targetDuration: Number(targetDuration),
      status: 'processing',
      stage,
      videoUrl: '',
      downloadUrl: '',
      subtitlesDownloadUrl: '',
      videoFormat: '',
      videoSizeBytes: 0,
      createdAt: job.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      error: ''
    });
    startPolling(job.id);

    try {
      const response = await fetch(`${backendUrl}/jobs/${job.id}/retry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          mode,
          outputFormat,
          voiceId,
          narratorEnabled,
          targetDuration: Number(targetDuration),
          stage
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to restart from this stage.');
      }

      setJob((currentJob) => ({
        ...(currentJob || {}),
        id: data.jobId,
        status: 'completed',
        stage: 'completed',
        logs: data.logs || currentJob?.logs || []
      }));
      setResult(normalizeResultPayload(data));
      persistHistory({
        jobId: data.jobId,
        prompt,
        mode: data.mode,
        outputFormat: data.outputFormat || outputFormat,
        voiceId: data.selectedVoiceId || data.voiceId || voiceId,
        narratorEnabled: typeof data.narratorEnabled === 'boolean' ? data.narratorEnabled : narratorEnabled,
        targetDuration: data.targetDuration,
        status: 'completed',
        stage: 'completed',
        videoUrl: data.videoUrl,
        downloadUrl: data.downloadUrl,
        subtitlesDownloadUrl: data.subtitlesDownloadUrl || '',
        videoFormat: data.videoFormat,
        videoSizeBytes: data.videoSizeBytes,
        createdAt: job.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        error: ''
      });
    } catch (retryError) {
      if (retryError.name === 'AbortError') {
        return;
      }

      setError(retryError.message || 'Failed to restart from this stage.');
      setJob((currentJob) =>
        currentJob
          ? {
              ...currentJob,
              status: 'failed',
              stage
            }
          : null
      );
      persistHistory({
        jobId: job.id,
        prompt,
        mode,
        outputFormat,
        voiceId,
        narratorEnabled,
        status: 'failed',
        stage,
        videoUrl: '',
        downloadUrl: '',
        subtitlesDownloadUrl: '',
        videoFormat: '',
        videoSizeBytes: 0,
        createdAt: job.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        error: retryError.message || 'Failed to restart from this stage.'
      });
    } finally {
      requestAbortRef.current = null;
      setLoading(false);
    }
  }

  async function approveScript() {
    if (!job?.id || loading) {
      return;
    }

    setError('');
    setLoading(true);

    const controller = new AbortController();
    requestAbortRef.current = controller;

    setJob((currentJob) =>
      currentJob
        ? {
            ...currentJob,
            status: 'processing',
            stage: 'visuals'
          }
        : currentJob
    );
    startPolling(job.id);

    try {
      const response = await fetch(`${backendUrl}/jobs/${job.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          mode,
          outputFormat,
          voiceId,
          narratorEnabled,
          targetDuration: Number(targetDuration)
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to continue after approval.');
      }

      setJob((currentJob) => ({
        ...(currentJob || {}),
        id: data.jobId,
        status: data.status || 'processing',
        stage: data.stage || 'visuals',
        error: ''
      }));
      persistHistory({
        jobId: data.jobId,
        prompt,
        mode,
        outputFormat,
        voiceId,
        narratorEnabled,
        targetDuration: Number(targetDuration),
        status: data.status || 'processing',
        stage: data.stage || 'visuals',
        videoUrl: '',
        downloadUrl: '',
        subtitlesDownloadUrl: '',
        videoFormat: '',
        videoSizeBytes: 0,
        createdAt: job.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        error: ''
      });
    } catch (approveError) {
      if (approveError.name === 'AbortError') {
        return;
      }

      setError(approveError.message || 'Failed to continue after approval.');
      setJob((currentJob) =>
        currentJob
          ? {
              ...currentJob,
              status: 'awaiting_approval',
              stage: 'script'
            }
          : null
      );
    } finally {
      requestAbortRef.current = null;
      setLoading(false);
    }
  }

  async function openHistoryItem(item) {
    setError('');
    setSidebarOpen(false);

    try {
      const response = await fetch(`${backendUrl}/jobs/${item.jobId}`);

      if (!response.ok) {
        if (response.status === 404) {
          const fallbackJob = {
            id: item.jobId,
            prompt: item.prompt,
            mode: item.mode || 'hybrid',
            outputFormat: item.outputFormat || 'reel',
            voiceId: item.voiceId || 'af_sarah',
            narratorEnabled: Boolean(item.narratorEnabled),
            targetDuration: Number(item.targetDuration || 45),
            status: item.status || 'completed',
            stage: item.stage || 'completed',
            logs: Array.isArray(item.logs) ? item.logs : []
          };

          setPrompt(fallbackJob.prompt || '');
          setMode(fallbackJob.mode || 'hybrid');
          setOutputFormat(fallbackJob.outputFormat || 'reel');
          setVoiceId(fallbackJob.voiceId || 'af_sarah');
          setNarratorEnabled(Boolean(fallbackJob.narratorEnabled));
          setTargetDuration(String(fallbackJob.targetDuration || 45));
          setJob(fallbackJob);
          setLoading(false);
          stopPolling();
          setResult(
            hasPlayableResult(item)
              ? normalizeResultPayload(
                  {
                    jobId: item.jobId,
                    prompt: item.prompt,
                    mode: item.mode,
                    outputFormat: item.outputFormat,
                    voiceId: item.voiceId,
                    narratorEnabled: item.narratorEnabled,
                    targetDuration: item.targetDuration,
                    videoUrl: item.videoUrl,
                    downloadUrl: item.downloadUrl,
                    subtitlesDownloadUrl: item.subtitlesDownloadUrl,
                    videoFormat: item.videoFormat,
                    videoSizeBytes: item.videoSizeBytes,
                    logs: item.logs || []
                  },
                  fallbackJob
                )
              : null
          );
          return;
        }

        throw new Error('Failed to open saved project.');
      }

      const nextJob = await response.json();
      setPrompt(nextJob.prompt || '');
      setMode(nextJob.mode || 'hybrid');
      setOutputFormat(nextJob.outputFormat || 'reel');
      setVoiceId(nextJob.voiceId || nextJob.project?.voiceId || 'af_sarah');
      setNarratorEnabled(Boolean(nextJob.narratorEnabled ?? nextJob.project?.narratorEnabled));
      setTargetDuration(String(nextJob.targetDuration || 45));
      setJob(nextJob);

      if (nextJob.status === 'processing' || nextJob.status === 'queued') {
        setLoading(true);
        setResult(null);
        startPolling(nextJob.id);
        return;
      }

      stopPolling();
      setLoading(false);

      if (nextJob.status === 'awaiting_approval' && nextJob.project) {
        setResult(normalizePreviewPayload(nextJob.project, nextJob));
      } else if (nextJob.project && hasPlayableResult(nextJob.project)) {
        setResult(normalizeResultPayload(nextJob.project, nextJob));
      } else {
        setResult(null);
      }
    } catch (openError) {
      setError(openError.message || 'Failed to open saved project.');
    }
  }

  async function handleStop() {
    if (!job?.id || job.status !== 'processing') {
      return;
    }

    try {
      await fetch(`${backendUrl}/jobs/${job.id}/cancel`, {
        method: 'POST'
      });
    } catch {
      // Ignore cancel network failures and rely on polling.
    }

    if (requestAbortRef.current) {
      requestAbortRef.current.abort();
      requestAbortRef.current = null;
    }

    stopPolling();
    setLoading(false);
    setJob((currentJob) =>
      currentJob
        ? {
            ...currentJob,
            status: 'cancelled'
          }
        : currentJob
    );
    persistHistory({
      jobId: job.id,
      prompt: job.prompt,
      mode: job.mode,
      outputFormat: job.outputFormat || outputFormat,
      voiceId: job.voiceId || voiceId,
      narratorEnabled: Boolean(job.narratorEnabled),
      targetDuration: job.targetDuration,
      status: 'cancelled',
      stage: job.stage || 'queued',
      videoUrl: job.result?.videoUrl || '',
      downloadUrl: job.result?.downloadUrl || '',
      subtitlesDownloadUrl: job.result?.subtitlesDownloadUrl || '',
      videoFormat: job.result?.videoFormat || '',
      videoSizeBytes: job.result?.videoSizeBytes || 0,
      createdAt: job.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      error: ''
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!prompt.trim()) {
      setError('Please enter a prompt.');
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);
    setJob(null);
    const previewJobId =
      typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `job-${Date.now()}`;

    try {
      const controller = new AbortController();
      requestAbortRef.current = controller;

      setJob({
        id: previewJobId,
        prompt,
        mode,
        outputFormat,
        voiceId,
        narratorEnabled,
        targetDuration: Number(targetDuration),
        status: 'processing',
        stage: 'queued',
        logs: [
          {
            stage: 'queued',
            message: 'Job accepted and waiting to start.',
            timestamp: new Date().toISOString()
          }
        ]
      });
      persistHistory({
        jobId: previewJobId,
        prompt,
        mode,
        outputFormat,
        voiceId,
        narratorEnabled,
        targetDuration: Number(targetDuration),
        status: 'processing',
        stage: 'queued',
        videoUrl: '',
        downloadUrl: '',
        subtitlesDownloadUrl: '',
        videoFormat: '',
        videoSizeBytes: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        error: ''
      });
      startPolling(previewJobId);

      const response = await fetch(`${backendUrl}/generate-script`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          mode,
          outputFormat,
          voiceId,
          narratorEnabled,
          targetDuration: Number(targetDuration),
          jobId: previewJobId
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Video generation failed.');
      }

      setJob((currentJob) => ({
        ...(currentJob || {}),
        id: data.jobId,
        status: 'awaiting_approval',
        stage: 'script',
        logs: data.logs || currentJob?.logs || []
      }));
      setResult(normalizePreviewPayload(data));
      persistHistory({
        jobId: data.jobId,
        prompt,
        mode: data.mode,
        outputFormat: data.outputFormat || outputFormat,
        voiceId: data.voiceId || voiceId,
        narratorEnabled: typeof data.narratorEnabled === 'boolean' ? data.narratorEnabled : narratorEnabled,
        targetDuration: data.targetDuration,
        status: 'awaiting_approval',
        stage: 'script',
        videoUrl: '',
        downloadUrl: '',
        subtitlesDownloadUrl: '',
        videoFormat: '',
        videoSizeBytes: 0,
        createdAt: new Date().toISOString()
      });
    } catch (submitError) {
      if (submitError.name === 'AbortError') {
        return;
      }

      setError(submitError.message || 'Something went wrong.');
      setJob((currentJob) =>
        currentJob
          ? {
              ...currentJob,
              status: 'failed',
              stage: currentJob.stage || 'failed'
            }
          : null
      );
      persistHistory({
        jobId: previewJobId,
        prompt,
        mode,
        outputFormat,
        voiceId,
        narratorEnabled,
        targetDuration: Number(targetDuration),
        status: 'failed',
        stage: 'queued',
        videoUrl: '',
        downloadUrl: '',
        subtitlesDownloadUrl: '',
        videoFormat: '',
        videoSizeBytes: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        error: submitError.message || 'Something went wrong.'
      });
    } finally {
      requestAbortRef.current = null;
      setLoading(false);
    }
  }

  const selectedVoice = voices.find((voice) => voice.id === voiceId) || null;

  return (
    <main className="page-shell">
      <button
        aria-expanded={sidebarOpen}
        aria-label="Open history sidebar"
        className="sidebar-toggle"
        onClick={() => setSidebarOpen(true)}
        title="History"
        type="button"
      >
        <HistoryIcon />
      </button>

      {sidebarOpen ? <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} type="button" /> : null}

      <aside className={`sidebar-panel ${sidebarOpen ? 'sidebar-panel-open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-header-row">
            <span className="eyebrow">Workspace</span>
            <button aria-label="Close history sidebar" className="sidebar-close" onClick={() => setSidebarOpen(false)} title="Close" type="button">
              <CloseIcon />
            </button>
          </div>
          <h2>History</h2>
        </div>

        <div className="history-sidebar-list">
          {history.length ? (
            history.map((item) => (
              <button
                aria-label={`Open ${historyTitle(item.prompt)}`}
                className={`history-sidebar-item ${isHistoryActive(item) ? 'history-sidebar-item-active' : ''}`}
                key={item.jobId}
                onClick={() => openHistoryItem(item)}
                type="button"
              >
                <div className="history-sidebar-topline">
                  <strong>{historyTitle(item.prompt)}</strong>
                  <span className={`job-badge job-badge-${item.status || 'processing'}`}>{item.status || 'processing'}</span>
                </div>
              <span>Stage: {item.stage || 'queued'}</span>
            </button>
            ))
          ) : (
            <div className="history-empty">
              <strong>No history yet</strong>
              <span>Your generations will appear here as soon as they start.</span>
            </div>
          )}
        </div>
      </aside>

      <section className="main-panel">
        <section className="hero-card">
          <div className="hero-copy">
            <span className="eyebrow">AI Video Pipeline</span>
            <h1>Auto Video Generator</h1>
            <p>Turn a topic into a narrated video with stock footage, motion graphics, or a hybrid mix.</p>
          </div>

          <form className="prompt-form" onSubmit={handleSubmit}>
            <label htmlFor="prompt">Prompt</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Example: Explain why electric cars are changing city life."
              rows={5}
            />

            <ModeSelector value={mode} onChange={setMode} disabled={loading} />
            <OutputFormatSelector value={outputFormat} onChange={setOutputFormat} disabled={loading} />
            <VoiceSelector value={voiceId} onChange={setVoiceId} voices={voices.length ? voices : [{id: 'af_sarah', label: 'Sarah', tone: 'Warm storyteller'}]} disabled={loading} />
            {selectedVoice ? (
              <p className="voice-sample">
                <strong>Sample:</strong> {selectedVoice.sample}
              </p>
            ) : null}
            <NarratorSelector value={narratorEnabled} onChange={setNarratorEnabled} disabled={loading} />

            <label htmlFor="target-duration">Duration</label>
            <div className="time-selector" id="target-duration">
              <div className="time-field">
                <span>Min</span>
                <input
                  type="number"
                  min="0"
                  max="3"
                  step="1"
                  value={durationMinutes}
                  onChange={(event) => setDurationPart('minutes', event.target.value)}
                  disabled={loading}
                />
              </div>
              <div className="time-separator">:</div>
              <div className="time-field">
                <span>Sec</span>
                <input
                  type="number"
                  min="0"
                  max="59"
                  step="1"
                  value={durationSeconds}
                  onChange={(event) => setDurationPart('seconds', event.target.value)}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="action-row">
              <button disabled={loading} type="submit">
                {loading ? 'Generating video...' : 'Generate Video'}
              </button>
              {job?.status === 'processing' ? (
                <button className="stop-button" onClick={handleStop} type="button">
                  Stop
                </button>
              ) : null}
            </div>
          </form>

          {error ? <p className="status error">{error}</p> : null}

          {job ? (
            <section className="pipeline-card">
              <div className="result-header">
                <h2>Pipeline Stages</h2>
                <span className={`job-badge job-badge-${job.status}`}>{job.status}</span>
              </div>

              <div className="stage-grid">
                {pipelineStages.map((stage) => (
                  <article className={`stage-item stage-${getStageStatus(stage)}`} key={stage}>
                    <div className="stage-card-header">
                      <strong>{stage}</strong>
                      {stage !== 'completed' ? (
                        <button
                          aria-label={`Restart from ${stage}`}
                          className="stage-retry-button"
                          disabled={loading}
                          onClick={() => retryFromStage(stage === 'queued' ? 'script' : stage)}
                          title={`Restart from ${stage}`}
                          type="button"
                        >
                          <PlayIcon />
                        </button>
                      ) : null}
                    </div>
                    <span>{getStageStatus(stage)}</span>
                  </article>
                ))}
              </div>

              <p className="status">
                Current stage: <strong>{job.stage}</strong>
              </p>

              <p className="status">
                Mode: <strong>{job.mode || mode}</strong>
              </p>

              <p className="status">
                Output: <strong>{job.outputFormat || outputFormat}</strong>
              </p>

              <p className="status">
                Voice: <strong>{selectedVoice?.label || result?.voiceId || job.voiceId || voiceId}</strong>
              </p>

              <p className="status">
                Narrator: <strong>{job.narratorEnabled ? 'With narrator' : 'Without narrator'}</strong>
              </p>

              <p className="status">
                Duration: <strong>{job.targetDuration || Number(targetDuration)}s</strong>
              </p>

              {job.status === 'awaiting_approval' && result ? (
                <div className="approval-strip">
                  <span>Script ready. Approve to continue rendering.</span>
                  <button disabled={loading} onClick={approveScript} type="button">
                    {loading ? 'Continuing...' : 'Approve Script'}
                  </button>
                </div>
              ) : null}

              <div className="scene-list">
                {(job.logs || []).map((entry, index) => (
                  <article className={`scene-item scene-item-${getLogProgress(entry, index, job.logs || []).state}`} key={`${entry.timestamp}-${index}`}>
                    <div className="scene-item-header">
                      <strong>{entry.stage}</strong>
                      <span className="scene-progress-badge">{getLogProgress(entry, index, job.logs || []).percent}%</span>
                    </div>
                    <span>{entry.message}</span>
                    <div className="scene-progress-row">
                      {getLogProgress(entry, index, job.logs || []).state === 'active' ? (
                        <>
                          <span className="scene-spinner-wrap">
                            <SpinnerIcon />
                            <em>Loading</em>
                          </span>
                          <div aria-hidden="true" className="scene-progress-bar">
                            <div
                              className="scene-progress-bar-fill"
                              style={{width: `${getLogProgress(entry, index, job.logs || []).percent}%`}}
                            />
                          </div>
                        </>
                      ) : (
                        <div aria-hidden="true" className="scene-progress-bar">
                          <div
                            className="scene-progress-bar-fill"
                            style={{width: `${getLogProgress(entry, index, job.logs || []).percent}%`}}
                          />
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {result && hasPlayableResult(result) ? (
            <section className="result-card">
              <div className="result-header">
                <h2>Rendered Video</h2>
                <div className="action-row">
                  {result.filesUrl ? (
                    <a className="download-link" href={result.filesUrl} target="_blank" rel="noreferrer">
                      Open Folder
                    </a>
                  ) : null}
                  <a className="download-link" href={result.videoUrl} target="_blank" rel="noreferrer">
                    Open Video
                  </a>
                  {result.subtitlesDownloadUrl ? (
                    <a className="download-link" href={result.subtitlesUrl || result.subtitlesDownloadUrl} target="_blank" rel="noreferrer">
                      Open SRT
                    </a>
                  ) : null}
                </div>
              </div>

              <video controls preload="metadata" src={result.videoUrl} />

            <div className="scene-list">
              {(Array.isArray(result.scenes) ? result.scenes : []).map((scene, index) => (
                <article className="scene-item" key={`${scene.text}-${index}`}>
                  <strong>Scene {index + 1}</strong>
                  <span>{scene.text}</span>
                  <span>{scene.type}</span>
                  <span>{scene.visual}</span>
                  <span>{Array.isArray(scene.keywords) ? scene.keywords.join(', ') : ''}</span>
                  <span>{scene.duration}s</span>
                </article>
              ))}
            </div>

              <p className="status">Voice provider: {result.voiceProvider}</p>
              <p className="status">Voice: {voices.find((voice) => voice.id === result.voiceId)?.label || result.voiceId}</p>
              <p className="status">Narrator: {result.narratorEnabled ? 'With narrator' : 'Without narrator'}</p>
              <p className="status">Narrator provider: {result.narratorProvider || 'none'}</p>
              <p className="status">Visual mode: {result.mode}</p>
              <p className="status">Output type: {result.outputFormat || outputFormat}</p>
              <p className="status">Format: {result.videoFormat || 'MP4'}</p>
              <p className="status">Size: {formatBytes(result.videoSizeBytes)}</p>
            </section>
          ) : null}

          {job?.status === 'awaiting_approval' && result && !hasPlayableResult(result) && result.script ? (
            <section className="result-card">
              <div className="result-header">
                <h2>Script Approval</h2>
              </div>

              <p className="status">{result.script}</p>

              <div className="scene-list">
                {(Array.isArray(result.scenes) ? result.scenes : []).map((scene, index) => (
                  <article className="scene-item" key={`${scene.text}-${index}`}>
                    <strong>Scene {index + 1}</strong>
                    <span>{scene.text}</span>
                    <span>{scene.type}</span>
                    <span>{scene.visual}</span>
                    <span>{Array.isArray(scene.keywords) ? scene.keywords.join(', ') : ''}</span>
                    <span>{scene.duration}s</span>
                  </article>
                ))}
              </div>

              <div className="action-row">
                <button disabled={loading} onClick={approveScript} type="button">
                  {loading ? 'Continuing...' : 'Approve Script'}
                </button>
              </div>
            </section>
          ) : null}
        </section>
      </section>
      <div className="version-badge">{appVersion}</div>
    </main>
  );
}
