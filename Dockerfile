# ClipRewards Studio — Production Docker Image (Node.js + Python + FFmpeg)
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHON_BIN=python3 \
    NEXT_TELEMETRY_DISABLED=1

# Install FFmpeg, Python 3, pip, and system fonts for ASS caption rendering
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    python3-venv \
    fonts-dejavu-core \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python worker dependencies
COPY worker/requirements.txt ./worker/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r worker/requirements.txt

# Install Node.js dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Copy application source
COPY . .

# Build Next.js production bundle
RUN npm run build

# Do not run as root
RUN mkdir -p .workspace && chown -R node:node .workspace .next
USER node

# Persist uploads, renders, and local workspace db
VOLUME ["/app/.workspace"]

EXPOSE 3000

CMD ["npm", "run", "start"]
