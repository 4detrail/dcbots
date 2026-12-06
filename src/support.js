const { PermissionFlagsBits } = require('discord.js');
const { t, truncate, detectLang } = require('./util');
const { notifyAdmin } = require('./moderation');
const { analyze, looksLikeHelp } = require('./brain');

const userCool = new Map();
const chanCool = new Map();
const answered = new Set();

function mark(id) {
  answered.add(id);
  if (answered.size > 2000) answered.delete(answered.values().next().value);
}

function canSpeak(message, client) {
  const me = message.guild.members.me;
  return me && message.channel.permissionsFor(me)?.has([PermissionFlagsBits.SendMessages, PermissionFlagsBits.ViewChannel]);
}

async function respond({ client, message, analysis, cfg, mentioned = false }) {
  if (answered.has(message.id) || !canSpeak(message, client)) return false;
  const now = Date.now();
  if (!mentioned) {
    if (now - (userCool.get(message.author.id) || 0) < 45000) return false;
    if (now - (chanCool.get(message.channel.id) || 0) < 15000) return false;
  }
  const lang = analysis.lang || detectLang(message.content);
  const text = analysis.reply || (mentioned ? t('fallback', lang) : '');
  if (!text) return false;

  userCool.set(message.author.id, now);
  chanCool.set(message.channel.id, now);
  mark(message.id);

  message.channel.sendTyping().catch(() => {});
  await message.reply({ content: truncate(text, 1900), allowedMentions: { repliedUser: false, parse: [] } })
    .catch((e) => console.error('[Destek] Cevap hatası:', e.message));

  if (analysis.needsStaff) {
    await notifyAdmin(client, message.guild, cfg, {
      content: cfg.staffRoleId ? `<@&${cfg.staffRoleId}> yardım gerekiyor` : undefined,
      embeds: [{
        color: 0x3B82F6, title: '🙋 Yetkili desteği gerekiyor',
        description: `${message.author.tag} → <#${message.channel.id}>\n${truncate(message.content, 500)}\n[Mesaja git](${message.url})`,
      }],
      allowedMentions: { roles: cfg.staffRoleId ? [cfg.staffRoleId] : [] },
    });
  }
  return true;
}

// /tara: son 24 saatte cevapsız kalmış yardım isteklerini bulup yanıtlar
async function sweep({ client, guild, cfg, maxAI = 12 }) {
  const me = guild.members.me;
  let scanned = 0, replied = 0, used = 0;
  const since = Date.now() - 24 * 3600e3;
  for (const ch of guild.channels.cache.values()) {
    if (!ch.isTextBased() || ch.isVoiceBased?.() || !ch.messages) continue;
    if (cfg.ignoredChannels.includes(ch.id)) continue;
    if (!ch.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages])) continue;
    const msgs = await ch.messages.fetch({ limit: 30 }).catch(() => null);
    if (!msgs) continue;
    const list = [...msgs.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    for (const m of list) {
      if (m.author.bot || m.createdTimestamp < since || !m.content || !looksLikeHelp(m.content) || answered.has(m.id)) continue;
      scanned++;
      const hasReply = list.some((o) => o.reference?.messageId === m.id);
      if (hasReply) continue;
      if (used >= maxAI) return { scanned, replied, capped: true };
      used++;
      const analysis = await analyze(m.content, m.author.username, cfg, { wait: 15000 });
      if (analysis?.needsHelp && await respond({ client, message: m, analysis, cfg, mentioned: true })) replied++;
    }
  }
  return { scanned, replied, capped: false };
}

module.exports = { respond, sweep };
