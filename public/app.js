'use strict';

// ── Theme management ────────────────────────────────────────────────────────

function getPreferredTheme() {
  const stored = localStorage.getItem('yt_theme');
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('yt_theme', theme);
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}

// Apply immediately to prevent flash
applyTheme(getPreferredTheme());

// Listen for OS-level theme changes
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
  if (!localStorage.getItem('yt_theme')) applyTheme(e.matches ? 'dark' : 'light');
});

// ── Category definitions ────────────────────────────────────────────────────

const ALL_CATEGORIES = [
  { id: 'music',         label: 'Music',         icon: '🎵' },
  { id: 'gaming',        label: 'Gaming',        icon: '🎮' },
  { id: 'movies',        label: 'Movies',        icon: '🎬' },
  { id: 'sports',        label: 'Sports',        icon: '⚽' },
  { id: 'news',          label: 'News',          icon: '📰' },
  { id: 'tech',          label: 'Tech',          icon: '💻' },
  { id: 'comedy',        label: 'Comedy',        icon: '😂' },
  { id: 'entertainment', label: 'Entertainment', icon: '🎭' },
  { id: 'education',     label: 'Education',     icon: '📚' },
  { id: 'style',         label: 'Style',         icon: '✨' },
  { id: 'autos',         label: 'Autos',         icon: '🚗' },
  { id: 'travel',        label: 'Travel',        icon: '✈️' },
];

const TAB_META = Object.fromEntries(
  [{ id: 'all', label: 'Now', icon: '🔥' }, ...ALL_CATEGORIES].map(c => [c.id, c])
);

// ── DOM refs ────────────────────────────────────────────────────────────────

const categoryNav   = document.getElementById('category-nav');
const videoList     = document.getElementById('video-list');
const regionSelect  = document.getElementById('region-select');
const sectionHeader = document.querySelector('.section-header');

// Category slide panel
const catPanel      = document.getElementById('cat-panel');
const catBackdrop   = document.getElementById('cat-backdrop');
const catPanelClose = document.getElementById('cat-panel-close');
const activeCatList = document.getElementById('active-cat-list');
const inactiveCatList = document.getElementById('inactive-cat-list');

// Interests/Wizard modal
const interestsModal      = document.getElementById('interests-modal');
const categoryGrid        = document.getElementById('category-grid');
const wizardSkip          = document.getElementById('wizard-skip');
const wizardBack          = document.getElementById('wizard-back');
const wizardNext          = document.getElementById('wizard-next');
const wizardDots          = document.querySelectorAll('.wizard-dot');
const wizardChannelSearch = document.getElementById('wizard-channel-search');
const wizardChannelResults = document.getElementById('wizard-channel-results');

// Channel modal
const modal         = document.getElementById('channel-modal');
const modalClose    = document.getElementById('modal-close');
const searchInput   = document.getElementById('channel-search-input');
const searchResults = document.getElementById('channel-search-results');

// ── State ───────────────────────────────────────────────────────────────────

let currentCategory = 'all';
let currentRegion   = 'US';
let isPersonalized  = localStorage.getItem('yt_personalized') === 'true';
let viewMode        = localStorage.getItem('yt_view_mode') || 'list'; // 'list' or 'grid'
let currentSort     = localStorage.getItem('yt_sort') || 'trending'; // 'trending', 'views', 'newest', 'engagement'
let currentTimeFilter = localStorage.getItem('yt_time_filter') || 'all'; // 'all', '24h', '48h', 'week'

// Per-section pagination state. Reset on every fresh load.
let pageState = {};
function resetPageState() { pageState = {}; }
function setPageToken(key, token) { pageState[key] = token || null; }
function getPageToken(key) { return pageState[key] || null; }

// Auth state
let authState = { isAuthed: false, email: null };

// ── View mode ──────────────────────────────────────────────────────────────

function setViewMode(mode) {
  viewMode = mode;
  localStorage.setItem('yt_view_mode', mode);
  videoList.classList.toggle('grid-view', mode === 'grid');
  document.querySelectorAll('.view-toggle-btn').forEach(function(btn) {
    btn.classList.toggle('active', btn.dataset.view === mode);
  });
}

// ── Interests storage ───────────────────────────────────────────────────────

function getInterests() {
  const raw = localStorage.getItem('yt_interests');
  if (raw === null) return null;          // first visit
  try { return JSON.parse(raw); } catch { return []; }
}

function saveInterests(ids) {
  localStorage.setItem('yt_interests', JSON.stringify(ids));
}

// ── Watch Later storage ─────────────────────────────────────────────────────

const WATCH_LATER_KEY = 'yt_watch_later';
function getWatchLater()       { try { return JSON.parse(localStorage.getItem(WATCH_LATER_KEY)) || []; } catch { return []; } }
function saveWatchLater(list)  { localStorage.setItem(WATCH_LATER_KEY, JSON.stringify(list)); }
function isSavedForLater(id)   { return getWatchLater().some(v => v.id === id); }

function toggleWatchLater(videoData) {
  var list = getWatchLater();
  var existing = list.findIndex(v => v.id === videoData.id);
  if (existing >= 0) {
    list.splice(existing, 1);
    saveWatchLater(list);
    showToast('Removed from Watch Later');
    return false;
  } else {
    // Store minimal data to keep localStorage small
    list.unshift({
      id: videoData.id,
      title: videoData.snippet?.title || '',
      channelTitle: videoData.snippet?.channelTitle || '',
      publishedAt: videoData.snippet?.publishedAt || '',
      duration: videoData.contentDetails?.duration || '',
      viewCount: videoData.statistics?.viewCount || '0',
      savedAt: new Date().toISOString(),
    });
    saveWatchLater(list);
    showToast('Added to Watch Later');
    return true;
  }
}

function removeFromWatchLater(id) {
  saveWatchLater(getWatchLater().filter(v => v.id !== id));
}

// ── Channel storage ─────────────────────────────────────────────────────────

const CHANNELS_KEY = 'yt_followed_channels';
function getFollowed()          { try { return JSON.parse(localStorage.getItem(CHANNELS_KEY)) || []; } catch { return []; } }
function saveFollowed(list)     { localStorage.setItem(CHANNELS_KEY, JSON.stringify(list)); }
function isFollowing(id)        { return getFollowed().some(c => c.id === id); }
function followChannel(ch)      { const l = getFollowed(); if (!l.some(c => c.id === ch.id)) saveFollowed([...l, ch]); }
function unfollowChannel(id)    { saveFollowed(getFollowed().filter(c => c.id !== id)); }

// ── Formatting ──────────────────────────────────────────────────────────────

function formatViews(n) {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/,'') + 'B views';
  if (n >= 1_000_000)     return (n / 1_000_000).toFixed(1).replace(/\.0$/,'') + 'M views';
  if (n >= 1_000)         return (n / 1_000).toFixed(1).replace(/\.0$/,'') + 'K views';
  return n + ' views';
}

function formatSubs(n) {
  if (!n) return '';
  n = parseInt(n);
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/,'') + 'M subscribers';
  if (n >= 1_000)     return (n / 1_000).toFixed(1).replace(/\.0$/,'') + 'K subscribers';
  return n + ' subscribers';
}

function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60)      return 'just now';
  if (s < 3600)    return Math.floor(s / 60) + ' minutes ago';
  if (s < 86400)   return Math.floor(s / 3600) + ' hours ago';
  if (s < 2592000) return Math.floor(s / 86400) + ' days ago';
  return Math.floor(s / 2592000) + ' months ago';
}

function formatDuration(iso) {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const h = parseInt(m[1]||0), mn = parseInt(m[2]||0), s = parseInt(m[3]||0);
  return h > 0
    ? `${h}:${String(mn).padStart(2,'0')}:${String(s).padStart(2,'0')}`
    : `${mn}:${String(s).padStart(2,'0')}`;
}

function escapeHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Sort & filter ──────────────────────────────────────────────────────────

function setSort(sort) {
  currentSort = sort;
  localStorage.setItem('yt_sort', sort);
}

function setTimeFilter(filter) {
  currentTimeFilter = filter;
  localStorage.setItem('yt_time_filter', filter);
}

function getVideoAge(v) {
  return (Date.now() - new Date((v.snippet || {}).publishedAt).getTime()) / 3_600_000;
}

