'use strict';

const SERVER = 'http://localhost:3000';

const videoList   = document.getElementById('video-list');
const tabs        = document.querySelectorAll('.tab');
const regionSel   = document.getElementById('region-select');

let currentCat    = localStorage.getItem('ext_cat')    || 'all';
let currentRegion = localStorage.getItem('ext_region') || 'US';
let nextPageToken = null;
let rankOffset    = 0;

// ── Restore saved state ──────────────────────────────────────────────────────

regionSel.value = currentRegion;
tabs.forEach(t => t.classList.toggle('active', t.dataset.cat === currentCat));

// ── Formatting ───────────────────────────────────────────────────────────────

function fmtViews(n) {
  n = parseInt(n) || 0;
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, '') + 'B views';
  if (n >= 1_000_000)     return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M views';
  if (n >= 1_000)         return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K views';
  return n + ' views';
}

function fmtDur(iso) {
  const m = (iso||'').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const h = parseInt(m[1]||0), mn = parseInt(m[2]||0), s = parseInt(m[3]||0);
  return h > 0
    ? `${h}:${String(mn).padStart(2,'0')}:${String(s).padStart(2,'0')}`
    : `${mn}:${String(s).padStart(2,'0')}`;
}

function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60)      return 'just now';
  if (s < 3600)    return Math.floor(s / 60) + 'm ago';
  if (s < 86400)   return Math.floor(s / 3600) + 'h ago';
  if (s < 2592000) return Math.floor(s / 86400) + 'd ago';
  return Math.floor(s / 2592000) + 'mo ago';
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Render ───────────────────────────────────────────────────────────────────

function skeletons(n = 6) {
  videoList.innerHTML = Array.from({length: n}, () => `
    <div class="skel-card">
      <div class="skel-rank"></div>
      <div class="skel-thumb"></div>
      <div class="skel-info">
        <div class="skel-t1"></div><div class="skel-t2"></div><div class="skel-t3"></div>
      </div>
    </div>`).join('');
}

function renderError(msg) {
  videoList.innerHTML = `
    <div class="error">
      <strong>Could not connect to server</strong>
      ${esc(msg)}
      <code>Make sure the server is running: npm start</code>
    </div>`;
}

function cardHtml(v) {
  const id  = v.id;
  const sn  = v.snippet || {};
  const st  = v.statistics || {};
  const cd  = v.contentDetails || {};
  const dur = fmtDur(cd.duration || '');
  const rc  = v.rank === 1 ? 'rank top1' : v.rank <= 3 ? 'rank top3' : 'rank';
  return `
    <a class="video-card" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">
      <span class="${rc}">#${v.rank}</span>
      <div class="thumb-wrap">
        <img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="" loading="lazy" />
        ${dur ? `<span class="dur">${dur}</span>` : ''}
      </div>
      <div class="info">
        <div class="v-title">${esc(sn.title || 'Untitled')}</div>
        <div class="v-channel">${esc(sn.channelTitle || '')}</div>
        <div class="v-meta">
          <span>${fmtViews(st.viewCount)}</span>
          <span>${timeAgo(sn.publishedAt)}</span>
        </div>
      </div>
    </a>`;
}

function appendCards(videos) {
  const ranked = videos.map((v, i) => ({ ...v, rank: rankOffset + i + 1 }));
  rankOffset += ranked.length;
  videoList.insertAdjacentHTML('beforeend', ranked.map(cardHtml).join(''));
}

// ── Load More ────────────────────────────────────────────────────────────────

function removeLoadMore() {
  document.getElementById('ext-load-more')?.remove();
}

function attachLoadMore() {
  removeLoadMore();
  const wrap = document.createElement('div');
  wrap.className = 'load-more-wrap';
  wrap.id = 'ext-load-more';
  wrap.innerHTML = '<button class="load-more-btn">Load More</button>';
  wrap.querySelector('button').addEventListener('click', () => {
    wrap.querySelector('button').disabled = true;
    wrap.querySelector('button').textContent = 'Loading…';
    loadMore();
  });
  videoList.appendChild(wrap);
}

// ── Fetch ────────────────────────────────────────────────────────────────────

async function fetchTrending(pageToken = null) {
  let url = `${SERVER}/api/trending?category=${currentCat}&region=${currentRegion}`;
  if (pageToken) url += `&pageToken=${encodeURIComponent(pageToken)}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new Error('Server returned HTML — is it running?');
  return res.json();
}

async function load() {
  nextPageToken = null;
  rankOffset    = 0;
  skeletons();

  try {
    const data = await fetchTrending();
    nextPageToken = data.nextPageToken || null;
    videoList.innerHTML = '';
    if (!data.videos?.length) {
      videoList.innerHTML = '<div class="error"><strong>No videos found.</strong></div>';
      return;
    }
    appendCards(data.videos);
    if (nextPageToken) attachLoadMore();
  } catch (err) {
    renderError(err.message);
  }
}

async function loadMore() {
  if (!nextPageToken) return;
  try {
    const data = await fetchTrending(nextPageToken);
    nextPageToken = data.nextPageToken || null;
    removeLoadMore();
    appendCards(data.videos || []);
    if (nextPageToken) attachLoadMore();
  } catch (err) {
    // silently re-enable the button
    const btn = document.querySelector('#ext-load-more button');
    if (btn) { btn.disabled = false; btn.textContent = 'Load More'; }
  }
}

// ── Events ───────────────────────────────────────────────────────────────────

tabs.forEach(btn => {
  btn.addEventListener('click', () => {
    tabs.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentCat = btn.dataset.cat;
    localStorage.setItem('ext_cat', currentCat);
    load();
  });
});

regionSel.addEventListener('change', () => {
  currentRegion = regionSel.value;
  localStorage.setItem('ext_region', currentRegion);
  load();
});

// ── Init ─────────────────────────────────────────────────────────────────────
load();
