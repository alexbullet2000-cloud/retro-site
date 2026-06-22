const audio = document.getElementById('bg-audio');
const nowPlaying = document.getElementById('now-playing');
const playerStatus = document.getElementById('player-status');
const startButton = document.getElementById('music-start');
const pauseButton = document.getElementById('music-pause');
const restartButton = document.getElementById('music-restart');
const progressInput = document.getElementById('music-progress');
const currentTimeEl = document.getElementById('music-current-time');
const durationEl = document.getElementById('music-duration');
const volumeInput = document.getElementById('music-volume');
const trackTitle = 'Defyer - Feel It';
const musicSource = 'feel it.mp3';
const themeButtons = Array.from(document.querySelectorAll('[data-theme-choice]'));
const THEME_STORAGE_KEY = 'personal-home-theme';
const VALID_THEMES = ['default', 'dark-aero', 'orange-aero', 'green-aero'];

const isFileMode = window.location.protocol === 'file:';
const API_BASE = isFileMode ? 'http://localhost:3000' : '';

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

function getStoredTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch (error) {
    return null;
  }
}

function storeTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    // The theme still changes for the current page even if storage is blocked.
  }
}

function applyTheme(theme, shouldStore = true) {
  const activeTheme = VALID_THEMES.includes(theme) ? theme : 'default';

  if (activeTheme === 'default') {
    document.body.removeAttribute('data-theme');
  } else {
    document.body.dataset.theme = activeTheme;
  }

  themeButtons.forEach((button) => {
    const isActive = button.dataset.themeChoice === activeTheme;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });

  if (shouldStore) {
    storeTheme(activeTheme);
  }
}

function setupThemes() {
  const initialTheme = getStoredTheme() || 'default';
  applyTheme(initialTheme, false);

  themeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      applyTheme(button.dataset.themeChoice);
    });
  });
}

function setAudioState(isPlaying) {
  document.body.classList.toggle('audio-playing', isPlaying);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainingSeconds}`;
}

function setPlayerStatus(text) {
  if (playerStatus) {
    playerStatus.textContent = text;
  }
}

function loadMusicSource() {
  if (!audio) return;
  audio.src = isFileMode ? `${API_BASE}/${musicSource}` : musicSource;
  audio.load();
}

function syncProgress() {
  if (!audio || !progressInput || !currentTimeEl || !durationEl) return;

  const duration = audio.duration || 0;
  const currentTime = audio.currentTime || 0;
  progressInput.value = duration ? String((currentTime / duration) * 100) : '0';
  currentTimeEl.textContent = formatTime(currentTime);
  durationEl.textContent = formatTime(duration);
}

function setupAudio() {
  if (!audio) return;

  nowPlaying.textContent = trackTitle;
  audio.volume = Number(volumeInput?.value || 0.75);
  loadMusicSource();

  audio.addEventListener('play', () => setAudioState(true));
  audio.addEventListener('pause', () => setAudioState(false));
  audio.addEventListener('loadedmetadata', syncProgress);
  audio.addEventListener('timeupdate', syncProgress);
  audio.addEventListener('ended', () => {
    setAudioState(false);
    setPlayerStatus('Terminou');
    syncProgress();
  });
  audio.addEventListener('error', () => {
    setAudioState(false);
    setPlayerStatus('Nao encontrei feel it.mp3');
  });

  startButton?.addEventListener('click', () => {
    audio.play()
      .then(() => {
        setAudioState(true);
        setPlayerStatus('A tocar');
      })
      .catch(() => {
        setAudioState(false);
        setPlayerStatus('Clique em Start para ativar');
      });
  });

  pauseButton?.addEventListener('click', () => {
    audio.pause();
    setPlayerStatus('Em pausa');
  });

  restartButton?.addEventListener('click', () => {
    audio.currentTime = 0;
    syncProgress();
    audio.play()
      .then(() => {
        setAudioState(true);
        setPlayerStatus('A tocar desde o inicio');
      })
      .catch(() => setPlayerStatus('Clique em Start para ativar'));
  });

  progressInput?.addEventListener('input', () => {
    if (!audio.duration) return;
    audio.currentTime = (Number(progressInput.value) / 100) * audio.duration;
    syncProgress();
  });

  volumeInput?.addEventListener('input', () => {
    audio.volume = Number(volumeInput.value);
  });

  syncProgress();
}

const LANYARD_USER_ID = '1230904398742294660';
const REQUEST_TIMEOUT_MS = 8000;
const STEAM_REFRESH_MS = 15000;

function formatHours(minutes) {
  const hours = Number(minutes || 0) / 60;
  if (hours === 0) return '0h';
  if (hours < 10 && hours % 1 !== 0) return `${hours.toFixed(1)}h`;
  return `${Math.round(hours)}h`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatClock(timestamp) {
  const date = new Date(timestamp || Date.now());
  return date.toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

function formatDiscordStatus(status) {
  const states = {
    online: { label: 'Online', className: 'online' },
    idle: { label: 'Ausente', className: 'idle' },
    dnd: { label: 'Nao incomodar', className: 'dnd' },
    offline: { label: 'Offline', className: 'offline' }
  };
  return states[status] || states.offline;
}

function formatDiscordActivity(activities) {
  if (!Array.isArray(activities) || activities.length === 0) {
    return 'Apenas existindo';
  }

  const spotify = activities.find((activity) => activity.name === 'Spotify' || activity.type === 2);
  if (spotify && spotify.details && spotify.state) {
    return `A ouvir Spotify: ${spotify.details} - ${spotify.state}`;
  }

  const playing = activities.find((activity) => activity.type === 0 && activity.name !== 'Custom Status');
  if (playing && playing.name) {
    return `A jogar: ${playing.name}`;
  }

  const custom = activities.find((activity) => activity.type === 4 && activity.state);
  if (custom) {
    return custom.state;
  }

  return 'Apenas existindo';
}

async function loadVisitorCount() {
  const counter = document.getElementById('visitor-count');
  if (!counter) return;

  try {
    const response = await fetchWithTimeout(apiUrl('/api/visitor-counter'), { cache: 'no-store' });
    if (!response.ok) throw new Error('Visitor API failed');
    const data = await response.json();
    counter.textContent = data.count ?? '0';
  } catch (error) {
    console.error('Visitor counter failed:', error);
    counter.textContent = '0';
  }
}

async function loadDiscord() {
  const statusEl = document.getElementById('discord-status');
  const activityEl = document.getElementById('discord-activity');
  const avatarEl = document.getElementById('profile-avatar');
  const nameEl = document.getElementById('profile-name');

  if (!statusEl || !activityEl || !avatarEl || !nameEl) {
    return;
  }

  statusEl.textContent = 'A carregar status...';
  activityEl.textContent = 'A carregar presenca...';

  try {
    const response = await fetchWithTimeout(apiUrl('/api/discord'), { cache: 'no-store' });
    if (!response.ok) throw new Error('Discord API failed');
    const result = await response.json();
    if (!result.success || !result.data) throw new Error('No Discord data');

    const data = result.data;
    const statusMeta = formatDiscordStatus(data.discord_status);
    const user = data.discord_user || {};
    const avatarHash = user.avatar;
    const displayName = user.global_name || user.username || 'Discord User';

    statusEl.textContent = statusMeta.label;
    statusEl.classList.remove('online', 'idle', 'dnd', 'offline');
    statusEl.classList.add(statusMeta.className);
    activityEl.textContent = formatDiscordActivity(data.activities);

    if (avatarHash) {
      avatarEl.src = `https://cdn.discordapp.com/avatars/${LANYARD_USER_ID}/${avatarHash}.png?size=256`;
      avatarEl.alt = `${user.username || 'Discord'} avatar`;
    }

    nameEl.textContent = displayName;
  } catch (error) {
    console.error('Discord lookup failed:', error);
    statusEl.textContent = 'Offline';
    activityEl.textContent = 'Presenca indisponivel';
    statusEl.classList.remove('online', 'idle', 'dnd', 'offline');
    statusEl.classList.add('offline');
  }
}

