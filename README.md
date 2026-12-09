# ClipRewards Studio 🎬✨

An interactive, full-stack **YouTube & Desktop Video Clipper** tailored for **[Content Rewards](https://contentrewards.com/)** creators. Turn long-form podcasts, streams, and videos into viral **9:16 vertical shorts** with **line-by-line & word-by-word animated captions**, an **interactive drag-and-drop live preview**, **AI Viral Hook Finder**, and built-in **Free Clips + Credit Packs + Monthly/Yearly Subscriptions**.

---

## ✨ Key Features

- **Dual Video Ingestion**
  - **YouTube URL Import**: Paste any YouTube link (`yt-dlp` downloads up to 1080p MP4).
  - **Desktop Video Upload**: Drag-and-drop local `.mp4`, `.mov`, `.webm`, or `.mkv` files.
  - **1-Click 22s Sample Demo**: Generates an instant demo clip with pre-loaded captions so anyone can test the studio immediately.
- **Interactive 9:16 Live Preview Player**
  - **Drag-and-Drop Caption Positioning**: Drag captions directly inside the vertical frame with live `(X%, Y%)` coordinates.
  - **TikTok / Reels Safe-Zone Overlay**: Toggle UI dead-zone guides so captions never collide with Like/Comment/Share icons.
  - **9:16 Blur Fit & 9:16 Full Crop** modes.
- **Line-by-Line & Word-by-Word Animated Captions**
  - **Dual-Mode Whisper Transcription**:
    - **Local Whisper (`openai-whisper`)**: 100% free & offline word-level timestamps.
    - **OpenAI Whisper API (`whisper-1`)**: Fast cloud transcription when `OPENAI_API_KEY` is set.
  - **6 Viral Caption Presets**: *Hormozi Pop*, *Creator Cyan*, *Podcast Clean*, *Neon Cyber*, *CPM Emerald*, *Editorial Clean*.
  - **Interactive Line & Word Editor**: Click any line to jump the video playhead, edit text inline, split long lines, or click individual words to highlight/pop them.
  - **FFmpeg Burn-In Renderer**: Generates `.ass` (Advanced SubStation Alpha) active-word color & scale pop animations burned into crisp `1080×1920` H.264 MP4 exports.
- **Content Rewards Campaign Mode**
  - Pre-configured campaign templates with **CPM Rate**, **Duration Rules**, and **Required Watermark/Handle**.
  - Interactive **CPM Earnings Estimator** slider (`projected views × CPM`).
  - **Live Campaign Readiness Checklist** before exporting.
  - **AI Viral Hook Finder**: Ranks top 15–55s segments with viral score (`0–100`) using GPT-4o-mini (if `OPENAI_API_KEY` is set) or deterministic local scoring offline.
- **Freemium Credits & Subscriptions**
  - **3 Free Starter Clips** included automatically.
  - **Pay-As-You-Go Credit Packs** (15 / 50 / 150 credits — never expire).
  - **Monthly & Yearly Subscriptions** (Pro Clipper & Studio Unlimited with ~30% annual discount).
  - **Stripe Checkout + Webhooks** ready (`STRIPE_SECRET_KEY`), plus an **Instant Sandbox Demo Checkout** mode when Stripe keys are unset.

---

## 🏗️ Tech Stack

- **Frontend & API**: Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Lucide Icons
- **Media Worker**: Python 3.10+, `ffmpeg` / `ffprobe`, `yt-dlp`, `openai-whisper`, `openai`
- **Billing**: Stripe SDK + local workspace persistence (`.workspace/db.json`)

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js** `>= 20`
- **Python** `>= 3.10`
- **FFmpeg** (`ffmpeg` and `ffprobe` available in `PATH`)

### 2. Install Dependencies

```bash
# Install Node.js dependencies
npm install

# Install Python worker dependencies
pip install -r worker/requirements.txt
```

### 3. Configure Environment Variables

```bash
cp .env.example .env.local
```

> **Note:** Everything works **out of the box with zero API keys** using Local Whisper + Sandbox Demo Billing. Add `OPENAI_API_KEY` and `STRIPE_SECRET_KEY` in `.env.local` whenever you want cloud Whisper/GPT hooks and real Stripe payments.

### 4. Run the Studio

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Running Tests

```bash
# TypeScript billing & compliance tests
npm test

# Python ASS caption & viral hook worker tests
python -m unittest worker/test_worker.py
```

---

## 💳 Stripe Webhook Setup (Production)

1. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `NEXT_PUBLIC_APP_URL` in `.env.local`.
2. Forward webhooks locally with the Stripe CLI:
   ```bash
   stripe listen --forward-to localhost:3000/api/billing/webhook
   ```
3. Optionally set `STRIPE_PRICE_*` IDs in `.env.local` to bind directly to your Stripe Dashboard prices.

---

## 📄 License

MIT License — see [LICENSE](LICENSE).
