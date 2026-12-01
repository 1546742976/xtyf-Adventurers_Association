async function guildRequest(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  };
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) {
    const problem = new Error(result.error || '请求失败');
    problem.status = response.status;
    throw problem;
  }
  return result;
}
const theme = new Audio('assets/hearthside-air.flac');
theme.id = 'theme';
theme.loop = true;
theme.preload = 'none';
theme.volume = 0.45;
document.head.append(theme);
let musicEnabled = true;
try { musicEnabled = sessionStorage.getItem('xtyf.tavern.demo.music') !== 'off'; } catch {}

function updateMusicButton() {
  const button = document.querySelector('#music');
  if (!button) return;
  button.setAttribute('aria-pressed', String(!theme.paused));
  button.title = theme.paused ? '播放《炉边小调》' : '暂停《炉边小调》';
}
function startGuildMusic() {
  if (musicEnabled && theme.paused) theme.play().catch(updateMusicButton);
}
theme.addEventListener('play', updateMusicButton);
theme.addEventListener('pause', updateMusicButton);

const screens = {
  'index.html': ['tavern', 'mountHall'],
  'admin.html': ['admin', 'mountAdmin'],
  'rewards.html': ['rewards', 'mountRewards'],
  'profile.html': ['profile', 'mountProfile']
};
const loadedScripts = new Map();
function screenFor(url) {
  const file = url.pathname.split('/').pop() || 'index.html';
  return Object.hasOwn(screens, file) ? screens[file] : null;
}
function loadScreen([script, mount]) {
  if (!loadedScripts.has(script)) {
    loadedScripts.set(script, new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = script + '.js';
      tag.onload = () => resolve(window[mount]);
      tag.onerror = () => { loadedScripts.delete(script); reject(new Error('页面加载失败')); };
      document.head.append(tag);
    }));
  }
  return loadedScripts.get(script);
}

let activePath = location.pathname;
let activeScreen = new AbortController();
let navigationId = 0;
async function visit(url, push) {
  const id = ++navigationId;
  try {
    const [response, mount] = await Promise.all([fetch(url), loadScreen(screenFor(url))]);
    if (!response.ok) throw new Error('页面加载失败');
    const next = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (id !== navigationId) return;
    activeScreen.abort();
    activeScreen = new AbortController();
    if (push) history.pushState(null, '', url);
    activePath = url.pathname;
    document.title = next.title;
    document.body.replaceWith(document.importNode(next.body, true));
    mount(document.body, activeScreen.signal);
    updateMusicButton();
    window.scrollTo(0, 0);
  } catch {
    if (id === navigationId) location.assign(url.href);
  }
}
document.addEventListener('click', event => {
  if (event.target.closest('#music')) {
    musicEnabled = theme.paused;
    if (musicEnabled) startGuildMusic();
    else theme.pause();
    try { sessionStorage.setItem('xtyf.tavern.demo.music', musicEnabled ? 'on' : 'off'); } catch {}
    return;
  }
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.shiftKey ||
      event.metaKey || event.altKey || link.target || link.hasAttribute('download')) return;
  const url = new URL(link.href);
  if (location.protocol === 'file:' || url.origin !== location.origin || !screenFor(url) || url.pathname === activePath) return;
  event.preventDefault();
  startGuildMusic();
  visit(url, true);
});
window.addEventListener('popstate', () => {
  if (location.pathname !== activePath) visit(new URL(location.href), false);
  else navigationId++;
});
loadScreen(screenFor(new URL(location.href))).then(mount => {
  mount(document.body, activeScreen.signal);
  updateMusicButton();
});
