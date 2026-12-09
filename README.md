# ClipRewards Studio 🎬✨

> **Suggested GitHub Repo Description:**  
> `AI-powered YouTube & desktop video clipper for Content Rewards campaigns with interactive 9:16 live preview, face-tracking, split-screen, waveform silence removal, line-by-line animated captions, batch export, 10 free starter clips, credit packs & Stripe subscriptions.`

---

## ✨ Features

- **Dual Video Ingestion + Split-Screen B-Roll**
  - **YouTube URL Import**: Paste any YouTube link (`yt-dlp` downloads up to 1080p MP4).
  - **Desktop Video Upload**: Drag-and-drop local `.mp4`, `.mov`, `.webm`, or `.mkv` files.
  - **Split-Screen B-Roll**: Upload a secondary gameplay/B-roll clip underneath your speaker (`1080×960` top + `1080×960` bottom), or use the built-in procedural ambient loop.
  - **1-Click 22s Sample Demo**: Instant demo clip with pre-loaded captions, waveform, and viral hooks.
- **Interactive 9:16 Live Preview Player**
  - **3 Framing Modes**: `Blur Fit`, `Face Crop`, and `Split-Screen`.
  - **Auto Face-Tracking**: Samples clip frames with OpenCV Haar cascade (graceful center fallback if OpenCV is not installed) + manual **Focus X** slider (`15%–85%`).
  - **Drag-and-Drop Caption Positioning**: Drag captions directly inside the vertical frame with live `(X%, Y%)` coordinates.
  - **TikTok / Reels Safe-Zone Overlay**: Toggle UI dead-zone guides so captions never collide with Like/Comment/Share icons.
- **Audio Waveform & Dead-Silence Remover**
  - **Clickable Waveform Timeline**: Visualizes 120 RMS amplitude bars and highlights detected dead-air silences (`> 0.6s`).
  - **1-Click Silence Cutting**: Preview automatically skips silent pauses and FFmpeg removes them on export while remapping `.ass` caption timestamps to stay synced.
- **Line-by-Line & Word-by-Word Animated Captions**
  - **Dual-Mode Whisper Transcription**: Free offline **Local Whisper** (`openai-whisper`) or **OpenAI Whisper API** (`whisper-1`).
  - **6 Viral Caption Presets**: *Hormozi Pop*, *Creator Cyan*, *Podcast Clean*, *Neon Cyber*, *CPM Emerald*, *Editorial Clean*.
  - **Interactive Line & Word Editor**: Click any line to jump the playhead, edit text inline, split long lines, or toggle individual keyword emphasis.
- **Multi-Clip Batch Export & Content Rewards Campaign Mode**
  - **Batch Export**: Check multiple AI Viral Hook Finder suggestions and render all 9:16 clips in one queue (1 credit per exported clip).
  - **CPM Earnings Estimator & Compliance Checklist**: Pre-configured Content Rewards campaign presets with duration, caption, and watermark checks.
- **Multi-User Accounts, 10 Free Clips, Credits & Subscriptions**
  - **10 Free Starter Clips** per creator account.
  - **Signed Email Session Switcher** (`/api/auth`) backed by isolated workspace state (`.workspace/db.json`) + production-ready [prisma/schema.prisma](prisma/schema.prisma) for PostgreSQL / Supabase.
  - **Pay-As-You-Go Credit Packs** (15 / 50 / 150 credits) & **Monthly / Yearly Subscriptions** via Stripe Checkout & Webhooks (with Instant Sandbox Demo Checkout when keys are unset).

---

## 🚀 Quick Start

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

## 💳 How Payments & Payout Collection Work

1. **Create a Stripe Account**: Sign up at [dashboard.stripe.com](https://dashboard.stripe.com) and complete identity & bank verification (**Settings → Business settings → Bank accounts and scheduling**).
2. **Add Your Stripe Keys to `.env.local`** (or Vercel/host environment variables):
   ```env
   STRIPE_SECRET_KEY=sk_live_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
   NEXT_PUBLIC_APP_URL=https://yourdomain.com
   ```
3. **Register Your Webhook Endpoint**: In Stripe Dashboard → **Developers → Webhooks**, point to:
   `https://yourdomain.com/api/billing/webhook`  
   Subscribe to `checkout.session.completed` and `customer.subscription.deleted`.
4. **How You Collect Money**:
   - When a user buys a credit pack or Monthly/Yearly subscription, `/api/billing/checkout` redirects them to Stripe's hosted Checkout page (cards, Apple Pay, Google Pay, Link).
   - Stripe sends a signed webhook to `/api/billing/webhook`, which grants their credits or activates their subscription automatically.
   - Funds settle directly into your **Stripe Balance** and pay out automatically to your linked **bank account** on your Stripe payout schedule (typically 2–7 business days).

---

## 🐙 Upload to GitHub

```bash
git remote add origin https://github.com/<your-username>/cliprewards-studio.git
git push -u origin main
```

---

## 🧪 Running Tests

```bash
npm test
python -m unittest worker/test_worker.py
```

## 📄 License

MIT — see [LICENSE](LICENSE).
