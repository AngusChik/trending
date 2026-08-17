require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.YOUTUBE_API_KEY;
const YT_BASE = 'https://www.googleapis.com/youtube/v3';

// OAuth configuration
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/auth/google/callback';
const SESSION_SECRET = process.env.SESSION_SECRET || 'trending-dev-secret';

let oauth2Client = null;
if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
  oauth2Client = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
}

const cache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000;

const CATEGORY_IDS = {
  all:           null,
  music:         '10',
  gaming:        '20',
  movies:        '1',
  sports:        '17',
  news:          '25',
  tech:          '28',
  comedy:        '23',
  entertainment: '24',
  education:     '27',
  style:         '26',
  autos:         '2',
  travel:        '19',
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function parseDuration(iso) {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return parseInt(m[1]||0)*3600 + parseInt(m[2]||0)*60 + parseInt(m[3]||0);
}

function isShort(video) {
  const snippet = video.snippet || {};
  const secs    = parseDuration((video.contentDetails || {}).duration || '');

  if (secs > 0 && secs < 60) return true;

  if (secs >= 60 && secs <= 180) {
    const text = [
      snippet.title || '',
      snippet.description || '',
      ...(snippet.tags || []),
    ].join(' ').toLowerCase();
    return /#shorts?\b/.test(text);
  }

  return false;
}

function trendingScore(video) {
  if (isShort(video)) return 0;

  const stats   = video.statistics || {};
  const snippet = video.snippet || {};
  const details = video.contentDetails || {};

  const views    = parseInt(stats.viewCount)    || 0;
  const likes    = parseInt(stats.likeCount)    || 0;
  const comments = parseInt(stats.commentCount) || 0;
  const hoursOld = (Date.now() - new Date(snippet.publishedAt).getTime()) / 3_600_000;

  if (hoursOld > 168) return 0;

  const velocity        = views / Math.max(1, hoursOld);
  const engagementRate  = (likes + comments * 2) / Math.max(1, views);
  const engagementBoost = 1 + Math.min(engagementRate * 50, 3);
  const recencyBoost    = Math.exp(-hoursOld / 48);
  const qualityPenalty  = (engagementRate < 0.001 && views > 100_000) ? 0.3 : 1;

  const score = velocity * engagementBoost * (1 + recencyBoost) * qualityPenalty;

  // Attach velocity for frontend display
  video._velocity = Math.round(velocity);

  return score;
}

function encodeState(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64');
}

function decodeState(str) {
  try { return JSON.parse(Buffer.from(str, 'base64').toString('utf8')); }
  catch { return {}; }
}

// ── OAuth helpers ────────────────────────────────────────────────────────────

function generateRandomState() {
  return Buffer.from(Math.random().toString()).toString('base64').slice(0, 32);
}

async function getAuthedClient(sessionData) {
  if (!oauth2Client || !sessionData?.oauthTokens) return null;

  oauth2Client.setCredentials(sessionData.oauthTokens);

  if (sessionData.oauthTokens.expiry_date && Date.now() >= sessionData.oauthTokens.expiry_date) {
    try {
      const { credentials } = await oauth2Client.refreshAccessToken();
      sessionData.oauthTokens = credentials;
      return oauth2Client;
    } catch (err) {
      console.error('Token refresh failed:', err.message);
      return null;
    }
  }

  return oauth2Client;
}

// ── YouTube fetchers ─────────────────────────────────────────────────────────

async function fetchMostPopular(regionCode, categoryId, pageToken = null) {
  const params = new URLSearchParams({
    part: 'snippet,statistics,contentDetails',
    chart: 'mostPopular',
    regionCode,
    maxResults: '50',
    key: API_KEY,
  });
  if (categoryId)  params.set('videoCategoryId', categoryId);
  if (pageToken)   params.set('pageToken', pageToken);

  const res = await fetch(`${YT_BASE}/videos?${params}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `YouTube API error ${res.status}`);
  }
  const data = await res.json();
  return { items: data.items || [], nextPageToken: data.nextPageToken || null };
}

async function fetchRecentViral(regionCode) {
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const sp = new URLSearchParams({ part:'snippet', type:'video', order:'viewCount',
    publishedAfter: since, regionCode, maxResults:'20',
    videoDuration: 'medium',
    key: API_KEY });
  const res = await fetch(`${YT_BASE}/search?${sp}`);
  if (!res.ok) return [];
  const data = await res.json();
  const ids = (data.items || []).map(i => i.id?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const sp2 = new URLSearchParams({ part:'snippet,statistics,contentDetails', id: ids.join(','), key: API_KEY });
  const res2 = await fetch(`${YT_BASE}/videos?${sp2}`);
  if (!res2.ok) return [];
  return (await res2.json()).items || [];
}

async function fetchChannelVideos(channelIds, pageTokens = {}) {
  const results = await Promise.all(channelIds.map(async channelId => {
    const uploadsId = 'UU' + channelId.slice(2);
    const params = new URLSearchParams({
      part: 'snippet', playlistId: uploadsId, maxResults: '50', key: API_KEY,
    });
    if (pageTokens[channelId]) params.set('pageToken', pageTokens[channelId]);
    const r = await fetch(`${YT_BASE}/playlistItems?${params}`);
    if (!r.ok) return { videoIds: [], nextPageToken: null, channelId };
    const d = await r.json();
    return {
      videoIds: (d.items || []).map(i => i.snippet?.resourceId?.videoId).filter(Boolean),
      nextPageToken: d.nextPageToken || null,
      channelId,
    };
  }));

  const nextPageTokens = {};
  const allIds = [];
  for (const { videoIds, nextPageToken, channelId } of results) {
    allIds.push(...videoIds);
    if (nextPageToken) nextPageTokens[channelId] = nextPageToken;
  }

  const deduped = [...new Set(allIds)];
  if (!deduped.length) return { videos: [], nextPageTokens };

  const chunks = [];
  for (let i = 0; i < deduped.length; i += 50) chunks.push(deduped.slice(i, i + 50));

  const videos = (await Promise.all(chunks.map(async chunk => {
    const params = new URLSearchParams({ part:'snippet,statistics,contentDetails', id:chunk.join(','), key:API_KEY });
    const r = await fetch(`${YT_BASE}/videos?${params}`);
    if (!r.ok) return [];
    return (await r.json()).items || [];
  }))).flat();

  return { videos, nextPageTokens };
}

// ── Trending (with cache for page 1) ─────────────────────────────────────────

async function getTrending(category, region, pageToken = null) {
  const cacheKey = `${category}:${region}`;

  if (!pageToken) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      console.log(`[cache hit] ${cacheKey}`);
      return cached.data;
    }
  }

  const categoryId = CATEGORY_IDS[category];
  const { items, nextPageToken } = await fetchMostPopular(region, categoryId, pageToken);
  let videos = items;

  if (category === 'all' && !pageToken) {
    try {
      const viral = await fetchRecentViral(region);
      const seen = new Set(videos.map(v => v.id));
      for (const v of viral) if (!seen.has(v.id)) { videos.push(v); seen.add(v.id); }
    } catch (e) { console.warn('Viral fetch failed:', e.message); }
  }

  const scored = videos
    .map(v => ({ ...v, _score: trendingScore(v) }))
    .filter(v => v._score > 0)
    .sort((a, b) => b._score - a._score)
    .map((v, i) => ({ ...v, rank: i + 1 }));

  const result = { videos: scored, nextPageToken };
  if (!pageToken) cache.set(cacheKey, { data: result, fetchedAt: Date.now() });
  return result;
}

// ── Middleware ────────────────────────────────────────────────────────────────

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json());
app.use(cookieParser());
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));

app.use(express.static('public'));

// ── Routes ────────────────────────────────────────────────────────────────────

// Auth routes
app.get('/auth/status', (req, res) => {
  const isAuthed = !!req.session?.oauthTokens;
  const email = req.session?.userEmail || null;
  res.json({ isAuthed, email });
});

app.get('/auth/google', (req, res) => {
  if (!oauth2Client) {
    return res.status(500).json({ error: 'Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.' });
  }

  const state = generateRandomState();
  req.session.oauthState = state;

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/youtube.readonly'],
    state: state
  });

  res.redirect(authUrl);
});

app.get('/auth/google/callback', async (req, res) => {
  if (!oauth2Client) {
    return res.status(500).json({ error: 'Google OAuth not configured.' });
  }

  const { code, state } = req.query;

  if (state !== req.session.oauthState) {
    return res.status(400).json({ error: 'Invalid state parameter. CSRF check failed.' });
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    req.session.oauthTokens = tokens;

    oauth2Client.setCredentials(tokens);
    const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { 'Authorization': `Bearer ${tokens.access_token}` }
    });

    if (response.ok) {
      const userInfo = await response.json();
      req.session.userEmail = userInfo.email;
    }

    res.redirect('/?authSuccess=true');
  } catch (err) {
    console.error('OAuth callback error:', err.message);
    res.status(500).json({ error: 'Failed to authenticate with Google' });
  }
});

app.get('/auth/signout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to sign out' });
    }
    res.redirect('/');
  });
});

app.get('/api/subscriptions', async (req, res) => {
  if (!oauth2Client) {
    return res.status(500).json({ error: 'Google OAuth not configured.' });
  }

  if (!req.session?.oauthTokens) {
    return res.status(401).json({ error: 'Not authenticated. Please sign in with Google.' });
  }

  try {
    const client = await getAuthedClient(req.session);
    if (!client) {
      return res.status(401).json({ error: 'Failed to authenticate with stored tokens.' });
    }

    const channels = [];
    let nextPageToken = null;

    do {
      const params = new URLSearchParams({
        part: 'snippet',
        mine: 'true',
        maxResults: '50'
      });
      if (nextPageToken) params.set('pageToken', nextPageToken);

      const response = await fetch(`https://www.googleapis.com/youtube/v3/subscriptions?${params}`, {
        headers: { 'Authorization': `Bearer ${req.session.oauthTokens.access_token}` }
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error?.error?.message || `YouTube API error ${response.status}`);
      }

      const data = await response.json();

      for (const item of (data.items || [])) {
        const snippet = item.snippet || {};
        channels.push({
          id: snippet.resourceId?.channelId,
          title: snippet.title,
          thumbnail: snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || ''
        });
      }

      nextPageToken = data.nextPageToken || null;
    } while (nextPageToken);

    res.json({ channels });
  } catch (err) {
    console.error('Subscriptions error:', err.message);
    res.status(502).json({ error: err.message });
  }
});