function passesTimeFilter(v) {
  if (currentTimeFilter === 'all') return true;
  var hoursOld = getVideoAge(v);
  if (currentTimeFilter === '24h') return hoursOld <= 24;
  if (currentTimeFilter === '48h') return hoursOld <= 48;
  if (currentTimeFilter === 'week') return hoursOld <= 168;
  return true;
}

function sortVideos(videos) {
  var filtered = videos.filter(passesTimeFilter);
  var sorted = filtered.slice();

  if (currentSort === 'views') {
    sorted.sort(function(a, b) {
      return (parseInt((b.statistics || {}).viewCount) || 0) - (parseInt((a.statistics || {}).viewCount) || 0);
    });
  } else if (currentSort === 'newest') {
    sorted.sort(function(a, b) {
      return new Date((b.snippet || {}).publishedAt).getTime() - new Date((a.snippet || {}).publishedAt).getTime();
    });
  } else if (currentSort === 'engagement') {
    sorted.sort(function(a, b) {
      var aViews = parseInt((a.statistics || {}).viewCount) || 1;
      var bViews = parseInt((b.statistics || {}).viewCount) || 1;
      var aEng = ((parseInt((a.statistics || {}).likeCount) || 0) + (parseInt((a.statistics || {}).commentCount) || 0)) / aViews;
      var bEng = ((parseInt((b.statistics || {}).likeCount) || 0) + (parseInt((b.statistics || {}).commentCount) || 0)) / bViews;
      return bEng - aEng;
    });
  } else {
    // 'trending' — sort by _score (default)
    sorted.sort(function(a, b) { return (b._score || 0) - (a._score || 0); });
  }

  return sorted.map(function(v, i) { return Object.assign({}, v, { rank: i + 1 }); });
}

function sortControlsHtml() {
  var sortOptions = [
    { value: 'trending', label: 'Trending Score' },
    { value: 'views', label: 'Most Viewed' },
    { value: 'newest', label: 'Newest First' },
    { value: 'engagement', label: 'Most Engaging' },
  ];
  var timeOptions = [
    { value: 'all', label: 'Any time' },
    { value: '24h', label: 'Last 24h' },
    { value: '48h', label: 'Last 48h' },
    { value: 'week', label: 'This week' },
  ];

  return '<div class="sort-filter-controls">' +
    '<div class="sort-group">' +
      '<label class="sort-label">Sort</label>' +
      '<select class="sort-select" id="sort-select">' +
        sortOptions.map(function(o) {
          return '<option value="' + o.value + '"' + (currentSort === o.value ? ' selected' : '') + '>' + o.label + '</option>';
        }).join('') +
      '</select>' +
    '</div>' +
    '<div class="sort-group">' +
      '<label class="sort-label">Time</label>' +
      '<div class="time-filter-pills" id="time-filter-pills">' +
        timeOptions.map(function(o) {
          return '<button class="time-pill' + (currentTimeFilter === o.value ? ' active' : '') + '" data-time="' + o.value + '">' + o.label + '</button>';
        }).join('') +
      '</div>' +
    '</div>' +
  '</div>';
}

function attachSortFilterListeners() {
  var sortSelect = document.getElementById('sort-select');
  var timePills = document.getElementById('time-filter-pills');

  if (sortSelect) {
    sortSelect.addEventListener('change', function() {
      setSort(sortSelect.value);
      loadContent();
    });
  }

  if (timePills) {
    timePills.querySelectorAll('.time-pill').forEach(function(pill) {
      pill.addEventListener('click', function() {
        setTimeFilter(pill.dataset.time);
        timePills.querySelectorAll('.time-pill').forEach(function(p) { p.classList.remove('active'); });
        pill.classList.add('active');
        loadContent();
      });
    });
  }

  // Detect sticky state for sort-filter-controls shadow
  var sortControls = document.querySelector('.sort-filter-controls');
  if (sortControls) {
    var sentinel = document.createElement('div');
    sentinel.className = 'sticky-sentinel';
    sentinel.style.cssText = 'height:1px;width:1px;position:absolute;top:-1px;left:0;pointer-events:none;';
    sortControls.style.position = 'sticky';
    sortControls.parentElement.style.position = 'relative';
    sortControls.parentElement.insertBefore(sentinel, sortControls);
    var stickyObserver = new IntersectionObserver(function(entries) {
      sortControls.classList.toggle('stuck', !entries[0].isIntersecting);
    }, { threshold: [0], rootMargin: '-57px 0px 0px 0px' });
    stickyObserver.observe(sentinel);
  }
}

// ── Nav building ────────────────────────────────────────────────────────────

function buildNav() {
  const interests = getInterests();
  const shown = (!interests || interests.length === 0)
    ? ALL_CATEGORIES
    : ALL_CATEGORIES.filter(c => interests.includes(c.id));

  const watchLaterCount = getWatchLater().length;
  const tabs = [
    { id: 'all', label: 'Now', icon: '🔥' },
    ...shown,
    { id: 'mychannels', label: 'My Channels', icon: '👤' },
    { id: 'watchlater', label: 'Watch Later' + (watchLaterCount ? ' (' + watchLaterCount + ')' : ''), icon: '🔖' },
  ];

  categoryNav.innerHTML = tabs.map(t => `
    <button class="tab-btn${t.id === currentCategory ? ' active' : ''}" data-category="${t.id}">
      <span class="tab-icon">${t.icon}</span> ${escapeHtml(t.label)}
    </button>`).join('') +
    `<button class="tab-btn edit-interests-btn" id="edit-interests-btn" title="Edit categories">
      &#9998; Edit
    </button>`;

  document.getElementById('edit-interests-btn').addEventListener('click', openCatPanel);

  categoryNav.querySelectorAll('.tab-btn:not(.edit-interests-btn)').forEach(btn => {
    btn.addEventListener('click', () => selectTab(btn.dataset.category));
  });
}

function selectTab(category) {
  currentCategory = category;
  categoryNav.querySelectorAll('.tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.category === category)
  );
  renderHeader(category);
  loadContent();
}

// ── Section header ──────────────────────────────────────────────────────────

function renderHeader(category) {
  if (category === 'watchlater') { renderWatchLaterHeader(); return; }
  if (category === 'mychannels') { renderMyChannelsHeader(); return; }

  const meta = TAB_META[category] || TAB_META['all'];
  const hasChannels = getFollowed().length > 0;

  const toggleHtml = hasChannels ? `
    <div class="personalize-toggle">
      <button class="toggle-pill ${!isPersonalized ? 'active' : ''}" data-mode="trending">🔥 Trending</button>
      <button class="toggle-pill ${isPersonalized  ? 'active' : ''}" data-mode="personalized">✨ For You</button>
    </div>` : '';

  const viewToggleHtml = `
    <div class="view-toggle">
      <button class="view-toggle-btn ${viewMode === 'list' ? 'active' : ''}" data-view="list" title="List view" aria-label="List view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="2" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="7.5" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="13" width="16" height="3" rx="1" fill="currentColor"/></svg>
      </button>
      <button class="view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}" data-view="grid" title="Grid view" aria-label="Grid view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="1" y="10" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="10" width="7" height="7" rx="1" fill="currentColor"/></svg>
      </button>
    </div>`;

  sectionHeader.innerHTML = `
    <div class="header-top-row">
      <span class="flame">${meta.icon}</span>
      <h1 class="section-title">${escapeHtml(meta.label)}</h1>
      ${toggleHtml}
      ${viewToggleHtml}
    </div>
    ${sortControlsHtml()}`;

  sectionHeader.querySelectorAll('.toggle-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      isPersonalized = btn.dataset.mode === 'personalized';
      localStorage.setItem('yt_personalized', isPersonalized);
      renderHeader(currentCategory);
      loadContent();
    });
  });

  sectionHeader.querySelectorAll('.view-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });

  attachSortFilterListeners();

  // Apply current view mode to video list
  videoList.classList.toggle('grid-view', viewMode === 'grid');
}

