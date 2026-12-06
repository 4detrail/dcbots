const { PermissionFlagsBits } = require('discord.js');
const { generate } = require('./ai');
const { getConfig, updateConfig } = require('./config');
const { truncate } = require('./util');

const TOPICS = [
  'günün sorusu: oyuncuların favori oyun mekaniği / türü hakkında samimi bir soru',
  'geliştirici sohbeti: topluluğa oyunumuzda görmek istedikleri bir özelliği sor',
  'oyun geliştirme ipucu: kısa, işe yarar bir Unity/Unreal/Godot/tasarım/pixel-art ipucu paylaş ve yorum iste',
  'eğlence: oyunculara hafif bir "bunu mu şunu mu" tarzı eğlenceli soru sor',
  'oyuncu daveti: stüdyo bilgisinde varsa oyunumuzu denemeye / geri bildirim vermeye samimi bir davet yap (bilgi yoksa genel bir davet yap, hiçbir şey uydurma)',
  'topluluk: kendini tanıt kanalı gibi, üyelerden en son oynadıkları oyunu sormak',
];

const istHour = () => parseInt(new Date().toLocaleString('en-US', { timeZone: 'Europe/Istanbul', hour: 'numeric', hour12: false }), 10) % 24;

function canPost(ch, guild) {
  return ch?.isTextBased() && ch.permissionsFor(guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
}

async function makePollData(cfg, topic) {
  const r = await generate({
    system: `Sen bir oyun geliştirme stüdyosunun Discord sunucusu için anket hazırlıyorsun.
Stüdyo bilgisi (tek doğru kaynak, uydurma yapma): ${cfg.studioInfo || '(yok)'}
SADECE JSON döndür: {"question":"...", "answers":["...","..."]}
Kurallar: Türkçe, soru en fazla 200 karakter, 2-4 seçenek ve her biri en fazla 50 karakter, eğlenceli ve cevaplaması kolay.`,
    user: topic ? `Anket konusu: ${topic}` : 'Topluluğu oyuna ve sohbete çekecek, oyun/oyun geliştirme ile ilgili güzel bir anket hazırla.',
    json: true, maxTokens: 400, temperature: 0.9, wait: 10000,
  });
  if (!r?.question || !Array.isArray(r.answers) || r.answers.length < 2) return null;
  return { question: truncate(String(r.question), 300), answers: r.answers.slice(0, 4).map((a) => truncate(String(a), 55)) };
}

async function sendPoll(channel, { question, answers, hours = 48, multi = false }) {
  return channel.send({
    poll: { question: { text: truncate(question, 300) }, answers: answers.map((text) => ({ text: truncate(text, 55) })), duration: hours, allowMultiselect: multi },
  });
}

async function engagementPost(guild, cfg) {
  const topic = TOPICS[cfg.engageIdx % TOPICS.length];
  const text = await generate({
    system: `Sen bir oyun geliştirme stüdyosunun Discord topluluk yöneticisisin. Samimi, kısa, sıcak ve spam gibi görünmeyen bir paylaşım yaz.
Stüdyo bilgisi (tek doğru kaynak, hiçbir bilgi uydurma, çıkış tarihi/fiyat verme): ${cfg.studioInfo || '(yok)'}
Format: önce Türkçe ana metin (en fazla 450 karakter), altına tek satır İngilizce, onun altına tek satır Rusça kısa çeviri. @everyone/@here kullanma. En fazla 2 emoji.`,
    user: `Paylaşım türü: ${topic}`, maxTokens: 700, temperature: 0.9, wait: 10000,
  });
  return text ? truncate(text, 1900) : null;
}

async function tick(client) {
  const hour = istHour();
  if (hour < 10 || hour >= 22) return; // gece rahatsız etme
  for (const guild of client.guilds.cache.values()) {
    try {
      const cfg = await getConfig(guild.id);
      const now = Date.now();

      if (cfg.engageChannelId && now - cfg.lastEngageAt >= cfg.engageEveryHours * 3600e3) {
        const ch = await client.channels.fetch(cfg.engageChannelId).catch(() => null);
        if (canPost(ch, guild)) {
          const text = await engagementPost(guild, cfg);
          if (text) {
            await ch.send({ content: text, allowedMentions: { parse: [] } });
            await updateConfig(guild.id, { lastEngageAt: now, engageIdx: cfg.engageIdx + 1 });
          }
        }
      }

      if (cfg.pollChannelId && now - cfg.lastPollAt >= cfg.pollEveryDays * 864e5) {
        const ch = await client.channels.fetch(cfg.pollChannelId).catch(() => null);
        if (canPost(ch, guild)) {
          const data = await makePollData(cfg);
          if (data) {
            await sendPoll(ch, { ...data, hours: 72 });
            await updateConfig(guild.id, { lastPollAt: now });
          }
        }
      }
    } catch (e) { console.error(`[Zamanlayıcı] ${guild.name}:`, e.message); }
  }
}

function start(client) {
  setTimeout(() => tick(client), 60000).unref();
  setInterval(() => tick(client), 10 * 60000).unref();
}

module.exports = { start, makePollData, sendPoll };