// Video search
app.get('/api/videos/search', async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: 'YOUTUBE_API_KEY not set' });
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ videos: [], nextPageToken: null });

  const region = /^[A-Z]{2}$/.test(req.query.region || '') ? req.query.region : 'US';
  const pageToken = req.query.pageToken || null;

  try {
    const sp = new URLSearchParams({
      part: 'snippet', type: 'video', q, maxResults: '20',
      regionCode: region, order: 'relevance',
      videoDuration: 'medium',
      key: API_KEY,
    });
    if (pageToken) sp.set('pageToken', pageToken);

    const sr = await fetch(`${YT_BASE}/search?${sp}`);
    if (!sr.ok) throw new Error(`Search failed ${sr.status}`);
    const searchData = await sr.json();
    const ids = (searchData.items || []).map(i => i.id?.videoId).filter(Boolean);
    if (!ids.length) return res.json({ videos: [], nextPageToken: searchData.nextPageToken || null });

    const vp = new URLSearchParams({ part: 'snippet,statistics,contentDetails', id: ids.join(','), key: API_KEY });
    const vr = await fetch(`${YT_BASE}/videos?${vp}`);
    if (!vr.ok) throw new Error(`Video details failed ${vr.status}`);
    const videoData = await vr.json();

    const scored = (videoData.items || [])
      .filter(v => !isShort(v))
      .map((v, i) => ({ ...v, _score: trendingScore(v) || 1, rank: i + 1 }));

    res.json({ videos: scored, nextPageToken: searchData.nextPageToken || null });
  } catch (err) { console.error('Video search error:', err.message); res.status(502).json({ error: err.message }); }
});

