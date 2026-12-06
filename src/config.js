const storage = require('./storage');

const DEFAULTS = {
  adminChannelId: null,
  staffRoleId: null,
  supportEnabled: true,
  studioInfo: process.env.STUDIO_INFO || '',
  ignoredChannels: [],
  pollChannelId: null,
  pollEveryDays: 7,
  lastPollAt: 0,
  engageChannelId: null,
  engageEveryHours: 24,
  lastEngageAt: 0,
  engageIdx: 0,
  welcomeChannelId: null,
  automod: { spam: true, invites: true, massMention: true, toxicity: true },
  warnTimeoutAt: 3,      // aktif uyarı sayısı -> 1 saat timeout
  warnLongTimeoutAt: 5,  // -> 24 saat timeout
  warnBanAt: 8,          // -> ban (0 = kapalı)
};

const cache = new Map();
const clone = (o) => JSON.parse(JSON.stringify(o));

function merge(base, over) {
  const out = clone(base);
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') {
      out[k] = { ...out[k], ...v };
    } else out[k] = v;
  }
  return out;
}

async function getConfig(guildId) {
  if (cache.has(guildId)) return cache.get(guildId);
  let stored = null;
  try { stored = await storage.get('guild_configs', guildId); } catch (e) { console.error('[Config] Okuma:', e.message); }
  const cfg = merge(DEFAULTS, stored);
  cfg.guildId = guildId;
  cache.set(guildId, cfg);
  return cfg;
}

async function updateConfig(guildId, patch) {
  const cfg = await getConfig(guildId);
  const next = merge(cfg, patch);
  cache.set(guildId, next);
  try {
    await storage.set('guild_configs', guildId, { ...patch, guildId, updatedAt: new Date().toISOString() });
  } catch (e) { console.error('[Config] Yazma:', e.message); }
  return next;
}

module.exports = { getConfig, updateConfig };
