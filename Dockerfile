FROM node:20-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
  ffmpeg \
  ca-certificates \
  build-essential \
  fonts-dejavu-core \
  git \
  libgl1 \
  libsm6 \
  libxext6 \
  libxrender1 \
  python3 \
  python3-dev \
  python3-pip \
  python3-venv \
  espeak-ng \
  wget \
  ninja-build \
  libasound2 \
  libatk-bridge2.0-0 \
  libatk1.0-0 \
  libcairo2 \
  libcups2 \
  libdrm2 \
  libgbm1 \
  libglib2.0-0 \
  libgtk-3-0 \
  libnspr4 \
  libnss3 \
  libpango-1.0-0 \
  libpangocairo-1.0-0 \
  libx11-6 \
  libx11-xcb1 \
  libxcb1 \
  libxcomposite1 \
  libxdamage1 \
  libxfixes3 \
  libxkbcommon0 \
  libxrandr2 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV VIRTUAL_ENV=/opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

RUN python3 -m venv ${VIRTUAL_ENV}

COPY package.json ./package.json
RUN npm install

COPY server/requirements-kokoro.txt ./server/requirements-kokoro.txt
RUN /opt/venv/bin/pip install --upgrade pip \
  && /opt/venv/bin/pip install -r ./server/requirements-kokoro.txt \
  && /opt/venv/bin/python -m spacy download en_core_web_sm

COPY server/requirements-musetalk.txt ./server/requirements-musetalk.txt
RUN /opt/venv/bin/pip install --no-cache-dir --upgrade pip setuptools wheel \
  && /opt/venv/bin/pip install --no-cache-dir -r ./server/requirements-musetalk.txt \
  && /opt/venv/bin/pip install --no-cache-dir mmengine \
  && /opt/venv/bin/pip install --no-cache-dir Cython \
  && /opt/venv/bin/pip install --no-cache-dir --no-build-isolation chumpy \
  && /opt/venv/bin/pip install --no-cache-dir --no-build-isolation xtcocotools \
  && /opt/venv/bin/pip install --no-cache-dir mmcv-lite==2.0.1 mmdet==3.1.0 mmpose==1.1.0 --no-build-isolation

COPY MuseTalk ./MuseTalk

COPY index.js ./index.js
COPY server ./server
COPY assets ./assets
COPY videos ./videos
COPY temp ./temp

ENV NODE_ENV=production
ENV PYTHON_PATH=/opt/venv/bin/python
ENV MUSE_TALK_PYTHON_PATH=/opt/venv/bin/python
ENV MUSE_TALK_SIMPLE_PREPROCESS=true
ENV PYTHONPATH=/app/MuseTalk:/app/MuseTalk/musetalk/utils

EXPOSE 3001

RUN chmod +x /app/server/scripts/docker-entrypoint.sh /app/server/scripts/bootstrap-musetalk.sh

ENTRYPOINT ["/app/server/scripts/docker-entrypoint.sh"]
CMD ["npm", "start"]