app.get('/api/channels/search', async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: 'YOUTUBE_API_KEY not set' });
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ channels: [] });
  try {
    const sp = new URLSearchParams({ part:'snippet', type:'channel', q, maxResults:'10', key:API_KEY });
    const sr = await fetch(`${YT_BASE}/search?${sp}`);
    if (!sr.ok) throw new Error(`Search failed ${sr.status}`);
    const items = (await sr.json()).items || [];
    if (!items.length) return res.json({ channels: [] });

    const ids = items.map(i => i.id.channelId).join(',');
    const cr = await fetch(`${YT_BASE}/channels?${new URLSearchParams({ part:'snippet,statistics', id:ids, key:API_KEY })}`);
    const chMap = Object.fromEntries(((cr.ok ? await cr.json() : {}).items || []).map(c => [c.id, c]));

    res.json({ channels: items.map(item => {
      const ch = chMap[item.id.channelId] || {};
      const thumbs = ch.snippet?.thumbnails || {};
      return {
        id: item.id.channelId, title: item.snippet.title,
        thumbnail: thumbs.medium?.url || thumbs.default?.url || '',
        subscriberCount: ch.statistics?.subscriberCount,
      };
    })});
  } catch (err) { console.error(err.message); res.status(502).json({ error: err.message }); }
});

app.get('/api/channels/videos', async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: 'YOUTUBE_API_KEY not set' });
  const ids = (req.query.ids || '').split(',').map(s => s.trim())
    .filter(id => /^UC[\w-]{22}$/.test(id)).slice(0, 30);
  if (!ids.length) return res.json({ videos: [], nextPageToken: null });

  const pageTokens = req.query.pageState ? decodeState(req.query.pageState) : {};

  try {
    const { videos: raw, nextPageTokens } = await fetchChannelVideos(ids, pageTokens);
    const scored = raw
      .map(v => ({ ...v, _score: trendingScore(v) }))
      .filter(v => v._score > 0)
      .sort((a, b) => b._score - a._score)
      .map((v, i) => ({ ...v, rank: i + 1 }));
    const hasMore = Object.keys(nextPageTokens).length > 0;
    res.json({ videos: scored, nextPageToken: hasMore ? encodeState(nextPageTokens) : null });
  } catch (err) { console.error(err.message); res.status(502).json({ error: err.message }); }
});

