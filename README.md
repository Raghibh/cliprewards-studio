# ClipRewards Studio

An AI-powered **YouTube & Desktop Video Clipper** tailored for **[Content Rewards](https://contentrewards.com/)** creators. Turn long-form podcasts, streams, and videos into viral **9:16 vertical shorts** with **line-by-line animated captions**, an **interactive live preview**, **auto face-tracking**, **split-screen mode**, **waveform silence removal**, and **multi-clip batch export**.

---

## Features

- **Dual Video Ingestion + Split-Screen B-Roll**
  - **YouTube URL Import**: Paste any YouTube link (`yt-dlp` downloads up to 1080p MP4).
  - **Desktop Video Upload**: Drag-and-drop local `.mp4`, `.mov`, `.webm`, or `.mkv` files.
  - **Split-Screen Mode**: Stack a secondary gameplay/B-roll clip (`1080×960` top + `1080×960` bottom), or use the built-in procedural ambient loop.
  - **1-Click 22s Sample Demo**: Instant demo clip with pre-loaded captions, waveform, and viral hooks.
- **Interactive 9:16 Live Preview Player**
  - **3 Framing Modes**: `Blur Fit`, `Face Crop`, and `Split-Screen`.
  - **Auto Face-Tracking**: Samples clip frames with OpenCV Haar cascade (graceful center fallback) + manual **Focus X** slider (`15%–85%`).
  - **Drag-and-Drop Caption Positioning**: Drag captions directly inside the vertical frame with live `(X%, Y%)` coordinates.
  - **TikTok / Reels Safe-Zone Overlay**: Toggle UI dead-zone guides so captions never collide with Like/Comment/Share icons.
- **Audio Waveform & Dead-Silence Remover**
  - **Clickable Waveform Timeline**: Visualizes 120 RMS amplitude bars and highlights detected dead-air silences (`> 0.6s`).
  - **1-Click Silence Cutting**: Preview automatically skips silent pauses and FFmpeg removes them on export while remapping `.ass` caption timestamps.
- **Line-by-Line & Word-by-Word Animated Captions**
  - **Dual-Mode Whisper Transcription**: Free offline **Local Whisper** (`openai-whisper`) or **OpenAI Whisper API** (`whisper-1`).
  - **6 Viral Caption Presets**: *Hormozi Pop*, *Creator Cyan*, *Podcast Clean*, *Neon Cyber*, *CPM Emerald*, *Editorial Clean*.
  - **Interactive Line & Word Editor**: Click any line to jump the playhead, edit text inline, split long lines, or toggle individual keyword emphasis.
- **Multi-Clip Batch Export & Content Rewards Campaign Mode**
  - **Batch Export**: Check multiple AI Viral Hook Finder suggestions and render all 9:16 clips in one queue.
  - **CPM Earnings Estimator & Compliance Checklist**: Pre-configured Content Rewards campaign presets with duration, caption, and watermark checks.
- **AI Video Assembler Tab (Multi-Clip + Free Voiceover)**
  - **Multi-Clip Sequence Builder**: Upload multiple `.mp4` clips, phone screen recordings, or images (with automatic Ken Burns pan/zoom), drag to reorder, and crossfade seamlessly.
  - **Free Neural Voiceover (`edge-tts`)**: Choose US/UK voices (Andrew, Ava, Ryan, etc.) and speed (`0.90x–1.25x`), preview audio, and generate `$0` voiceovers.
  - **Auto-Fit to Voiceover Length**: Automatically trims or loops your stitched sequence so the video ends cleanly when the narration finishes.
  - **Background Music + Auto-Ducking**: Attach an `.mp3` track and automatically dip music volume under the voiceover using FFmpeg `sidechaincompress`.
  - **100% Script-Synced Captions**: Preserves exact tech & brand names (`TipzzNTrickz`, `AutomateUnit`, `n8n`) via `edge-tts` word boundaries styled with `.ass` presets.
  - **9:16 & 16:9 Export**: Switch between `9:16` Vertical (`1080×1920`) for Shorts/Reels and `16:9` Horizontal (`1920×1080`) for long-form YouTube.
- **Freemium Credits & Subscriptions**
  - **10 Free Starter Clips** per account.
  - **Pay-As-You-Go Credit Packs** (15 / 50 / 150 credits) & **Monthly / Yearly Subscriptions** via Stripe Checkout & Webhooks (with Sandbox Demo Checkout when Stripe keys are unset).
  - Production-ready PostgreSQL / Supabase schema in [prisma/schema.prisma](prisma/schema.prisma).

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20`
- **Python** `>= 3.10`
- **FFmpeg** (`ffmpeg` and `ffprobe` in `PATH`)

### Installation

```bash
# 1. Install Node.js dependencies
npm install

# 2. Install Python worker dependencies
pip install -r worker/requirements.txt

# 3. Copy environment variables
cp .env.example .env.local

# 4. Start the studio
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Stripe Configuration (Optional)

By default, the app uses an interactive **Sandbox Demo Checkout** when `STRIPE_SECRET_KEY` is empty. To enable live Stripe Checkout and webhooks, set these variables in `.env.local`:

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

For local webhook testing with the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
```

---

## Running Tests

```bash
npm test
python -m unittest worker/test_worker.py
```

## License

MIT — see [LICENSE](LICENSE).
