const express = require('express');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const COUNTER_FILE = path.join(__dirname, 'data', 'visitor-count.json');
const STATIC_DIR = __dirname;

const noStoreHeaders = (res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

function ensureCounterFile() {
  if (!fs.existsSync(path.dirname(COUNTER_FILE))) {
    fs.mkdirSync(path.dirname(COUNTER_FILE), { recursive: true });
  }
  if (!fs.existsSync(COUNTER_FILE)) {
    fs.writeFileSync(COUNTER_FILE, JSON.stringify({ count: 0 }, null, 2));
  }
}

function readCounter() {
  ensureCounterFile();
  return JSON.parse(fs.readFileSync(COUNTER_FILE, 'utf8')).count || 0;
}

function writeCounter(count) {
  ensureCounterFile();
  fs.writeFileSync(COUNTER_FILE, JSON.stringify({ count }, null, 2));
}

app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  if (req.path.startsWith('/api/') || req.path === '/' || req.path.endsWith('.html') || req.path.endsWith('.js') || req.path.endsWith('.css') || req.path.endsWith('.mp3')) {
    noStoreHeaders(res);
  }
  next();
});
app.use(express.static(STATIC_DIR));

app.get('/', (req, res) => {
  res.sendFile(path.join(STATIC_DIR, 'index.html'));
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, message: 'API running' });
});

app.get('/api/visitor-counter', (req, res) => {
  const current = readCounter();
  const next = current + 1;
  writeCounter(next);
  res.json({ count: next });
});

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Steam request failed: ${response.status}`);
  }
  return response.json();
}

function cleanSteamText(value) {
  if (!value) return null;

  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\bIn-Game\b/i, '')
    .replace(/\s+/g, ' ')
    .trim() || null;
}

app.get('/api/steam', async (req, res) => {
  const steamApiKey = process.env.STEAM_API_KEY;
  const steamId = req.query.steamId || process.env.STEAM_ID || '76561199145094521';

  try {
    const profileResponse = await fetch(`https://steamcommunity.com/profiles/${steamId}?xml=1`);
    const profileText = await profileResponse.text();

    const getXmlValue = (tag) => {
      const patterns = [
        new RegExp(`<${tag}><!\\[CDATA\\[(.*?)\\]\\]></${tag}>`, 's'),
        new RegExp(`<${tag}>(.*?)</${tag}>`, 's')
      ];

      for (const pattern of patterns) {
        const match = profileText.match(pattern);
        if (match) {
          const cleaned = match[1]
            .replace(/<!\[CDATA\[/g, '')
            .replace(/\]\]>/g, '')
            .trim();
          return cleaned;
        }
      }

      return null;
    };

    const getXmlValueFromBlock = (block, tag) => {
      const patterns = [
        new RegExp(`<${tag}><!\\[CDATA\\[(.*?)\\]\\]></${tag}>`, 's'),
        new RegExp(`<${tag}>(.*?)</${tag}>`, 's')
      ];

      for (const pattern of patterns) {
        const match = block.match(pattern);
        if (match) {
          return match[1]
            .replace(/<!\[CDATA\[/g, '')
            .replace(/\]\]>/g, '')
            .trim();
        }
      }

      return null;
    };

    const publicGames = Array.from(profileText.matchAll(/<mostPlayedGame>(.*?)<\/mostPlayedGame>/gs))
      .map((match) => {
        const block = match[1];
        const name = getXmlValueFromBlock(block, 'gameName');
        const playtimeHours = Number(getXmlValueFromBlock(block, 'hoursOnRecord') || getXmlValueFromBlock(block, 'hoursPlayed') || 0);
        const appid = Number(getXmlValueFromBlock(block, 'statsName') || 0);

        return {
          appid,
          name,
          playtime_forever: Math.round(playtimeHours * 60)
        };
      })
      .filter((game) => game.name);

    let profileName = getXmlValue('steamID') || 'Steam User';
    let avatar = getXmlValue('avatarFull');
    let onlineState = getXmlValue('onlineState') || 'offline';
    const stateMessage = getXmlValue('stateMessage') || '';
    const mostPlayed = profileText.match(/<gameName><!\[CDATA\[(.*?)\]\]><\/gameName>/s)
      || profileText.match(/<gameName>(.*?)<\/gameName>/s);

    if (!avatar) {
      return res.json({ success: false, message: 'Steam profile not found' });
    }

    let recentGames = [];
    let ownedGames = [];
    let totalHoursPlayed = Math.round(
      publicGames.reduce((sum, game) => sum + (game.playtime_forever || 0), 0) / 60
    );
    let currentGame = cleanSteamText(stateMessage) || cleanSteamText(mostPlayed ? mostPlayed[1] : null);
    let currentGameAppId = null;
    let profileUpdatedAt = Date.now();
    let source = 'public-profile';

    if (steamApiKey) {
      const params = `key=${encodeURIComponent(steamApiKey)}&steamid=${encodeURIComponent(steamId)}`;
      const [summaryJson, recentJson, ownedJson] = await Promise.all([
        fetchJson(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?${params}`),
        fetchJson(`https://api.steampowered.com/IPlayerService/GetRecentlyPlayedGames/v1/?${params}&count=6`),
        fetchJson(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${params}&include_appinfo=true&include_played_free_games=true`)
      ]);

      const player = summaryJson.response?.players?.[0] || {};
      profileName = player.personaname || profileName;
      avatar = player.avatarfull || avatar;
      onlineState = Number(player.personastate || 0) > 0 ? 'online' : 'offline';
      currentGame = cleanSteamText(player.gameextrainfo);
      currentGameAppId = player.gameid ? Number(player.gameid) : null;
      profileUpdatedAt = Number(player.lastlogoff || 0) ? Number(player.lastlogoff) * 1000 : Date.now();
      source = 'steam-web-api';

      recentGames = recentJson.response?.games || [];
      ownedGames = ownedJson.response?.games || [];
      totalHoursPlayed = Math.round(
        ownedGames.reduce((sum, game) => sum + (game.playtime_forever || 0), 0) / 60
      );

      if (currentGame && !recentGames.some((game) => Number(game.appid) === currentGameAppId)) {
        const ownedCurrent = ownedGames.find((game) => Number(game.appid) === currentGameAppId);
        recentGames.unshift({
          appid: currentGameAppId,
          name: currentGame,
          playtime_forever: ownedCurrent?.playtime_forever || 0,
          playtime_2weeks: ownedCurrent?.playtime_2weeks || 0,
          is_current: true
        });
      }
    }

    if (recentGames.length === 0) {
      recentGames = publicGames.slice(0, 4);
    }

    if (ownedGames.length === 0) {
      ownedGames = publicGames;
    }

    res.json({
      success: true,
      data: {
        profile: {
          personaname: profileName,
          avatarfull: avatar,
          personastate: onlineState === 'online' ? 1 : 0,
          gameextrainfo: currentGame,
          gameid: currentGameAppId
        },
        recentGames,
        ownedGames,
        totalHoursPlayed,
        updatedAt: Date.now(),
        profileUpdatedAt,
        source,
        realtime: Boolean(steamApiKey)
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Steam API request failed' });
  }
});

app.get('/api/discord', async (req, res) => {
  const userId = req.query.userId || process.env.DISCORD_USER_ID || '1230904398742294660';

  try {
    const response = await fetch(`https://api.lanyard.rest/v1/users/${userId}`);
    const json = await response.json();
    if (!json.success) {
      return res.status(404).json({ success: false, message: 'Discord profile not found' });
    }
    res.json({ success: true, data: json.data });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Discord API request failed' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