async function loadSteam() {
  const el = document.getElementById('steam-card');
  if (!el) return;

  const isFirstLoad = !el.dataset.loaded;
  if (isFirstLoad) {
    el.innerHTML = '<span class="loading">A carregar Steam...</span>';
  }

  try {
    const response = await fetchWithTimeout(apiUrl(`/api/steam?t=${Date.now()}`), { cache: 'no-store' });
    if (!response.ok) throw new Error('Steam API failed');
    const data = await response.json();

    if (!data.success || !data.data) {
      el.innerHTML = '<span class="loading">Steam indisponivel</span>';
      return;
    }

    const steamData = data.data;
    const player = steamData.profile || {};
    const recentGames = steamData.recentGames || [];
    const ownedGames = steamData.ownedGames || [];
    const currentGame = player.gameextrainfo;
    const statusText = currentGame ? 'A jogar agora' : (player.personastate === 1 ? 'Online' : 'Offline');
    const hours = steamData.totalHoursPlayed || 0;
    const liveClass = currentGame ? ' is-live' : '';
    const realtimeText = `Atualizado ${formatClock(steamData.updatedAt)}`;

    el.dataset.loaded = 'true';
    el.innerHTML = `
      <div class="steam-profile">
        <img class="steam-avatar" src="${escapeHtml(player.avatarfull || '')}" alt="Steam avatar" />
        <div>
          <div class="steam-name">${escapeHtml(player.personaname || 'Steam User')}</div>
          <div class="steam-status${liveClass}">${escapeHtml(statusText)}</div>
        </div>
      </div>
      <div class="steam-current-game${liveClass}">${escapeHtml(currentGame || 'Sem jogo ativo neste momento')}</div>
      <div class="steam-hours">Horas jogadas: ${hours}h</div>
      <div class="steam-updated">${escapeHtml(realtimeText)}</div>
      <div class="steam-section-title">Ultimos 4 jogos:</div>
      <ul class="steam-recent-list">
        ${recentGames.slice(0, 4).map((game) => `
          <li class="${game.is_current ? 'is-current' : ''}">
            <span>${escapeHtml(game.name || 'Jogo')}</span>
            <span>${game.is_current ? 'agora' : formatHours(game.playtime_forever)}</span>
          </li>
        `).join('')}
      </ul>
      <div class="steam-section-title">Jogos na biblioteca:</div>
      <ul class="steam-owned-list">
        ${ownedGames.slice(0, 6).map((game) => `
          <li>
            <span>${escapeHtml(game.name || 'Jogo')}</span>
            <span>${Math.round((game.playtime_forever || 0) / 60)}h</span>
          </li>
        `).join('')}
      </ul>
    `;
  } catch (error) {
    console.error('Steam lookup failed:', error);
    el.innerHTML = '<span class="loading">Nao foi possivel carregar o Steam</span>';
  }
}

function initSite() {
  setupThemes();
  setupAudio();
  loadVisitorCount();
  loadDiscord();
  loadSteam();

  setTimeout(() => {
    loadDiscord();
    loadSteam();
  }, 1000);

  window.setInterval(() => {
    loadDiscord();
  }, 45000);

  window.setInterval(loadSteam, STEAM_REFRESH_MS);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSite, { once: true });
} else {
  initSite();
}

window.addEventListener('load', () => {
  setTimeout(() => {
    loadDiscord();
    loadSteam();
  }, 500);
});
