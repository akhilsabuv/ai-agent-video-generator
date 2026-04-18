# Auto Video Generator

Create short narrated videos from a text prompt using:

- Gemini for script and scene planning
- Pexels for stock footage lookup
- Remotion-style motion scene generation
- Kokoro for local text-to-speech
- MuseTalk for optional talking-avatar narration
- FFmpeg for subtitles, compositing, and final assembly
- Express for the backend API
- Next.js for the frontend

## What It Does

The app turns a prompt into a multi-stage video project:

1. Generate a script and scene plan
2. Let the user review and approve the script
3. Build visuals in `stock`, `motion`, or `hybrid` mode
4. Generate narration with a selectable Kokoro voice
5. Optionally render a narrator avatar with MuseTalk
6. Create subtitles
7. Assemble the final MP4 and metadata

The UI also includes:

- voice preview playback
- output format switching between `video` and `reel`
- job history
- stage-by-stage progress tracking
- retry from a failed stage
- cancellation for active jobs
- links to the final video, subtitle file, and generated assets

## Project Structure

```text
.
├── assets/                 # narrator avatar, music, static assets
├── frontend/               # Next.js UI
├── MuseTalk/               # local MuseTalk checkout used by the backend
├── remotion/               # separate Remotion sandbox/composition workspace
├── server/                 # backend services, config, docs, helpers
├── temp/                   # per-job working files
├── videos/                 # final rendered outputs
├── Dockerfile              # backend image
├── docker-compose.yml      # frontend + backend orchestration
├── index.js                # main backend entrypoint
└── README.md
```

## Requirements

### Docker path

- Docker Desktop

### Local non-Docker path

- Node.js 20+
- npm
- Python 3.11+
- `ffmpeg`
- `ffprobe`

MuseTalk and Kokoro dependencies are heavier than the Node side, so Docker is the easiest way to get a working full pipeline.

## Environment Variables

Start from the example file:

```bash
cp .env.example .env
```

Required:

```bash
GEMINI_API_KEY=your_google_ai_studio_api_key
PEXELS_API_KEY=your_pexels_api_key
```

Common optional settings:

```bash
GEMINI_MODEL=gemini-2.5-flash
PYTHON_PATH=python3
MUSE_TALK_PYTHON_PATH=/opt/conda/envs/musetalk/bin/python
KOKORO_VOICE=af_sarah
KOKORO_LANGUAGE=en-us
KOKORO_SPEED=1.0
KOKORO_PROVIDER=auto
MUSE_TALK_ROOT=/app/MuseTalk
MUSE_TALK_AVATAR_IMAGE=/app/assets/narrator/avatar.png
MUSE_TALK_VERSION=v15
MUSE_TALK_FPS=10
MUSE_TALK_BATCH_SIZE=1
MUSE_TALK_BBOX_SHIFT=0
MUSE_TALK_EXTRA_MARGIN=10
MUSE_TALK_USE_FLOAT16=false
MUSE_TALK_AUTO_SETUP=true
NARRATOR_SEGMENT_SECONDS=2
NARRATOR_OVERLAY_WIDTH_VIDEO=220
NARRATOR_OVERLAY_WIDTH_REEL=180
BACKEND_PORT=3001
FRONTEND_PORT=7878
PUBLIC_BACKEND_URL=http://localhost:3001
NEXT_PUBLIC_BACKEND_URL=http://localhost:3001
```

Notes:

- `GEMINI_API_KEY` powers script and planning generation.
- `PEXELS_API_KEY` is needed when `stock` or `hybrid` mode pulls stock footage.
- The backend actually listens on `PORT` and defaults to `3001`.
- The frontend reads `NEXT_PUBLIC_BACKEND_URL`.

## Run With Docker

Build and start everything:

```bash
docker compose up --build
```

Run in the background:

```bash
docker compose up -d --build
```

Open:

- Frontend: [http://localhost:7878](http://localhost:7878)
- Backend health: [http://localhost:3001/health](http://localhost:3001/health)
- API docs: [http://localhost:3001/docs](http://localhost:3001/docs)

Stop:

```bash
docker compose down
```

View logs:

```bash
docker compose logs -f backend
docker compose logs -f frontend
```

## Run Locally

Install root dependencies:

```bash
npm install
```

Install frontend dependencies:

```bash
cd frontend
npm install
cd ..
```

Start the backend:

```bash
npm run dev
```

Start the frontend in another terminal:

```bash
cd frontend
npm run dev -- --port 7878
```

Open:

- Frontend: [http://localhost:7878](http://localhost:7878)
- Backend: [http://localhost:3001](http://localhost:3001)

## Frontend Workflow

1. Enter a prompt.
2. Choose a visual mode: `stock`, `motion`, or `hybrid`.
3. Choose an output type: `video` or `reel`.
4. Pick a Kokoro voice and preview it.
5. Turn the narrator avatar on or off.
6. Set a target duration between 15 and 180 seconds.
7. Generate the script preview.
8. Approve the script to continue the render pipeline.
9. Watch job progress stage by stage.
10. Open the final MP4, subtitles, or generated files page.

## API Overview

The backend exposes a small job-based API.

### System

- `GET /health`  
  Returns `{ "ok": true }`.

- `GET /openapi.json`  
  Returns the OpenAPI spec.

- `GET /docs`  
  Swagger UI for the API.

### Voices

- `GET /voices`  
  Returns available Kokoro voices plus a preview URL for each one.

- `GET /voices/:id/preview`  
  Returns a generated preview audio file for that voice.

### Jobs

- `GET /jobs?limit=20`  
  Returns recent jobs.

- `GET /jobs/:id`  
  Returns job status, logs, progress, and project metadata.

- `GET /jobs/:id/files`  
  Returns a simple HTML listing of generated files for a finished job.

- `POST /jobs/:id/cancel`  
  Cancels an active job and attempts to stop child processes.

- `POST /jobs/:id/retry`  
  Restarts a job from one of these stages:
  `script`, `visuals`, `voice`, `narrator`, `subtitles`, `assembly`

- `POST /jobs/:id/approve`  
  Approves a script-preview job and continues rendering from `visuals`.

### Generation

- `POST /generate-script`  
  Generates script + scene plan only and stores the job in `awaiting_approval`.

- `POST /generate-video`  
  Runs the full pipeline immediately without waiting for approval.

Example request body:

```json
{
  "prompt": "Why urban trees matter in hot cities",
  "mode": "hybrid",
  "outputFormat": "reel",
  "voiceId": "af_sarah",
  "narratorEnabled": true,
  "targetDuration": 45
}
```

## Output Files

Each completed job writes files into `videos/<job-id>/`, typically including:

- `final.mp4`
- `metadata.json`
- `subtitles.srt`

Working files for in-progress jobs are stored in `temp/<job-id>/`.

## Main Pipeline Stages

- `script`
- `visuals`
- `voice`
- `narrator`
- `subtitles`
- `assembly`

These stages appear in the job logs and are also used for retry/resume behavior.

## Notes

- If MuseTalk fails, the pipeline falls back to finishing the video without the narrator overlay.
- Voice previews are prebuilt in the background when the backend starts.
- `stock` mode depends on Pexels results; `motion` mode avoids stock footage; `hybrid` mixes both approaches.
- The `remotion/` directory is a separate workspace for composition/render experiments and manual rendering.
