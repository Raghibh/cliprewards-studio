# ClipRewards Studio

> Open-source **YouTube & Desktop Video Clipper + AI Video Assembler** built for **[Content Rewards](https://contentrewards.com/)** creators and short-form video teams — by **[AutomateUnit](https://automateunit.com)**.

<p align="center">
  <img src="docs/screenshot.png" alt="ClipRewards Studio: video source, vertical preview and caption editor" width="100%">
</p>

**Free to self-host. No watermark by default.** If it saves you time, please give it a ⭐ so others can find it.

> **Want it set up for you, or a branded version?** [Contact AutomateUnit](https://automateunit.com).
> Only clip videos you own or have permission to use.

Turn long-form podcasts, streams, and AI-generated clips into viral **9:16 vertical shorts** or **16:9 YouTube videos** with **line-by-line animated captions**, **free `edge-tts` voiceovers**, **auto-ducking music**, **face-tracking**, **split-screen mode**, and **waveform silence removal**.

---

## Features

### 1. ClipRewards Clipper (YouTube & Desktop)
- **Dual Video Ingestion + Split-Screen B-Roll**:
  - Paste any YouTube link (`yt-dlp` downloads up to 1080p MP4) or drag-and-drop local `.mp4`, `.mov`, `.webm`, `.mkv` files.
  - Stack a secondary gameplay/B-roll clip (`1080×960` top + `1080×960` bottom), or use the built-in procedural ambient loop.
  - **1-Click 22s Sample Demo** with pre-loaded captions, waveform, and viral hooks.
- **Interactive 9:16 Live Preview Player**:
  - **3 Framing Modes**: `Blur Fit`, `Face Crop`, and `Split-Screen`.
  - **Auto Face-Tracking**: Samples clip frames with OpenCV Haar cascade (graceful center fallback) + manual **Focus X** slider (`15%–85%`).
  - **Drag-and-Drop Caption Positioning** inside the vertical frame + **TikTok / Reels Safe-Zone Overlay**.
- **Audio Waveform & Dead-Silence Remover**:
  - Visualizes 120 RMS amplitude bars and detected dead-air silences (`> 0.6s`).
  - Preview automatically skips silent pauses and FFmpeg trims them on export while keeping `.ass` captions synced.
- **Line-by-Line & Word-by-Word Animated Captions**:
  - **Dual-Mode Whisper Transcription**: Free offline **Local Whisper** (`openai-whisper`) or **OpenAI Whisper API** (`whisper-1`).
  - **6 Viral Caption Presets**: *Hormozi Pop*, *Creator Cyan*, *Podcast Clean*, *Neon Cyber*, *CPM Emerald*, *Editorial Clean*.
- **Multi-Clip Batch Export & Content Rewards Campaign Mode**:
  - Check multiple AI Viral Hook Finder suggestions and export all 9:16 clips in one queue.
  - Pre-configured Content Rewards campaign templates with **CPM Earnings Estimator** and readiness checklist.

### 2. AI Video Assembler (Multi-Clip Sequence + Free Voiceover)
- **Multi-Clip Sequence Builder**: Upload multiple `.mp4` clips, phone screen recordings, or images (with smooth Ken Burns pan/zoom), drag to reorder, and crossfade seamlessly.
- **Built-In Free AI Voiceover (`edge-tts` — `$0`)**: Choose US/UK neural voices (Andrew, Ava, Ryan, Brian, Emma, Sonia) and speed (`0.90x–1.25x`), preview audio, and generate word-accurate narration.
- **Auto-Fit Clips to Voiceover Length**: Automatically trims or loops your stitched sequence so the video ends cleanly when the voiceover finishes.
- **Background Music + Auto-Ducking**: Attach an `.mp3/.wav/.m4a` track and automatically dip music volume under the voiceover using FFmpeg `sidechaincompress`.
- **100% Script-Synced Captions**: Uses `edge-tts` word boundaries aligned to your exact script text so brand & tech names (`TipzzNTrickz`, `AutomateUnit`, `n8n`) are never misspelled.
- **9:16 & 16:9 Export**: Switch between `9:16` Vertical (`1080×1920`) for Shorts/Reels and `16:9` Horizontal (`1920×1080`) for YouTube long-form.

### 3. Optional SaaS Billing & Credits Boilerplate
- **100% Free & Unlimited by Default**: Open-source mode (`SAAS_BILLING_ENABLED=false`) gives every user unlimited exports with zero watermarks or credit walls.
- **Optional SaaS Monetization Mode**: Flip `SAAS_BILLING_ENABLED=true` in `.env.local` to enable **10 Free Starter Clips**, **Credit Packs**, and **Monthly / Yearly Subscriptions** via Stripe Checkout & Webhooks.
- Production PostgreSQL / Supabase schema in [prisma/schema.prisma](prisma/schema.prisma).

---

## Quick Start

### Option A: Local Development

**Prerequisites:** Node.js `>= 20`, Python `>= 3.10`, and FFmpeg (`ffmpeg` + `ffprobe` in `PATH`).

```bash
git clone https://github.com/Raghibh/cliprewards-studio.git
cd cliprewards-studio

# Install Node.js & Python dependencies
npm install
pip install -r worker/requirements.txt

# Copy environment variables & start
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Option B: One-Command Docker Compose

```bash
cp .env.example .env.local
docker compose up --build
```

---

## Accounts and security

- Production (`npm run start` or Docker) requires an email and password. `npm run dev` also allows a guest mode, so do not expose the dev server to the internet.
- There is no email verification or password reset yet. Add both before running a paid public service.
- Data is stored in `.workspace/db.json`, which suits a single server. Move to a database before scaling.

---

## Stripe Configuration (Optional)

In `npm run dev`, an empty `STRIPE_SECRET_KEY` gives a **Sandbox Demo Checkout**; production refuses it. To enable live Stripe Checkout and webhooks, set these variables in `.env.local`:

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

For local webhook testing with the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
# events used: checkout.session.completed, checkout.session.async_payment_succeeded,
# invoice.paid, customer.subscription.deleted
```

---

## Running Tests

```bash
npm test
python -m unittest worker/test_worker.py
```

---

## Built by AutomateUnit

This project is open-sourced under the MIT License by **[AutomateUnit](https://automateunit.com)**.

Need help deploying a private branded version for your agency, building custom **n8n & AI automation workflows**, or launching a **high-speed Shopify / Next.js web application**?  
Visit **[automateunit.com](https://automateunit.com)** to get in touch.

---

## Contributing & License

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).
