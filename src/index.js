require('dotenv').config();
const { Client, GatewayIntentBits, Partials, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const storage = require('./storage');
const { getConfig } = require('./config');
const { quickPiiScan, localThreatScan } = require('./threatDetector');
const { analyze, looksLikeHelp, looksRisky } = require('./brain');
const { isStaff, localAutomod, enforce } = require('./moderation');
const { respond } = require('./support');
const scheduler = require('./scheduler');
const commands = require('./commands');
const { deploy } = require('./deploy-commands');
const { ekstraIsle, ekstraKayit } = require('./ekstra');
const { startKeepAliveServer } = require('./keepAlive');
const { detectLang, t } = require('./util');

for (const k of ['DISCORD_TOKEN', 'GEMINI_API_KEY']) {
  if (!process.env[k]?.trim()) { console.error(`[HATA] "${k}" eksik!`); process.exit(1); }
}

storage.init();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Message, Partials.Channel],
});

startKeepAliveServer(() => ({
  ok: client.isReady(),
  bot: client.user?.tag || null,
  guilds: client.guilds.cache.size,
  ping: client.ws.ping,
  uptimeSec: Math.floor(process.uptime()),
}));

client.once('ready', async () => {
  console.log(`[Hexa] ${client.user.tag} bağlandı, ${client.guilds.cache.size} sunucuda aktif.`);
  client.user.setActivity('sunucuyu koruyorum 🛡️ | /yardim');
  if (process.env.AUTO_DEPLOY !== 'false' && process.env.CLIENT_ID) {
    deploy().catch((e) => console.error('[Komut] Kayıt hatası:', e.message));
  }
  scheduler.start(client);
  await ekstraKayit(client).catch((e) => console.error('[Ekstra] Kayıt hatası:', e.message));
});

// ---------------- mesaj akışı ----------------
async function onMessage(message, { isEdit = false } = {}) {
  try {
    if (message.partial) message = await message.fetch();
    if (message.author.bot || !message.guild || !message.content?.trim()) return;

    const { guild, author, content } = message;
    const cfg = await getConfig(guild.id);
    const member = message.member ?? await guild.members.fetch(author.id).catch(() => null);
    const staff = isStaff(member, cfg);
    const lang = detectLang(content);
    const ctx = { client, message, member, cfg, lang };

    // 1) Yerel otomod (AI gerektirmez)
    if (!staff && !isEdit) {
      const f = localAutomod(message, cfg);
      if (f) return enforce({ ...ctx, finding: f });
    }

    // 2) Yerel tehdit / TC kontrolü
    const pii = quickPiiScan(content);
    if (pii.hasTC) return enforce({ ...ctx, finding: { kind: 'PII_LEAK', warns: 2, reasoning: 'Geçerli T.C. Kimlik No tespit edildi.' } });
    if (localThreatScan(content)) return enforce({ ...ctx, finding: { kind: 'DEATH_THREAT', warns: 3, reasoning: 'Açık tehdit kalıbı (yerel kontrol).' } });

    // 3) Yapay zekaya gitmeli mi? (kota koruması)
    const mentioned = !isEdit && message.mentions.users.has(client.user.id);
    const ignored = cfg.ignoredChannels.includes(message.channel.id) || cfg.ignoredChannels.includes(message.channel.parentId);
    const wantsHelp = !isEdit && cfg.supportEnabled && !ignored && (mentioned || looksLikeHelp(content));
    const risky = looksRisky(content);
    if (!wantsHelp && !risky) return;

    const clean = content.replace(new RegExp(`<@!?${client.user.id}>`, 'g'), '').trim() || content;
    const analysis = await analyze(clean, author.username, cfg, { wait: wantsHelp || risky ? 8000 : 0 });
    if (!analysis) {
      if (mentioned) await message.reply({ content: t('fallback', lang), allowedMentions: { repliedUser: false } }).catch(() => {});
      return;
    }
    const alang = analysis.lang || lang;

    // 4) Tehdit / kişisel bilgi
    if (analysis.threat !== 'NONE') {
      return enforce({ ...ctx, lang: alang, finding: { kind: analysis.threat, warns: analysis.threat === 'PII_LEAK' ? 2 : 3, reasoning: analysis.reasoning } });
    }
    // 5) Ağır toksiklik
    if (analysis.toxicity === 2 && cfg.automod.toxicity && !staff) {
      return enforce({ ...ctx, lang: alang, finding: { kind: 'toxic', warns: 1, reasoning: analysis.reasoning } });
    }
    // 6) Destek
    if (wantsHelp && (analysis.needsHelp || mentioned)) {
      await respond({ client, message, analysis, cfg, mentioned });
    }
  } catch (err) {
    console.error('[HATA] Mesaj işleme:', err);
  }
}

