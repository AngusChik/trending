// ── Theme toggle ────────────────────────────────────────────────────────────

document.getElementById('theme-toggle').addEventListener('click', function() {
  var current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

// ── Scroll-to-top button ───────────────────────────────────────────────────

var scrollTopBtn = document.getElementById('scroll-top-btn');

window.addEventListener('scroll', function() {
  scrollTopBtn.classList.toggle('visible', window.scrollY > 400);
}, { passive: true });

scrollTopBtn.addEventListener('click', function() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ── Keyboard shortcuts hint button ────────────────────────────────────────
var kbHint = document.getElementById('kb-hint');
if (kbHint) {
  kbHint.addEventListener('click', function() { toggleShortcutsOverlay(); });
}

// ── Init ────────────────────────────────────────────────────────────────────

checkAuthStatus().then(function() {
  var params = new URLSearchParams(window.location.search);
  if (params.has('authSuccess')) {
    history.replaceState({}, document.title, window.location.pathname);
    syncSubscriptions();
  }
});

buildNav();
renderHeader(currentCategory);

if (getInterests() === null) {
  openInterestsModal();
} else {
  loadContent();
}

// ── Keyboard shortcut: "/" to focus search ──────────────────────────────────
document.addEventListener('keydown', function(e) {
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    var active = document.activeElement;
    var tag = active ? active.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    var searchInput = document.getElementById('video-search-input');
    if (searchInput) searchInput.focus();
  }
});