function renderMyChannelsHeader() {
  const followed = getFollowed();
  const chips = followed.map(ch => `
    <div class="channel-chip">
      <img src="${escapeHtml(ch.thumbnail||'')}" alt="" class="chip-avatar" />
      <span class="chip-name">${escapeHtml(ch.title)}</span>
      <button class="chip-remove" data-id="${ch.id}">&times;</button>
    </div>`).join('');

  const viewToggleHtml = `
    <div class="view-toggle">
      <button class="view-toggle-btn ${viewMode === 'list' ? 'active' : ''}" data-view="list" title="List view" aria-label="List view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="2" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="7.5" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="13" width="16" height="3" rx="1" fill="currentColor"/></svg>
      </button>
      <button class="view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}" data-view="grid" title="Grid view" aria-label="Grid view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="1" y="10" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="10" width="7" height="7" rx="1" fill="currentColor"/></svg>
      </button>
    </div>`;

  sectionHeader.innerHTML = `
    <div class="header-top-row">
      <span class="flame">👤</span>
      <h1 class="section-title">My Channels</h1>
      <button id="add-channel-btn" class="add-channel-btn">+ Add Channel</button>
      ${viewToggleHtml}
    </div>
    <div class="channel-chips">${chips}</div>
    ${sortControlsHtml()}`;

  sectionHeader.querySelectorAll('.chip-remove').forEach(btn => {
    btn.addEventListener('click', () => { unfollowChannel(btn.dataset.id); renderMyChannelsHeader(); loadMyChannels(); });
  });
  document.getElementById('add-channel-btn').addEventListener('click', openModal);

  sectionHeader.querySelectorAll('.view-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });
  attachSortFilterListeners();
  videoList.classList.toggle('grid-view', viewMode === 'grid');
}

// ── Video rendering ─────────────────────────────────────────────────────────

function calculateEngagementLevel(v) {
  const viewCount = parseInt(v.statistics?.viewCount) || 0;
  const likeCount = parseInt(v.statistics?.likeCount) || 0;
  const commentCount = parseInt(v.statistics?.commentCount) || 0;
  const engagement = viewCount > 0 ? ((likeCount + commentCount) / viewCount) * 100 : 0;
  if (engagement > 0.5) return 'high';
  if (engagement > 0.1) return 'medium';
  return 'low';
}

function formatCompact(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/,'') + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1).replace(/\.0$/,'') + 'K';
  return String(n);
}

function formatVelocity(v) {
  if (!v || v <= 0) return '';
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/,'') + 'M';
  if (v >= 1_000)     return (v / 1_000).toFixed(1).replace(/\.0$/,'') + 'K';
  return String(v);
}

function velocityLevel(v) {
  if (!v || v <= 0) return '';
  if (v >= 100_000) return 'blazing';
  if (v >= 10_000)  return 'hot';
  if (v >= 1_000)   return 'rising';
  return 'steady';
}

function truncateDescription(text, maxLen = 120) {
  if (!text) return '';
  const firstLine = text.split('\n').filter(l => l.trim()).slice(0, 2).join(' ');
  if (firstLine.length <= maxLen) return firstLine;
  return firstLine.slice(0, maxLen).replace(/\s+\S*$/, '') + '...';
}