app.get('/api/personalized', async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: 'YOUTUBE_API_KEY not set' });

  const category   = CATEGORY_IDS.hasOwnProperty(req.query.category) ? req.query.category : 'all';
  const region     = /^[A-Z]{2}$/.test(req.query.region||'') ? req.query.region : 'US';
  const channelIds = (req.query.channelIds||'').split(',').map(s=>s.trim())
    .filter(id=>/^UC[\w-]{22}$/.test(id)).slice(0,30);
  const interests  = (req.query.interests||'').split(',').map(s=>s.trim())
    .filter(id=>id!=='all'&&CATEGORY_IDS.hasOwnProperty(id)).slice(0,8);

  const interestYtIds      = new Set(interests.map(k=>CATEGORY_IDS[k]).filter(Boolean));
  const followedChannelIds = new Set(channelIds);

  const trendingPageState = req.query.trendingPageState ? decodeState(req.query.trendingPageState) : {};
  const channelPageState  = req.query.channelPageState  ? decodeState(req.query.channelPageState)  : {};

  try {
    const fetchKeys = category !== 'all' ? [category]
      : interests.length > 0 ? interests : ['all'];

    const [channelResult, ...trendingBuckets] = await Promise.all([
      channelIds.length ? fetchChannelVideos(channelIds, channelPageState) : Promise.resolve({ videos: [], nextPageTokens: {} }),
      ...fetchKeys.map(key => fetchMostPopular(region, CATEGORY_IDS[key], trendingPageState[key]||null).catch(() => ({ items:[], nextPageToken:null }))),
    ]);

    const nextTrendingPageState = {};
    fetchKeys.forEach((key, i) => {
      if (trendingBuckets[i]?.nextPageToken) nextTrendingPageState[key] = trendingBuckets[i].nextPageToken;
    });

    const seen = new Set();
    const trendingPool = [];
    for (const bucket of trendingBuckets) {
      for (const v of (bucket.items || [])) {
        if (!seen.has(v.id)) { seen.add(v.id); trendingPool.push(v); }
      }
    }

    const scoredTrending = trendingPool.map(v => {
      let s = trendingScore(v);
      if (!s) return { ...v, _score: 0 };
      if (interestYtIds.has(v.snippet?.categoryId))    s *= 1.35;
      if (followedChannelIds.has(v.snippet?.channelId)) s *= 1.5;
      return { ...v, _score: s };
    }).filter(v => v._score > 0).sort((a, b) => b._score - a._score);

    const recommended = scoredTrending.map((v, i) => ({ ...v, rank: i + 1 }));

    const recommendedIds = new Set(recommended.map(v => v.id));
    const categoryYtId   = CATEGORY_IDS[category];
    const fromChannels = channelResult.videos
      .filter(v => !recommendedIds.has(v.id))
      .filter(v => !categoryYtId || v.snippet?.categoryId === categoryYtId)
      .map(v => { let s = trendingScore(v); if (!s) return {...v,_score:0}; if(interestYtIds.has(v.snippet?.categoryId)) s*=1.2; return {...v,_score:s}; })
      .filter(v => v._score > 0).sort((a,b)=>b._score-a._score)
      .map((v,i) => ({ ...v, rank: i+1 }));

    const hasMoreTrending = Object.keys(nextTrendingPageState).length > 0;
    const hasMoreChannels = Object.keys(channelResult.nextPageTokens).length > 0;

    res.json({
      fromChannels, recommended,
      nextTrendingPageToken: hasMoreTrending ? encodeState(nextTrendingPageState) : null,
      nextChannelPageToken:  hasMoreChannels ? encodeState(channelResult.nextPageTokens) : null,
    });
  } catch (err) { console.error('Personalized error:', err.message); res.status(502).json({ error: err.message }); }
});

app.get('/api/trending', async (req, res) => {
  if (!API_KEY) return res.status(500).json({ error: 'YOUTUBE_API_KEY not set in .env' });
  const category  = CATEGORY_IDS.hasOwnProperty(req.query.category) ? req.query.category : 'all';
  const region    = /^[A-Z]{2}$/.test(req.query.region||'') ? req.query.region : 'US';
  const pageToken = req.query.pageToken || null;
  try {
    const data = await getTrending(category, region, pageToken);
    res.json(data);
  } catch (err) { console.error(err.message); res.status(502).json({ error: err.message }); }
});

app.use('/api', (req, res) => res.status(404).json({ error: `No API route: ${req.method} ${req.path}` }));

app.listen(PORT, () => console.log(`Trending server running at http://localhost:${PORT}`));
