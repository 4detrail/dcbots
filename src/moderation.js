const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const storage = require('./storage');
const { logThreat } = require('./firebaseLogger');
const { t, truncate } = require('./util');

const ACTIVE_DAYS = 30;
const INVITE_RE = /(discord\.gg|discord(app)?\.com\/invite|dsc\.gg)\/[\w-]+/i;
const hist = new Map();

setInterval(() => {
  const lim = Date.now() - 60000;
  for (const [k, v] of hist) if (!v.length || v[v.length - 1].t < lim) hist.delete(k);
}, 300000).unref();

// ---------- uyarı kayıtları ----------
async function getWarns(gid, uid) {
  return (await storage.get('warns', `${gid}_${uid}`))?.items || [];
}
const active = (items) => items.filter((i) => i.ts >= Date.now() - ACTIVE_DAYS * 864e5);

async function addWarn(gid, uid, reason, by, n = 1) {
  const items = await getWarns(gid, uid);
  for (let i = 0; i < n; i++) items.push({ ts: Date.now(), reason: truncate(reason, 200), by });
  await storage.set('warns', `${gid}_${uid}`, { guildId: gid, userId: uid, items: items.slice(-100) });
  return active(items).length;
}

async function clearWarns(gid, uid) {
  await storage.set('warns', `${gid}_${uid}`, { guildId: gid, userId: uid, items: [] });
}

async function escalate(member, count, cfg, reason) {
  if (!member) return 'none';
  try {
    if (cfg.warnBanAt > 0 && count >= cfg.warnBanAt && member.bannable) {
      await member.ban({ reason: `Otomatik: ${count} aktif uyarı — ${reason}`, deleteMessageSeconds: 3600 });
      return 'ban';
    }
    if (cfg.warnLongTimeoutAt > 0 && count >= cfg.warnLongTimeoutAt && member.moderatable) {
      await member.timeout(24 * 3600e3, `Otomatik: ${count} aktif uyarı`);
      return 'timeout24h';
    }
    if (cfg.warnTimeoutAt > 0 && count >= cfg.warnTimeoutAt && member.moderatable) {
      await member.timeout(3600e3, `Otomatik: ${count} aktif uyarı`);
      return 'timeout1h';
    }
  } catch (e) { console.error('[Mod] Yaptırım hatası:', e.message); }
  return 'none';
}

// ---------- yerel otomod ----------
function isStaff(member, cfg) {
  if (!member) return false;
  const p = member.permissions;
  return p.has(PermissionFlagsBits.Administrator) || p.has(PermissionFlagsBits.ManageMessages) ||
    p.has(PermissionFlagsBits.ModerateMembers) || (cfg.staffRoleId && member.roles.cache.has(cfg.staffRoleId));
}

function localAutomod(message, cfg) {
  const a = cfg.automod || {};
  if (a.massMention && (message.mentions.users.size >= 5 || message.mentions.roles.size >= 3)) return { kind: 'mention', warns: 1, reasoning: 'Toplu etiket' };
  if (a.invites && INVITE_RE.test(message.content)) return { kind: 'invite', warns: 1, reasoning: 'Davet linki paylaşımı' };
  if (a.spam) {
    const key = `${message.guild.id}:${message.author.id}`;
    const now = Date.now();
    const norm = message.content.toLowerCase().replace(/\s+/g, ' ').trim();
    const arr = (hist.get(key) || []).filter((x) => now - x.t < 30000);
    arr.push({ t: now, c: norm });
    hist.set(key, arr);
    const fast = arr.filter((x) => now - x.t < 7000).length;
    const dup = norm.length > 3 ? arr.filter((x) => x.c === norm).length : 0;
    if (fast >= 6 || dup >= 3) return { kind: 'spam', warns: 1, reasoning: 'Spam / flood' };
  }
  return null;
}

// ---------- yönetici bildirimi ----------
async function notifyAdmin(client, guild, cfg, payload) {
  if (!cfg.adminChannelId) return;
  const ch = await client.channels.fetch(cfg.adminChannelId).catch(() => null);
  if (ch?.send) await ch.send(payload).catch((e) => console.error('[Mod] Admin kanalı:', e.message));
}

const LABELS = {
  spam: 'Spam / Flood', invite: 'Davet Linki', mention: 'Toplu Etiket', toxic: 'Ağır Toksiklik / Nefret',
  DEATH_THREAT: 'Ölüm / Şiddet Tehdidi', PII_LEAK: 'Kişisel Bilgi İfşası', BOTH: 'Tehdit + Kişisel Bilgi',
};
const ACTION_LABELS = { none: '—', timeout1h: '⏳ 1 saat timeout', timeout24h: '⏳ 24 saat timeout', ban: '🔨 Banlandı' };

// finding: { kind, warns, reasoning }
async function enforce({ client, message, member, cfg, finding, lang }) {
  const { guild, author } = message;
  const isThreat = ['DEATH_THREAT', 'PII_LEAK', 'BOTH'].includes(finding.kind);

  let logId = null;
  if (isThreat) {
    try {
      logId = await logThreat({
        guildId: guild.id, guildName: guild.name, channelId: message.channel.id, channelName: message.channel.name,
        authorId: author.id, authorUsername: author.username, authorTag: author.tag,
        messageContent: message.content, detectionType: finding.kind, detectionReasoning: finding.reasoning,
        accountCreatedAt: author.createdAt.toISOString(), joinedServerAt: member?.joinedAt?.toISOString() || null,
        messageTimestamp: message.createdAt.toISOString(),
      });
    } catch (e) { console.error('[Kayıt] Hata:', e.message); }
  }

  let deleted = false;
  try { await message.delete(); deleted = true; } catch (e) { console.error('[Mod] Silinemedi:', e.message); }

  const count = await addWarn(guild.id, author.id, `${LABELS[finding.kind]}: ${finding.reasoning}`, 'bot', finding.warns);
  const action = await escalate(member, count, cfg, LABELS[finding.kind]);

  const noticeKey = isThreat ? 'threat' : finding.kind;
  message.channel.send({ content: t(noticeKey, lang, { u: `<@${author.id}>` }), allowedMentions: { users: [author.id] } })
    .then((m) => setTimeout(() => m.delete().catch(() => {}), 10000)).catch(() => {});

  const embed = new EmbedBuilder()
    .setColor(isThreat ? 0xE02424 : 0xF59E0B)
    .setTitle(`🛡️ ${LABELS[finding.kind]}`)
    .addFields(
      { name: 'Kullanıcı', value: `${author.tag} (<@${author.id}>)`, inline: true },
      { name: 'Kanal', value: `<#${message.channel.id}>`, inline: true },
      { name: 'Mesaj silindi', value: deleted ? '✅' : '❌ (yetki/rol sırası?)', inline: true },
      { name: 'Aktif uyarı', value: `${count}`, inline: true },
      { name: 'Otomatik işlem', value: ACTION_LABELS[action], inline: true },
      { name: 'Gerekçe', value: truncate(finding.reasoning || '-', 500) },
      ...(isThreat ? [{ name: 'Kayıt ID', value: logId || 'Kaydedilemedi' }]
        : [{ name: 'Mesaj', value: truncate(message.content, 500) || '-' }]),
    ).setTimestamp();
  await notifyAdmin(client, guild, cfg, {
    content: isThreat ? `<@${guild.ownerId}> Tehdit tespit edildi!` : undefined,
    embeds: [embed],
    allowedMentions: { users: isThreat ? [guild.ownerId] : [] },
  });
}

module.exports = { isStaff, localAutomod, enforce, notifyAdmin, addWarn, getWarns, active, clearWarns, escalate, LABELS };
