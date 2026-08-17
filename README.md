# Trending

Trending is a local YouTube discovery app that re-ranks recent videos using momentum rather than raw popularity alone. It combines views per hour, engagement, and recency to help fast-rising videos surface earlier.

**Project page:** https://anguschik.github.io/trending/

## What it includes

- Regional and category-based trending feeds
- A custom score built from velocity, engagement, and freshness
- Personalized interests and followed channels
- Optional Google sign-in for YouTube subscription sync
- List and grid views, time filters, search, sharing, and a local Watch Later list
- A Chrome extension popup backed by the same local service

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` and add a YouTube Data API key:

   ```env
   YOUTUBE_API_KEY=your_key_here
   ```

3. Start the app:

   ```bash
   npm start
   ```

4. Open http://localhost:3000.

The app caches trending results for 15 minutes. Browser preferences and saved items are stored locally.

## Optional subscription sync

Add these values to `.env` to enable Google OAuth and YouTube subscription sync:

```env
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback
SESSION_SECRET=replace_with_a_random_secret
```

## Browser extension

With the local service running, open Chrome's extensions page, enable Developer mode, choose **Load unpacked**, and select the `extension` folder. The popup expects the service at `http://localhost:3000`.

## How the ranking works

The server filters out Shorts and uploads older than seven days, then scores each remaining video using:

```text
views per hour × engagement boost × recency boost × quality adjustment
```

This project is not affiliated with YouTube.