client.on('messageCreate', (m) => onMessage(m));
client.on('messageUpdate', async (oldM, newM) => {
  if (oldM.content === newM.content) return;
  onMessage(newM, { isEdit: true });
});

// ---------------- komutlar ----------------
client.on('interactionCreate', async (interaction) => {
  // Ekstra komutlar (bug, öneri, ticket, playtest, çekiliş, rol paneli, bilgi).
  // Modal açma bu noktada ilk cevap olmalı, o yüzden defer'dan önce çalışır.
  if (await ekstraIsle(interaction)) return;

  if (!interaction.isChatInputCommand()) return;
  console.log('[Komut] alındı:', interaction.commandName, interaction.guild?.name);
  try {
    await interaction.deferReply({ flags: 64 });
    const origReply = interaction.reply.bind(interaction);
    interaction.reply = (o) => {
      if (typeof o === 'string') return interaction.editReply(o);
      const { flags, ephemeral, ...rest } = o;
      return interaction.editReply(rest);
    };
    interaction.deferReply = async () => {};
    await commands.handle(interaction, client);
  }
  catch (e) {
    console.error('[Komut] Hata:', e);
    const msg = { content: 'Bir hata oluştu.', flags: 64 };
    if (interaction.deferred || interaction.replied) interaction.editReply(msg.content).catch(() => {});
    else interaction.reply(msg).catch(() => {});
  }
});

// ---------------- karşılama ----------------
client.on('guildMemberAdd', async (member) => {
  try {
    if (member.user.bot) return;
    const cfg = await getConfig(member.guild.id);
    if (!cfg.welcomeChannelId) return;
    const ch = await client.channels.fetch(cfg.welcomeChannelId).catch(() => null);
    if (!ch?.send) return;
    const u = `<@${member.id}>`;
    await ch.send({
      content: `${t('welcome', 'tr', { u })}\n${t('welcome', 'en', { u: '' }).replace(/^Welcome\s+!/, 'Welcome!')}\n${t('welcome', 'ru', { u: '' }).replace(/^Добро пожаловать,\s+!/, 'Добро пожаловать!')}`,
      allowedMentions: { users: [member.id] },
    });
  } catch (e) { console.error('[Karşılama]', e.message); }
});

client.on('guildCreate', async (guild) => {
  console.log(`[Sunucu] Eklendi: ${guild.name} (${guild.id})`);
  try {
    const owner = await guild.fetchOwner();
    const e = new EmbedBuilder().setColor(0x5865F2).setTitle('🛡️ Hexa botu eklendi')
      .setDescription(
        `Merhaba **${owner.user.username}**! Bot **${guild.name}** sunucusuna eklendi.\n\n` +
        '**Kurulum (5 dakika):**\n' +
        '1. `/guvenlik-ayarla kanal-ayarla` → yetkili log kanalı\n' +
        '2. `/ayar studyo-bilgi` → stüdyo/oyun bilgilerini yaz (bot sadece buradakileri bilir, uydurmaz)\n' +
        '3. `/ayar yetkili-rol`, `/ayar anket-kanali`, `/ayar etkilesim-kanali`, `/ayar karsilama-kanali`\n' +
        '4. Botun rolünü moderatör rollerinin ve üyelerin **üstüne** taşı (silme/timeout için gerekli)\n\n' +
        '`/ayar goster` ile her şeyi kontrol edebilirsin.');
    await owner.user.send({ embeds: [e] });
  } catch (e) { console.error('[Sunucu] DM gönderilemedi:', e.message); }
});

client.on('error', (e) => console.error('[Client]', e.message));
client.on('shardDisconnect', (ev, id) => console.warn(`[Shard ${id}] koptu (${ev.code}), discord.js yeniden bağlanacak.`));
process.on('unhandledRejection', (e) => console.error('[Kritik]', e));
process.on('uncaughtException', (e) => console.error('[Kritik]', e));

client.login(process.env.DISCORD_TOKEN.trim()).catch((e) => {
  console.error('[LOGIN HATASI]', e.message);
});
client.on('debug', (m) => { if (/Preparing to connect|Session Limit|identify|Heartbeat acknowledged|Ready|Shard/i.test(m)) console.log('[WS]', m.slice(0, 160)); });
client.rest.on('rateLimited', (i) => console.warn('[RateLimit]', i.route, i.timeToReset + 'ms'));