function videoCardHtml(v) {
  const id      = v.id;
  const snippet = v.snippet || {};
  const stats   = v.statistics || {};
  const details = v.contentDetails || {};
  const thumb   = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  const dur     = formatDuration(details.duration || '');
  const rankCls = v.rank === 1 ? 'rank top1' : v.rank <= 3 ? 'rank top3' : 'rank';
  const engagementLevel = calculateEngagementLevel(v);
  const engagementIndicator = `<span class="engagement-indicator ${engagementLevel}"></span>`;

  const likes    = parseInt(stats.likeCount) || 0;
  const comments = parseInt(stats.commentCount) || 0;
  const desc     = truncateDescription(snippet.description || '');
  const vel      = v._velocity || 0;
  const velFmt   = formatVelocity(vel);
  const velLvl   = velocityLevel(vel);
  const saved    = isSavedForLater(id);
  const videoJson = escapeHtml(JSON.stringify({id, snippet:{title:snippet.title,channelTitle:snippet.channelTitle,publishedAt:snippet.publishedAt}, contentDetails:{duration:details.duration}, statistics:{viewCount:stats.viewCount}}));

  return `
    <a class="video-card" href="https://www.youtube.com/watch?v=${id}"
       target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(snippet.title||'')}"
       data-video-id="${id}" style="--i:${Math.min(v.rank - 1, 19)}">
      <span class="${rankCls}">#${v.rank}</span>
      <div class="thumb-wrap" data-video-id="${id}">
        <img src="${thumb}" alt="" loading="lazy" class="thumb-main" />
        <img src="" alt="" class="thumb-preview" />
        <div class="thumb-preview-bar"><div class="thumb-preview-progress"></div></div>
        ${dur ? `<span class="duration-badge">${dur}</span>` : ''}
        ${engagementIndicator}
      </div>
      <div class="video-info">
        <div class="video-title">${escapeHtml(snippet.title||'Untitled')}</div>
        <div class="video-channel">${escapeHtml(snippet.channelTitle||'')}</div>
        <div class="video-meta">
          <span>${formatViews(parseInt(stats.viewCount)||0)}</span>
          <span>${timeAgo(snippet.publishedAt)}</span>
        </div>
        <div class="video-stats">
          ${likes ? `<span class="stat-item stat-likes" title="Likes">&#x1F44D; ${formatCompact(likes)}</span>` : ''}
          ${comments ? `<span class="stat-item stat-comments" title="Comments">&#x1F4AC; ${formatCompact(comments)}</span>` : ''}
          ${velFmt ? `<span class="stat-item velocity-badge ${velLvl}" title="${velFmt} views per hour">${velFmt}/hr</span>` : ''}
        </div>
        ${desc ? `<div class="video-desc">${escapeHtml(desc)}</div>` : ''}
      </div>
      <div class="card-actions">
        <button class="share-btn" data-video-id="${id}" title="Copy link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
          </svg>
        </button>
        <button class="save-btn ${saved ? 'saved' : ''}" data-video-json="${videoJson}" title="${saved ? 'Remove from Watch Later' : 'Watch Later'}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="${saved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
      </div>
    </a>`;
}

function renderSkeletons(n = 12) {
  videoList.innerHTML = Array.from({length:n}, () => `
    <div class="skeleton-card">
      <div class="skeleton-rank"></div><div class="skeleton-thumb"></div>
      <div class="skeleton-info">
        <div class="skeleton-title"></div><div class="skeleton-subtitle"></div><div class="skeleton-meta"></div>
      </div>
    </div>`).join('');
}

function renderError(msg) {
  videoList.innerHTML = `
    <div class="error-msg">
      <strong>Could not load videos</strong>${escapeHtml(msg)}
      <br><code>Make sure YOUTUBE_API_KEY is set in .env and the server is running.</code>
      <br><button class="retry-btn" id="retry-btn">Retry</button>
    </div>`;
  var retryBtn = document.getElementById('retry-btn');
  if (retryBtn) {
    retryBtn.addEventListener('click', function() { loadContent(); });
  }
}

function sectionHtml(icon, title, videos, emptyMsg) {
  return `
    <div class="feed-section">
      <div class="feed-section-header"><span>${icon}</span>${escapeHtml(title)}</div>
      ${videos.length ? videos.map(videoCardHtml).join('') : `<p class="section-empty">${emptyMsg}</p>`}
    </div>`;
}

// ── Data loading ────────────────────────────────────────────────────────────

function loadContent() {
  resetPageState();
  // Smooth fade-out before loading new content
  videoList.classList.add('fading-out');
  setTimeout(function() {
    videoList.classList.remove('fading-out');
    if (currentCategory === 'watchlater') { loadWatchLater(); return; }
    if (currentCategory === 'mychannels') { loadMyChannels(); return; }
    isPersonalized && getFollowed().length ? loadPersonalized() : loadTrending();
  }, 150);
}

async function apiFetch(url) {
  const res = await fetch(url);
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json'))
    throw new Error(`Server returned HTML (status ${res.status}) -- did you restart the server?`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

// ── Infinite scroll helpers ──────────────────────────────────────────────────

let activeObservers = new Map();

function cleanupObservers() {
  for (const [, obs] of activeObservers) obs.disconnect();
  activeObservers.clear();
}

function sentinelHtml(sentinelId) {
  return '<div class="infinite-scroll-sentinel" id="' + sentinelId + '">' +
    '<div class="scroll-spinner"></div>' +
  '</div>';
}

function attachInfiniteScroll(sentinelId, onLoad) {
  const sentinel = document.getElementById(sentinelId);
  if (!sentinel) return;

  if (activeObservers.has(sentinelId)) {
    activeObservers.get(sentinelId).disconnect();
  }

  let loading = false;
  const observer = new IntersectionObserver(function(entries) {
    if (entries[0].isIntersecting && !loading) {
      loading = true;
      onLoad().finally(function() { loading = false; });
    }
  }, { rootMargin: '200px' });

  observer.observe(sentinel);
  activeObservers.set(sentinelId, observer);
}

function removeSentinel(sentinelId) {
  if (activeObservers.has(sentinelId)) {
    activeObservers.get(sentinelId).disconnect();
    activeObservers.delete(sentinelId);
  }
  var el = document.getElementById(sentinelId);
  if (el) el.remove();
}

function showEndOfFeed(sentinelId) {
  var el = document.getElementById(sentinelId);
  if (el) el.innerHTML = '<div class="scroll-end-msg">You\'ve reached the end</div>';
  if (activeObservers.has(sentinelId)) {
    activeObservers.get(sentinelId).disconnect();
    activeObservers.delete(sentinelId);
  }
}

// ── Trending ─────────────────────────────────────────────────────────────────

async function loadTrending(append) {
  if (!append) { renderSkeletons(); resetPageState(); cleanupObservers(); }
  try {
    var token = getPageToken('trending');
    var url = '/api/trending?category=' + currentCategory + '&region=' + currentRegion;
    if (token) url += '&pageToken=' + encodeURIComponent(token);
    var data = await apiFetch(url);
    setPageToken('trending', data.nextPageToken);

    var rankOffset = pageState._trendingRankOffset || 0;
    var sorted = sortVideos(data.videos);
    var ranked = sorted.map(function(v, i) { return Object.assign({}, v, { rank: rankOffset + i + 1 }); });
    pageState._trendingRankOffset = rankOffset + ranked.length;

    if (!append) {
      if (!ranked.length) {
        var categoryName = (TAB_META[currentCategory] || {}).label || 'this category';
        videoList.innerHTML =
          '<div class="error-msg">' +
            '<strong>No videos found in ' + escapeHtml(categoryName) + '</strong>' +
            '<p style="margin-top: 12px; color: var(--mid);">Try switching to a different category or region.</p>' +
          '</div>';
        return;
      }
      videoList.innerHTML = ranked.map(videoCardHtml).join('');
    } else {
      removeSentinel('sentinel-trending');
      videoList.insertAdjacentHTML('beforeend', ranked.map(videoCardHtml).join(''));
    }

    if (data.nextPageToken) {
      videoList.insertAdjacentHTML('beforeend', sentinelHtml('sentinel-trending'));
      attachInfiniteScroll('sentinel-trending', function() { return loadTrending(true); });
    } else if (append) {
      videoList.insertAdjacentHTML('beforeend', '<div class="scroll-end-msg">You\'ve reached the end</div>');
    }
  } catch (err) { if (!append) renderError(err.message); }
}

// ── Personalized ──────────────────────────────────────────────────────────────

async function loadPersonalized(appendChannels, appendRecommended) {
  if (!appendChannels && !appendRecommended) { renderSkeletons(8); resetPageState(); cleanupObservers(); }
  try {
    var ids       = getFollowed().map(function(c) { return c.id; }).join(',');
    var interests = (getInterests() || []).join(',');
    var url = '/api/personalized?category=' + currentCategory + '&region=' + currentRegion + '&channelIds=' + ids + '&interests=' + interests;
    if (getPageToken('chPage'))  url += '&channelPageState=' + encodeURIComponent(getPageToken('chPage'));
    if (getPageToken('trPage'))  url += '&trendingPageState=' + encodeURIComponent(getPageToken('trPage'));
    var data = await apiFetch(url);

    setPageToken('chPage', data.nextChannelPageToken);
    setPageToken('trPage', data.nextTrendingPageToken);

    var chOffset = pageState._chOffset || 0;
    var trOffset = pageState._trOffset || 0;
    var fromChannelsSorted = sortVideos(data.fromChannels);
    var recommendedSorted  = sortVideos(data.recommended);
    var fromChannels = fromChannelsSorted.map(function(v, i) { return Object.assign({}, v, { rank: chOffset + i + 1 }); });
    var recommended  = recommendedSorted.map(function(v, i)  { return Object.assign({}, v, { rank: trOffset + i + 1 }); });
    pageState._chOffset = chOffset + fromChannels.length;
    pageState._trOffset = trOffset + recommended.length;

    var label = (TAB_META[currentCategory] || {}).label || 'this category';

    if (!appendChannels && !appendRecommended) {
      var channelsEmpty = !fromChannels.length;
      var recommendedEmpty = !recommended.length;
      var emptyMsg = channelsEmpty && recommendedEmpty
        ? '<div class="error-msg">' +
            '<strong>No videos to show</strong>' +
            '<p style="margin-top: 12px; color: var(--mid);">Your followed channels haven\'t posted videos in <strong>' + escapeHtml(label) + '</strong>, or there are no recommendations yet. Try exploring other categories or adding more channels.</p>' +
          '</div>'
        : '';

      videoList.innerHTML =
        '<div class="feed-section" id="section-channels">' +
          '<div class="feed-section-header"><span>📺</span>From Your Channels</div>' +
          '<div id="channels-body">' + (fromChannels.map(videoCardHtml).join('') ||
            '<p class="section-empty">None of your followed channels posted in <strong>' + escapeHtml(label) + '</strong> recently.</p>') +
          '</div>' +
          (data.nextChannelPageToken ? sentinelHtml('sentinel-channels') : '') +
        '</div>' +
        '<div class="feed-section" id="section-recommended">' +
          '<div class="feed-section-header"><span>💡</span>You Might Like</div>' +
          '<div id="recommended-body">' + (recommended.map(videoCardHtml).join('') ||
            '<p class="section-empty">No recommendations available in this category yet.</p>') +
          '</div>' +
          (data.nextTrendingPageToken ? sentinelHtml('sentinel-recommended') : '') +
        '</div>' +
        (emptyMsg || '');
    } else {
      if (appendChannels) {
        removeSentinel('sentinel-channels');
        var chBody = document.getElementById('channels-body');
        if (chBody) chBody.insertAdjacentHTML('beforeend', fromChannels.map(videoCardHtml).join(''));
        if (data.nextChannelPageToken) {
          var chSection = document.getElementById('section-channels');
          if (chSection) chSection.insertAdjacentHTML('beforeend', sentinelHtml('sentinel-channels'));
        }
      }
      if (appendRecommended) {
        removeSentinel('sentinel-recommended');
        var recBody = document.getElementById('recommended-body');
        if (recBody) recBody.insertAdjacentHTML('beforeend', recommended.map(videoCardHtml).join(''));
        if (data.nextTrendingPageToken) {
          var recSection = document.getElementById('section-recommended');
          if (recSection) recSection.insertAdjacentHTML('beforeend', sentinelHtml('sentinel-recommended'));
        }
      }
    }

    attachInfiniteScroll('sentinel-channels', function() { return loadPersonalized(true, false); });
    attachInfiniteScroll('sentinel-recommended', function() { return loadPersonalized(false, true); });
  } catch (err) { if (!appendChannels && !appendRecommended) renderError(err.message); }
}

// ── My Channels ───────────────────────────────────────────────────────────────

async function loadMyChannels(append) {
  var followed = getFollowed();
  if (!followed.length) {
    videoList.innerHTML =
      '<div class="error-msg">' +
        '<strong>No channels added yet</strong>' +
        '<p style="margin-top: 12px; color: var(--mid);">Search for your favorite channels and add them to personalize your feed and see their latest videos.</p>' +
        '<br>' +
        '<button class="add-channel-btn" id="empty-add-btn">+ Add Channel</button>' +
      '</div>';
    document.getElementById('empty-add-btn').addEventListener('click', openModal);
    return;
  }
  if (!append) { renderSkeletons(8); resetPageState(); cleanupObservers(); }
  try {
    var ids = followed.map(function(c) { return c.id; }).join(',');
    var url = '/api/channels/videos?ids=' + ids;
    var token = getPageToken('myChannels');
    if (token) url += '&pageState=' + encodeURIComponent(token);
    var data = await apiFetch(url);
    setPageToken('myChannels', data.nextPageToken);

    var offset = pageState._myChOffset || 0;
    var sorted = sortVideos(data.videos);
    var ranked = sorted.map(function(v, i) { return Object.assign({}, v, { rank: offset + i + 1 }); });
    pageState._myChOffset = offset + ranked.length;

    if (!append) {
      if (!ranked.length) {
        videoList.innerHTML =
          '<div class="error-msg">' +
            '<strong>No recent videos from your channels</strong>' +
            '<p style="margin-top: 12px; color: var(--mid);">Your followed channels haven\'t posted any videos recently, or you may not have followed any channels yet.</p>' +
          '</div>';
        return;
      }
      videoList.innerHTML = ranked.map(videoCardHtml).join('');
    } else {
      removeSentinel('sentinel-mychannels');
      videoList.insertAdjacentHTML('beforeend', ranked.map(videoCardHtml).join(''));
    }

    if (data.nextPageToken) {
      videoList.insertAdjacentHTML('beforeend', sentinelHtml('sentinel-mychannels'));
      attachInfiniteScroll('sentinel-mychannels', function() { return loadMyChannels(true); });
    } else if (append) {
      videoList.insertAdjacentHTML('beforeend', '<div class="scroll-end-msg">You\'ve reached the end</div>');
    }
  } catch (err) { if (!append) renderError(err.message); }
}

// ── Watch Later ──────────────────────────────────────────────────────────────

function renderWatchLaterHeader() {
  var count = getWatchLater().length;

  var viewToggleHtml = `
    <div class="view-toggle">
      <button class="view-toggle-btn ${viewMode === 'list' ? 'active' : ''}" data-view="list" title="List view" aria-label="List view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="2" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="7.5" width="16" height="3" rx="1" fill="currentColor"/><rect x="1" y="13" width="16" height="3" rx="1" fill="currentColor"/></svg>
      </button>
      <button class="view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}" data-view="grid" title="Grid view" aria-label="Grid view">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="1" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="1" width="7" height="7" rx="1" fill="currentColor"/><rect x="1" y="10" width="7" height="7" rx="1" fill="currentColor"/><rect x="10" y="10" width="7" height="7" rx="1" fill="currentColor"/></svg>
      </button>
    </div>`;

  sectionHeader.innerHTML = `
    <div class="header-top-row">
      <span class="flame">🔖</span>
      <h1 class="section-title">Watch Later</h1>
      <span class="watch-later-count">${count} video${count !== 1 ? 's' : ''}</span>
      ${count > 0 ? '<button id="clear-watch-later" class="clear-watch-later-btn">Clear all</button>' : ''}
      ${viewToggleHtml}
    </div>`;

  sectionHeader.querySelectorAll('.view-toggle-btn').forEach(function(btn) {
    btn.addEventListener('click', function() { setViewMode(btn.dataset.view); });
  });
  videoList.classList.toggle('grid-view', viewMode === 'grid');

  var clearBtn = document.getElementById('clear-watch-later');
  if (clearBtn) {
    clearBtn.addEventListener('click', function() {
      saveWatchLater([]);
      buildNav();
      renderWatchLaterHeader();
      loadWatchLater();
    });
  }
}

function loadWatchLater() {
  var items = getWatchLater();
  if (!items.length) {
    videoList.innerHTML =
      '<div class="error-msg">' +
        '<strong>No saved videos</strong>' +
        '<p style="margin-top: 12px; color: var(--mid);">Click the bookmark icon on any video to save it for later.</p>' +
      '</div>';
    return;
  }

  videoList.innerHTML = items.map(function(v, i) {
    var thumb = 'https://i.ytimg.com/vi/' + v.id + '/mqdefault.jpg';
    var dur = formatDuration(v.duration || '');
    var views = formatViews(parseInt(v.viewCount) || 0);
    var saved = timeAgo(v.savedAt || v.publishedAt);

    return '<a class="video-card" href="https://www.youtube.com/watch?v=' + v.id + '"' +
      ' target="_blank" rel="noopener noreferrer" data-video-id="' + v.id + '" style="--i:' + Math.min(i, 19) + '">' +
      '<span class="rank">#' + (i + 1) + '</span>' +
      '<div class="thumb-wrap">' +
        '<img src="' + escapeHtml(thumb) + '" alt="" loading="lazy" class="thumb-main" />' +
        (dur ? '<span class="duration-badge">' + dur + '</span>' : '') +
      '</div>' +
      '<div class="video-info">' +
        '<div class="video-title">' + escapeHtml(v.title || 'Untitled') + '</div>' +
        '<div class="video-channel">' + escapeHtml(v.channelTitle || '') + '</div>' +
        '<div class="video-meta">' +
          '<span>' + views + '</span>' +
          '<span>Saved ' + saved + '</span>' +
        '</div>' +
      '</div>' +
      '<button class="save-btn saved remove-watch-later" data-video-id="' + v.id + '" title="Remove from Watch Later">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2">' +
          '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>' +
        '</svg>' +
      '</button>' +
    '</a>';
  }).join('');

  // Attach remove handlers
  videoList.querySelectorAll('.remove-watch-later').forEach(function(btn) {
    btn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      removeFromWatchLater(btn.dataset.videoId);
      showToast('Removed from Watch Later');
      buildNav();
      renderWatchLaterHeader();
      loadWatchLater();
    });
  });
}

// ── Save button event delegation ──────────────────────────────────────────

videoList.addEventListener('click', function(e) {
  // Share/copy link button
  var shareBtn = e.target.closest('.share-btn[data-video-id]');
  if (shareBtn) {
    e.preventDefault();
    e.stopPropagation();
    var videoUrl = 'https://www.youtube.com/watch?v=' + shareBtn.dataset.videoId;
    navigator.clipboard.writeText(videoUrl).then(function() {
      showToast('Link copied to clipboard');
      shareBtn.classList.add('copied');
      setTimeout(function() { shareBtn.classList.remove('copied'); }, 1500);
    }).catch(function() {
      // Fallback for older browsers
      var input = document.createElement('input');
      input.value = videoUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      showToast('Link copied to clipboard');
    });
    return;
  }

  var saveBtn = e.target.closest('.save-btn[data-video-json]');
  if (!saveBtn) return;
  e.preventDefault();
  e.stopPropagation();

  var videoData = JSON.parse(saveBtn.dataset.videoJson);
  var nowSaved = toggleWatchLater(videoData);

  // Update button state
  saveBtn.classList.toggle('saved', nowSaved);
  saveBtn.title = nowSaved ? 'Remove from Watch Later' : 'Watch Later';
  var svg = saveBtn.querySelector('svg');
  if (svg) svg.setAttribute('fill', nowSaved ? 'currentColor' : 'none');

  // Update nav count
  buildNav();
});

// ── Category slide panel ────────────────────────────────────────────────────

function openCatPanel() {
  renderCatPanel();
  catBackdrop.hidden = false;
  catPanel.classList.add('open');
}

function closeCatPanel() {
  catPanel.classList.remove('open');
  catBackdrop.hidden = true;
}

function renderCatPanel() {
  var selected = new Set(getInterests() || []);
  var active   = ALL_CATEGORIES.filter(function(c) { return  selected.has(c.id); });
  var inactive = ALL_CATEGORIES.filter(function(c) { return !selected.has(c.id); });

  activeCatList.innerHTML = active.length
    ? active.map(function(c) { return catRowHtml(c, true); }).join('')
    : '<p style="padding:8px 20px;font-size:13px;color:var(--mid)">None selected — showing all</p>';

  inactiveCatList.innerHTML = inactive.map(function(c) { return catRowHtml(c, false); }).join('');

  activeCatList.querySelectorAll('.cat-row-remove').forEach(function(btn) {
    btn.addEventListener('click', function() { toggleCategory(btn.dataset.id, false); });
  });
  inactiveCatList.querySelectorAll('.cat-row-add').forEach(function(btn) {
    btn.addEventListener('click', function() { toggleCategory(btn.dataset.id, true); });
  });
}

function catRowHtml(cat, isActive) {
  var btn = isActive
    ? '<button class="cat-row-remove" data-id="' + cat.id + '">✕ Remove</button>'
    : '<button class="cat-row-add"    data-id="' + cat.id + '">+ Add</button>';
  return '<div class="cat-row" data-id="' + cat.id + '">' +
    '<span class="cat-row-icon">' + cat.icon + '</span>' +
    '<span class="cat-row-label">' + escapeHtml(cat.label) + '</span>' +
    btn +
  '</div>';
}

function toggleCategory(id, adding) {
  var list = adding ? inactiveCatList : activeCatList;
  var row  = list.querySelector('.cat-row[data-id="' + id + '"]');
  if (!row) return;

  row.classList.add(adding ? 'slide-out-right' : 'slide-out-left');
  row.addEventListener('transitionend', function() {
    var current = new Set(getInterests() || []);
    adding ? current.add(id) : current.delete(id);
    saveInterests([...current]);

    renderCatPanel();
    buildNav();
    var destList = adding ? activeCatList : inactiveCatList;
    var newRow = destList.querySelector('.cat-row[data-id="' + id + '"]');
    if (newRow) newRow.classList.add('slide-in');

    if (!adding && currentCategory === id) {
      selectTab('all');
    }
  }, { once: true });
}

catPanelClose.addEventListener('click', closeCatPanel);
catBackdrop.addEventListener('click', closeCatPanel);

// ── Wizard onboarding modal ─────────────────────────────────────────────────

var wizardStep = 1;
var pendingInterests = new Set();
var pendingRegion = 'US';
var wizardChannelSearchTimeout = null;

function openInterestsModal() {
  var saved = getInterests() || [];
  pendingInterests = new Set(saved);
  wizardStep = 1;
  pendingRegion = currentRegion || 'US';
  renderWizardStep();
  interestsModal.hidden = false;
}

function closeInterestsModal() {
  interestsModal.hidden = true;
}

function renderWizardStep() {
  document.querySelectorAll('.wizard-step').forEach(function(s) { s.hidden = true; });

  var currentStepEl = document.getElementById('wizard-step-' + wizardStep);
  if (currentStepEl) currentStepEl.hidden = false;

  wizardDots.forEach(function(dot) {
    var step = parseInt(dot.dataset.step);
    dot.classList.toggle('active', step === wizardStep);
  });

  wizardBack.style.visibility = wizardStep === 1 ? 'hidden' : 'visible';

  if (wizardStep === 1) {
    renderCategoryGrid();
  } else if (wizardStep === 2) {
    wizardChannelSearch.value = '';
    wizardChannelResults.innerHTML = '<p class="search-hint">Type a channel name to search</p>';
    wizardChannelSearch.focus();
  } else if (wizardStep === 3) {
    renderRegionCards();
  }

  updateWizardNextButton();
}

function renderCategoryGrid() {
  categoryGrid.innerHTML = ALL_CATEGORIES.map(function(c) {
    return '<button class="cat-card ' + (pendingInterests.has(c.id) ? 'selected' : '') + '" data-id="' + c.id + '">' +
      '<span class="cat-icon">' + c.icon + '</span>' +
      '<span class="cat-label">' + escapeHtml(c.label) + '</span>' +
    '</button>';
  }).join('');

  categoryGrid.querySelectorAll('.cat-card').forEach(function(card) {
    card.addEventListener('click', function() {
      var id = card.dataset.id;
      if (pendingInterests.has(id)) { pendingInterests.delete(id); card.classList.remove('selected'); }
      else                          { pendingInterests.add(id);    card.classList.add('selected'); }
      updateWizardNextButton();
    });
  });
}

function updateWizardNextButton() {
  if (wizardStep === 1) {
    wizardNext.disabled = pendingInterests.size === 0;
    wizardNext.textContent = 'Next';
  } else if (wizardStep === 2) {
    wizardNext.disabled = false;
    wizardNext.textContent = 'Next';
  } else if (wizardStep === 3) {
    wizardNext.disabled = false;
    wizardNext.textContent = 'Get Started';
  }
}

function renderRegionCards() {
  var regionContainer = document.querySelector('.region-grid');
  if (!regionContainer) return;

  regionContainer.querySelectorAll('.region-card').forEach(function(card) {
    var region = card.dataset.region;
    card.classList.toggle('selected', region === pendingRegion);
    card.onclick = function() {
      regionContainer.querySelectorAll('.region-card').forEach(function(c) { c.classList.remove('selected'); });
      card.classList.add('selected');
      pendingRegion = region;
    };
  });
}

function finishWizard() {
  saveInterests([...pendingInterests]);
  currentRegion = pendingRegion;
  regionSelect.value = pendingRegion;
  closeInterestsModal();
  buildNav();
  renderHeader(currentCategory);
  loadContent();
}

wizardNext.addEventListener('click', function() {
  if (wizardStep < 3) {
    wizardStep++;
    renderWizardStep();
  } else {
    finishWizard();
  }
});

wizardBack.addEventListener('click', function() {
  if (wizardStep > 1) {
    wizardStep--;
    renderWizardStep();
  }
});

wizardSkip.addEventListener('click', function() {
  saveInterests([]);
  currentRegion = pendingRegion;
  regionSelect.value = pendingRegion;
  closeInterestsModal();
  buildNav();
  renderHeader(currentCategory);
  loadContent();
});

// Channel search for wizard
wizardChannelSearch.addEventListener('input', function() {
  clearTimeout(wizardChannelSearchTimeout);
  var q = wizardChannelSearch.value.trim();
  if (!q) { wizardChannelResults.innerHTML = '<p class="search-hint">Type a channel name to search</p>'; return; }
  wizardChannelResults.innerHTML = '<p class="search-hint">Searching...</p>';
  wizardChannelSearchTimeout = setTimeout(async function() {
    try {
      var data = await apiFetch('/api/channels/search?q=' + encodeURIComponent(q));
      renderWizardChannelResults(data.channels || []);
    } catch (err) {
      wizardChannelResults.innerHTML = '<p class="search-hint">Error: ' + escapeHtml(err.message) + '</p>';
    }
  }, 400);
});

function renderWizardChannelResults(channels) {
  if (!channels.length) { wizardChannelResults.innerHTML = '<p class="search-hint">No channels found.</p>'; return; }
  wizardChannelResults.innerHTML = channels.map(function(ch) {
    var following = isFollowing(ch.id);
    return '<div class="channel-result">' +
      '<img src="' + escapeHtml(ch.thumbnail||'') + '" alt="" class="ch-avatar" />' +
      '<div class="ch-info">' +
        '<div class="ch-name">' + escapeHtml(ch.title) + '</div>' +
        (ch.subscriberCount ? '<div class="ch-subs">' + formatSubs(ch.subscriberCount) + '</div>' : '') +
      '</div>' +
      '<button class="ch-follow-btn ' + (following ? 'following' : '') + '"' +
              ' data-channel=\'' + JSON.stringify({id:ch.id,title:ch.title,thumbnail:ch.thumbnail}) + '\'>' +
        (following ? 'Added' : '+ Add') +
      '</button>' +
    '</div>';
  }).join('');

  wizardChannelResults.querySelectorAll('.ch-follow-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var ch = JSON.parse(btn.dataset.channel);
      if (isFollowing(ch.id)) { unfollowChannel(ch.id); btn.textContent = '+ Add'; btn.classList.remove('following'); }
      else                    { followChannel(ch); btn.textContent = 'Added'; btn.classList.add('following'); }
    });
  });
}

// ── Channel search modal ────────────────────────────────────────────────────

function openModal() {
  modal.hidden = false;
  searchInput.value = '';
  searchResults.innerHTML = '<p class="search-hint">Type a channel name to search</p>';
  searchInput.focus();
}

function closeModal() { modal.hidden = true; }

function renderChannelResults(channels) {
  if (!channels.length) { searchResults.innerHTML = '<p class="search-hint">No channels found.</p>'; return; }
  searchResults.innerHTML = channels.map(function(ch) {
    var following = isFollowing(ch.id);
    return '<div class="channel-result">' +
      '<img src="' + escapeHtml(ch.thumbnail||'') + '" alt="" class="ch-avatar" />' +
      '<div class="ch-info">' +
        '<div class="ch-name">' + escapeHtml(ch.title) + '</div>' +
        (ch.subscriberCount ? '<div class="ch-subs">' + formatSubs(ch.subscriberCount) + '</div>' : '') +
      '</div>' +
      '<button class="ch-follow-btn ' + (following ? 'following' : '') + '"' +
              ' data-channel=\'' + JSON.stringify({id:ch.id,title:ch.title,thumbnail:ch.thumbnail}) + '\'>' +
        (following ? 'Added' : '+ Add') +
      '</button>' +
    '</div>';
  }).join('');

  searchResults.querySelectorAll('.ch-follow-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var ch = JSON.parse(btn.dataset.channel);
      if (isFollowing(ch.id)) { unfollowChannel(ch.id); btn.textContent = '+ Add'; btn.classList.remove('following'); }
      else                    { followChannel(ch); btn.textContent = 'Added'; btn.classList.add('following'); }
      if (currentCategory === 'mychannels') renderMyChannelsHeader();
      else renderHeader(currentCategory);
    });
  });
}

var searchTimeout = null;
searchInput.addEventListener('input', function() {
  clearTimeout(searchTimeout);
  var q = searchInput.value.trim();
  if (!q) { searchResults.innerHTML = '<p class="search-hint">Type a channel name to search</p>'; return; }
  searchResults.innerHTML = '<p class="search-hint">Searching...</p>';
  searchTimeout = setTimeout(async function() {
    try {
      var data = await apiFetch('/api/channels/search?q=' + encodeURIComponent(q));
      renderChannelResults(data.channels || []);
    } catch (err) {
      searchResults.innerHTML = '<p class="search-hint">Error: ' + escapeHtml(err.message) + '</p>';
    }
  }, 400);
});

modalClose.addEventListener('click', closeModal);
modal.addEventListener('click', function(e) { if (e.target === modal) closeModal(); });
document.addEventListener('keydown', function(e) { if (e.key === 'Escape') { if (!modal.hidden) closeModal(); } });

regionSelect.addEventListener('change', function() {
  currentRegion = regionSelect.value;
  if (currentCategory !== 'mychannels') loadContent();
});

// ── Auth ────────────────────────────────────────────────────────────────────

async function checkAuthStatus() {
  try {
    var res = await fetch('/auth/status');
    var data = await res.json();
    authState.isAuthed = data.isAuthed || false;
    authState.email = data.email || null;
  } catch (err) {
    authState.isAuthed = false;
    authState.email = null;
  }
  renderAuthUI();
}

function renderAuthUI() {
  var googleSigninBtn = document.getElementById('google-signin-btn');
  var userInfo = document.getElementById('user-info');
  var userEmail = document.getElementById('user-email');
  var syncSubsBtn = document.getElementById('sync-subs-btn');
  var signoutBtn = document.getElementById('signout-btn');

  if (authState.isAuthed) {
    googleSigninBtn.hidden = true;
    userInfo.hidden = false;
    userEmail.textContent = authState.email || 'Signed in';
    syncSubsBtn.onclick = syncSubscriptions;
    signoutBtn.onclick = function() { window.location.href = '/auth/signout'; };
  } else {
    googleSigninBtn.hidden = false;
    userInfo.hidden = true;
    googleSigninBtn.onclick = function() { window.location.href = '/auth/google'; };
  }
}

async function syncSubscriptions() {
  var syncSubsBtn = document.getElementById('sync-subs-btn');
  var originalText = syncSubsBtn.textContent;
  syncSubsBtn.disabled = true;
  syncSubsBtn.textContent = 'Syncing...';

  try {
    var res = await fetch('/api/subscriptions');
    var data = await res.json();

    if (!data.channels || !Array.isArray(data.channels)) {
      showToast('No subscriptions found');
      return;
    }

    var currentFollowed = getFollowed();
    var currentIds = new Set(currentFollowed.map(function(c) { return c.id; }));
    var added = 0;

    for (var ch of data.channels) {
      if (!currentIds.has(ch.id)) {
        followChannel(ch);
        added++;
      }
    }

    if (added > 0) {
      showToast('Added ' + added + ' new channel' + (added !== 1 ? 's' : '') + ' from YouTube');
      if (currentCategory === 'mychannels') {
        renderMyChannelsHeader();
        loadMyChannels();
      }
    } else {
      showToast('All subscriptions already added');
    }
  } catch (err) {
    showToast('Sync failed: ' + err.message);
  } finally {
    syncSubsBtn.disabled = false;
    syncSubsBtn.textContent = originalText;
  }
}

function showToast(message, duration) {
  if (!duration) duration = 3000;
  var toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(function() {
    toast.style.animation = 'toastOut 0.3s ease forwards';
    setTimeout(function() { toast.remove(); }, 300);
  }, duration);
}

// ── Thumbnail hover preview ────────────────────────────────────────────────

var thumbPreviewTimers = new Map();
var thumbPreviewCache = new Map(); // videoId -> [preloaded Image objects]

// YouTube provides auto-generated thumbnails at different points in the video
function getPreviewUrls(videoId) {
  return [
    'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
    'https://i.ytimg.com/vi/' + videoId + '/1.jpg',
    'https://i.ytimg.com/vi/' + videoId + '/2.jpg',
    'https://i.ytimg.com/vi/' + videoId + '/3.jpg',
  ];
}

function preloadPreviewImages(videoId) {
  if (thumbPreviewCache.has(videoId)) return thumbPreviewCache.get(videoId);

  var urls = getPreviewUrls(videoId);
  var images = urls.map(function(url) {
    var img = new Image();
    img.src = url;
    return { url: url, img: img, loaded: false, failed: false };
  });

  images.forEach(function(entry) {
    entry.img.onload = function() { entry.loaded = true; };
    entry.img.onerror = function() { entry.failed = true; };
  });

  thumbPreviewCache.set(videoId, images);
  return images;
}

function startThumbPreview(thumbWrap) {
  var videoId = thumbWrap.dataset.videoId;
  if (!videoId) return;

  var mainImg = thumbWrap.querySelector('.thumb-main');
  var previewImg = thumbWrap.querySelector('.thumb-preview');
  var progressBar = thumbWrap.querySelector('.thumb-preview-progress');
  if (!mainImg || !previewImg || !progressBar) return;

  var images = preloadPreviewImages(videoId);
  var validFrames = images.filter(function(e) { return !e.failed; });
  if (validFrames.length <= 1) return; // need at least 2 frames to animate

  var frameIndex = 0;
  var totalFrames = validFrames.length;
  var interval = 800; // ms per frame

  function showFrame() {
    var entry = validFrames[frameIndex];
    if (entry.loaded) {
      previewImg.src = entry.url;
      previewImg.classList.add('visible');
    }
    progressBar.style.width = ((frameIndex + 1) / totalFrames * 100) + '%';
    frameIndex = (frameIndex + 1) % totalFrames;
  }

  // Start after a short delay to avoid flicker on quick mouse passes
  var startDelay = setTimeout(function() {
    thumbWrap.classList.add('previewing');
    showFrame();
    var cycleTimer = setInterval(showFrame, interval);
    thumbPreviewTimers.set(videoId, { cycle: cycleTimer, delay: null });
  }, 300);

  thumbPreviewTimers.set(videoId, { cycle: null, delay: startDelay });
}

function stopThumbPreview(thumbWrap) {
  var videoId = thumbWrap.dataset.videoId;
  if (!videoId) return;

  var timers = thumbPreviewTimers.get(videoId);
  if (timers) {
    if (timers.delay) clearTimeout(timers.delay);
    if (timers.cycle) clearInterval(timers.cycle);
    thumbPreviewTimers.delete(videoId);
  }

  thumbWrap.classList.remove('previewing');
  var previewImg = thumbWrap.querySelector('.thumb-preview');
  var progressBar = thumbWrap.querySelector('.thumb-preview-progress');
  if (previewImg) { previewImg.classList.remove('visible'); previewImg.src = ''; }
  if (progressBar) progressBar.style.width = '0%';
}

// Use event delegation on videoList for hover events
videoList.addEventListener('mouseenter', function(e) {
  var thumbWrap = e.target.closest('.thumb-wrap[data-video-id]');
  if (thumbWrap) startThumbPreview(thumbWrap);
}, true);

videoList.addEventListener('mouseleave', function(e) {
  var thumbWrap = e.target.closest('.thumb-wrap[data-video-id]');
  if (thumbWrap) stopThumbPreview(thumbWrap);
}, true);

// ── Video search ────────────────────────────────────────────────────────────

var videoSearchInput = document.getElementById('video-search-input');
var searchClearBtn   = document.getElementById('search-clear-btn');
var searchMode       = false;
var searchQuery      = '';
var videoSearchTimeout = null;

function enterSearchMode(query) {
  searchMode  = true;
  searchQuery = query;

  // Deactivate category nav
  categoryNav.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });

  // Update header
  sectionHeader.innerHTML =
    '<div class="search-results-header">' +
      '<h2>Search results <span class="search-query">for "' + escapeHtml(query) + '"</span></h2>' +
      '<button class="back-to-trending-btn" id="back-to-trending">Back to Trending</button>' +
    '</div>' +
    sortControlsHtml();

  document.getElementById('back-to-trending').addEventListener('click', exitSearchMode);
  attachSortFilterListeners();

  loadSearchResults(query);
}

function exitSearchMode() {
  searchMode  = false;
  searchQuery = '';
  videoSearchInput.value = '';
  searchClearBtn.hidden = true;

  // Restore the active tab
  categoryNav.querySelectorAll('.tab-btn').forEach(function(b) {
    b.classList.toggle('active', b.dataset.category === currentCategory);
  });
  renderHeader(currentCategory);
  loadContent();
}

async function loadSearchResults(query, append) {
  if (!append) { renderSkeletons(); resetPageState(); cleanupObservers(); }
  try {
    var token = getPageToken('search');
    var url = '/api/videos/search?q=' + encodeURIComponent(query) + '&region=' + currentRegion;
    if (token) url += '&pageToken=' + encodeURIComponent(token);
    var data = await apiFetch(url);
    setPageToken('search', data.nextPageToken);

    var offset = pageState._searchOffset || 0;
    var sorted = sortVideos(data.videos);
    var ranked = sorted.map(function(v, i) { return Object.assign({}, v, { rank: offset + i + 1 }); });
    pageState._searchOffset = offset + ranked.length;

    if (!append) {
      if (!ranked.length) {
        videoList.innerHTML =
          '<div class="error-msg">' +
            '<strong>No results found for "' + escapeHtml(query) + '"</strong>' +
            '<p style="margin-top: 12px; color: var(--mid);">Try different keywords or check your spelling.</p>' +
          '</div>';
        return;
      }
      videoList.innerHTML = ranked.map(videoCardHtml).join('');
    } else {
      removeSentinel('sentinel-search');
      videoList.insertAdjacentHTML('beforeend', ranked.map(videoCardHtml).join(''));
    }

    if (data.nextPageToken) {
      videoList.insertAdjacentHTML('beforeend', sentinelHtml('sentinel-search'));
      attachInfiniteScroll('sentinel-search', function() { return loadSearchResults(query, true); });
    } else if (append) {
      videoList.insertAdjacentHTML('beforeend', '<div class="scroll-end-msg">You\'ve reached the end</div>');
    }
  } catch (err) { if (!append) renderError(err.message); }
}

videoSearchInput.addEventListener('input', function() {
  searchClearBtn.hidden = !videoSearchInput.value.trim();
});

videoSearchInput.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    var q = videoSearchInput.value.trim();
    if (q) enterSearchMode(q);
  }
  if (e.key === 'Escape') {
    if (searchMode) exitSearchMode();
    else { videoSearchInput.value = ''; searchClearBtn.hidden = true; }
    videoSearchInput.blur();
  }
});

searchClearBtn.addEventListener('click', function() {
  videoSearchInput.value = '';
  searchClearBtn.hidden = true;
  if (searchMode) exitSearchMode();
  videoSearchInput.focus();
});

// ── Keyboard navigation ────────────────────────────────────────────────────

var kbFocusIndex = -1;

function getVisibleCards() {
  return Array.from(videoList.querySelectorAll('.video-card'));
}

function clearKbFocus() {
  var prev = videoList.querySelector('.video-card.kb-focus');
  if (prev) prev.classList.remove('kb-focus');
  kbFocusIndex = -1;
}

function setKbFocus(index) {
  var cards = getVisibleCards();
  if (!cards.length) return;

  clearKbFocus();
  kbFocusIndex = Math.max(0, Math.min(index, cards.length - 1));
  var card = cards[kbFocusIndex];
  card.classList.add('kb-focus');
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function isInputFocused() {
  var el = document.activeElement;
  if (!el) return false;
  var tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function isModalOpen() {
  return (!modal.hidden) ||
         (!interestsModal.hidden) ||
         catPanel.classList.contains('open') ||
         !!document.querySelector('.kb-overlay');
}

document.addEventListener('keydown', function(e) {
  // Don't intercept when typing in inputs or modals are open
  if (isInputFocused() || isModalOpen()) return;
  // Don't intercept if modifier keys are held (except shift for ?)
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  var cards = getVisibleCards();
  if (!cards.length && e.key !== '?') return;

  switch (e.key) {
    case 'j': // Next video
      e.preventDefault();
      setKbFocus(kbFocusIndex + 1);
      break;

    case 'k': // Previous video
      e.preventDefault();
      if (kbFocusIndex <= 0) {
        clearKbFocus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setKbFocus(kbFocusIndex - 1);
      }
      break;

    case 'Enter': // Open focused video
      if (kbFocusIndex >= 0 && kbFocusIndex < cards.length) {
        e.preventDefault();
        var card = cards[kbFocusIndex];
        var href = card.getAttribute('href');
        if (href) window.open(href, '_blank', 'noopener,noreferrer');
      }
      break;

    case 's': // Save/unsave focused video to Watch Later
      if (kbFocusIndex >= 0 && kbFocusIndex < cards.length) {
        e.preventDefault();
        var saveBtn = cards[kbFocusIndex].querySelector('.save-btn[data-video-json]');
        if (saveBtn) saveBtn.click();
      }
      break;

    case 'c': // Copy link of focused video
      if (kbFocusIndex >= 0 && kbFocusIndex < cards.length) {
        e.preventDefault();
        var shareBtn = cards[kbFocusIndex].querySelector('.share-btn[data-video-id]');
        if (shareBtn) shareBtn.click();
      }
      break;

    case 'l': // Switch to list view
      e.preventDefault();
      setViewMode('list');
      break;

    case 'g': // Switch to grid view
      e.preventDefault();
      setViewMode('grid');
      break;

    case 't': // Switch to trending mode
      e.preventDefault();
      if (isPersonalized && getFollowed().length) {
        isPersonalized = false;
        localStorage.setItem('yt_personalized', 'false');
        renderHeader(currentCategory);
        loadContent();
      }
      break;

    case 'p': // Switch to personalized mode
      e.preventDefault();
      if (!isPersonalized && getFollowed().length) {
        isPersonalized = true;
        localStorage.setItem('yt_personalized', 'true');
        renderHeader(currentCategory);
        loadContent();
      }
      break;

    case '?': // Show keyboard shortcuts help
      e.preventDefault();
      toggleShortcutsOverlay();
      break;

    case 'Escape':
      if (kbFocusIndex >= 0) {
        e.preventDefault();
        clearKbFocus();
      }
      break;
  }
});

// Clear keyboard focus when content reloads
var _originalLoadContent = loadContent;
loadContent = function() {
  clearKbFocus();
  _originalLoadContent();
};

// ── Keyboard shortcuts overlay ─────────────────────────────────────────────

function toggleShortcutsOverlay() {
  var existing = document.querySelector('.kb-overlay');
  if (existing) { existing.remove(); return; }

  var shortcuts = [
    { keys: ['j'],     desc: 'Next video' },
    { keys: ['k'],     desc: 'Previous video' },
    { keys: ['Enter'], desc: 'Open video in new tab' },
    { keys: ['s'],     desc: 'Save / unsave to Watch Later' },
    { keys: ['c'],     desc: 'Copy video link' },
    { keys: ['/'],     desc: 'Focus search' },
    { keys: ['l'],     desc: 'List view' },
    { keys: ['g'],     desc: 'Grid view' },
    { keys: ['t'],     desc: 'Trending mode' },
    { keys: ['p'],     desc: 'Personalized mode' },
    { keys: ['Esc'],   desc: 'Clear selection / close' },
    { keys: ['?'],     desc: 'Show this help' },
  ];

  var listHtml = shortcuts.map(function(s) {
    var keysHtml = s.keys.map(function(k) { return '<kbd>' + escapeHtml(k) + '</kbd>'; }).join('');
    return '<li><span>' + escapeHtml(s.desc) + '</span><span class="kb-keys">' + keysHtml + '</span></li>';
  }).join('');

  var overlay = document.createElement('div');
  overlay.className = 'kb-overlay';
  overlay.innerHTML =
    '<div class="kb-overlay-panel">' +
      '<h3>Keyboard Shortcuts <button class="kb-overlay-close">&times;</button></h3>' +
      '<ul class="kb-shortcuts-list">' + listHtml + '</ul>' +
    '</div>';

  document.body.appendChild(overlay);

  overlay.querySelector('.kb-overlay-close').addEventListener('click', function() { overlay.remove(); });
  overlay.addEventListener('click', function(e) { if (e.target === overlay) overlay.remove(); });
}

// Theme toggle, scroll-to-top, and init are in app-init.js
