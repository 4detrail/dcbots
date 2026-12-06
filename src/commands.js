const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags, EmbedBuilder } = require('discord.js');
const { getConfig, updateConfig } = require('./config');
const { addWarn, getWarns, active, clearWarns, escalate, notifyAdmin } = require('./moderation');
const { sweep } = require('./support');
const { makePollData, sendPoll } = require('./scheduler');
const { truncate } = require('./util');

const TEXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const P = PermissionFlagsBits;
const EPH = { flags: MessageFlags.Ephemeral };

const definitions = [
  new SlashCommandBuilder().setName('guvenlik-ayarla').setDescription('Güvenlik / log kanalı ayarları')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand((s) => s.setName('kanal-ayarla').setDescription('Admin/log kanalını ayarla')
      .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').addChannelTypes(...TEXT).setRequired(true)))
    .addSubcommand((s) => s.setName('kanal-goster').setDescription('Mevcut admin kanalını göster')),

  new SlashCommandBuilder().setName('ayar').setDescription('Bot ayarları')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand((s) => s.setName('goster').setDescription('Tüm ayarları göster'))
    .addSubcommand((s) => s.setName('destek').setDescription('Destek cevaplarını aç/kapat')
      .addBooleanOption((o) => o.setName('acik').setDescription('Açık mı?').setRequired(true)))
    .addSubcommand((s) => s.setName('studyo-bilgi').setDescription('Botun stüdyo/oyun hakkında bileceği bilgiler (SSS, kurallar, linkler)')
      .addStringOption((o) => o.setName('metin').setDescription('Bilgi metni').setMaxLength(1800).setRequired(true)))
    .addSubcommand((s) => s.setName('yetkili-rol').setDescription('Yetkili rolü (yardım gerektiğinde etiketlenir, otomodtan muaf)')
      .addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true)))
    .addSubcommand((s) => s.setName('anket-kanali').setDescription('Otomatik haftalık anket kanalı')
      .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').addChannelTypes(...TEXT).setRequired(true))
      .addIntegerOption((o) => o.setName('gun').setDescription('Kaç günde bir (varsayılan 7)').setMinValue(1).setMaxValue(60)))
    .addSubcommand((s) => s.setName('etkilesim-kanali').setDescription('Otomatik sohbet/davet paylaşımı kanalı')
      .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').addChannelTypes(...TEXT).setRequired(true))
      .addIntegerOption((o) => o.setName('saat').setDescription('Kaç saatte bir (varsayılan 24)').setMinValue(6).setMaxValue(168)))
    .addSubcommand((s) => s.setName('karsilama-kanali').setDescription('Yeni üyeleri karşılama kanalı')
      .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').addChannelTypes(...TEXT).setRequired(true)))
    .addSubcommand((s) => s.setName('kanal-yoksay').setDescription('Bir kanalda destek cevaplarını aç/kapat (aç-kapa)')
      .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').addChannelTypes(...TEXT).setRequired(true)))
    .addSubcommand((s) => s.setName('otomod').setDescription('Otomod özelliklerini aç/kapat')
      .addStringOption((o) => o.setName('ozellik').setDescription('Özellik').setRequired(true).addChoices(
        { name: 'Spam', value: 'spam' }, { name: 'Davet linki', value: 'invites' },
        { name: 'Toplu etiket', value: 'massMention' }, { name: 'Ağır toksiklik (AI)', value: 'toxicity' }))
      .addBooleanOption((o) => o.setName('acik').setDescription('Açık mı?').setRequired(true)))
    .addSubcommand((s) => s.setName('esikler').setDescription('Uyarı eşikleri (aktif uyarı sayısı, 0 = kapalı)')
      .addIntegerOption((o) => o.setName('timeout').setDescription('1 saat timeout').setMinValue(0).setMaxValue(20))
      .addIntegerOption((o) => o.setName('uzun-timeout').setDescription('24 saat timeout').setMinValue(0).setMaxValue(30))
      .addIntegerOption((o) => o.setName('ban').setDescription('Otomatik ban').setMinValue(0).setMaxValue(50))),

  new SlashCommandBuilder().setName('anket').setDescription('Anket oluştur')
    .setDefaultMemberPermissions(P.ManageMessages)
    .addSubcommand((s) => s.setName('olustur').setDescription('Elle anket oluştur')
      .addStringOption((o) => o.setName('soru').setDescription('Soru').setMaxLength(300).setRequired(true))
      .addStringOption((o) => o.setName('secenek1').setDescription('Seçenek 1').setMaxLength(55).setRequired(true))
      .addStringOption((o) => o.setName('secenek2').setDescription('Seçenek 2').setMaxLength(55).setRequired(true))
      .addStringOption((o) => o.setName('secenek3').setDescription('Seçenek 3').setMaxLength(55))
      .addStringOption((o) => o.setName('secenek4').setDescription('Seçenek 4').setMaxLength(55))
      .addIntegerOption((o) => o.setName('saat').setDescription('Süre (saat, varsayılan 48)').setMinValue(1).setMaxValue(336))
      .addBooleanOption((o) => o.setName('coklu').setDescription('Çoklu seçim')))
    .addSubcommand((s) => s.setName('yapay-zeka').setDescription('Yapay zeka anketi hazırlayıp bu kanala atsın')
      .addStringOption((o) => o.setName('konu').setDescription('Konu (boşsa bot seçer)').setMaxLength(200))),

  new SlashCommandBuilder().setName('mod').setDescription('Moderasyon')
    .setDefaultMemberPermissions(P.ModerateMembers)
    .addSubcommand((s) => s.setName('uyar').setDescription('Kullanıcıyı uyar')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true))
      .addStringOption((o) => o.setName('sebep').setDescription('Sebep').setRequired(true)))
    .addSubcommand((s) => s.setName('timeout').setDescription('Kullanıcıyı sustur')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true))
      .addIntegerOption((o) => o.setName('dakika').setDescription('Dakika').setMinValue(1).setMaxValue(40320).setRequired(true))
      .addStringOption((o) => o.setName('sebep').setDescription('Sebep')))
    .addSubcommand((s) => s.setName('at').setDescription('Kullanıcıyı sunucudan at')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true))
      .addStringOption((o) => o.setName('sebep').setDescription('Sebep')))
    .addSubcommand((s) => s.setName('yasakla').setDescription('Kullanıcıyı banla')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true))
      .addStringOption((o) => o.setName('sebep').setDescription('Sebep')))
    .addSubcommand((s) => s.setName('temizle').setDescription('Kanaldaki son mesajları sil')
      .addIntegerOption((o) => o.setName('adet').setDescription('1-100').setMinValue(1).setMaxValue(100).setRequired(true)))
    .addSubcommand((s) => s.setName('uyarilar').setDescription('Kullanıcının uyarıları')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true)))
    .addSubcommand((s) => s.setName('uyari-sifirla').setDescription('Kullanıcının uyarılarını sıfırla')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true))),

  new SlashCommandBuilder().setName('tara').setDescription('Son 24 saatte cevapsız kalan yardım isteklerini bul ve yanıtla')
    .setDefaultMemberPermissions(P.ManageGuild),

  new SlashCommandBuilder().setName('yardim').setDescription('Bot ne yapar?'),
].map((c) => c.toJSON());

const yesno = (b) => (b ? '✅ Açık' : '❌ Kapalı');
const ch = (id) => (id ? `<#${id}>` : '—');

async function handle(interaction, client) {
  const { commandName: cmd } = interaction;
  const guild = interaction.guild;
  if (!guild) return interaction.reply({ content: 'Bu komut sadece sunucuda çalışır.', ...EPH });
  const cfg = await getConfig(guild.id);
  const sub = interaction.options.getSubcommand(false);

  if (cmd === 'yardim') {
    return interaction.reply({
      ...EPH,
      content: '**Hexa** — sunucu moderatörü & topluluk asistanı (TR/EN/RU)\n' +
        '• Yardım isteyen herkese her kanalda cevap verir (bana @etiketlersen her zaman cevaplarım)\n' +
        '• Spam, davet linki, toplu etiket, tehdit, kişisel bilgi ve ağır toksikliği siler, uyarır, gerekirse susturur/banlar\n' +
        '• Anketler, günlük sohbet paylaşımları, yeni üye karşılama\n' +
        'Yetkililer: `/ayar`, `/mod`, `/anket`, `/tara`',
    });
  }

  if (cmd === 'guvenlik-ayarla') {
    if (sub === 'kanal-ayarla') {
      const c = interaction.options.getChannel('kanal');
      await updateConfig(guild.id, { adminChannelId: c.id });
      return interaction.reply({ content: `Admin kanalı <#${c.id}> olarak ayarlandı.`, ...EPH });
    }
    return interaction.reply({ content: cfg.adminChannelId ? `Admin kanalı: <#${cfg.adminChannelId}>` : 'Henüz ayarlanmamış.', ...EPH });
  }

  if (cmd === 'ayar') {
    const o = interaction.options;
    switch (sub) {
      case 'goster': {
        const e = new EmbedBuilder().setColor(0x5865F2).setTitle('⚙️ Ayarlar').addFields(
          { name: 'Admin kanalı', value: ch(cfg.adminChannelId), inline: true },
          { name: 'Yetkili rol', value: cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : '—', inline: true },
          { name: 'Destek', value: yesno(cfg.supportEnabled), inline: true },
          { name: 'Anket kanalı', value: `${ch(cfg.pollChannelId)} / ${cfg.pollEveryDays} günde bir`, inline: true },
          { name: 'Etkileşim kanalı', value: `${ch(cfg.engageChannelId)} / ${cfg.engageEveryHours} saatte bir`, inline: true },
          { name: 'Karşılama kanalı', value: ch(cfg.welcomeChannelId), inline: true },
          { name: 'Otomod', value: Object.entries(cfg.automod).map(([k, v]) => `${k}: ${v ? '✅' : '❌'}`).join('\n') },
          { name: 'Eşikler', value: `timeout ${cfg.warnTimeoutAt} • uzun timeout ${cfg.warnLongTimeoutAt} • ban ${cfg.warnBanAt || 'kapalı'}` },
          { name: 'Destek verilmeyen kanallar', value: cfg.ignoredChannels.map(ch).join(' ') || '—' },
          { name: 'Stüdyo bilgisi', value: truncate(cfg.studioInfo || '⚠️ Girilmemiş: /ayar studyo-bilgi', 900) },
        );
        return interaction.reply({ embeds: [e], ...EPH });
      }
      case 'destek': await updateConfig(guild.id, { supportEnabled: o.getBoolean('acik') }); break;
      case 'studyo-bilgi': await updateConfig(guild.id, { studioInfo: o.getString('metin') }); break;
      case 'yetkili-rol': await updateConfig(guild.id, { staffRoleId: o.getRole('rol').id }); break;
      case 'anket-kanali': await updateConfig(guild.id, { pollChannelId: o.getChannel('kanal').id, pollEveryDays: o.getInteger('gun') || 7, lastPollAt: 0 }); break;
      case 'etkilesim-kanali': await updateConfig(guild.id, { engageChannelId: o.getChannel('kanal').id, engageEveryHours: o.getInteger('saat') || 24, lastEngageAt: 0 }); break;
      case 'karsilama-kanali': await updateConfig(guild.id, { welcomeChannelId: o.getChannel('kanal').id }); break;
      case 'kanal-yoksay': {
        const id = o.getChannel('kanal').id;
        const list = cfg.ignoredChannels.includes(id) ? cfg.ignoredChannels.filter((x) => x !== id) : [...cfg.ignoredChannels, id];
        await updateConfig(guild.id, { ignoredChannels: list });
        return interaction.reply({ content: list.includes(id) ? `<#${id}> artık yoksayılıyor.` : `<#${id}> tekrar aktif.`, ...EPH });
      }
      case 'otomod': await updateConfig(guild.id, { automod: { [o.getString('ozellik')]: o.getBoolean('acik') } }); break;
      case 'esikler': {
        const patch = {};
        if (o.getInteger('timeout') !== null) patch.warnTimeoutAt = o.getInteger('timeout');
        if (o.getInteger('uzun-timeout') !== null) patch.warnLongTimeoutAt = o.getInteger('uzun-timeout');
        if (o.getInteger('ban') !== null) patch.warnBanAt = o.getInteger('ban');
        await updateConfig(guild.id, patch);
        break;
      }
    }
    return interaction.reply({ content: '✅ Kaydedildi.', ...EPH });
  }

  if (cmd === 'anket') {
    const o = interaction.options;
    await interaction.deferReply(EPH);
    try {
      if (sub === 'olustur') {
        const answers = [1, 2, 3, 4].map((i) => o.getString(`secenek${i}`)).filter(Boolean);
        await sendPoll(interaction.channel, { question: o.getString('soru'), answers, hours: o.getInteger('saat') || 48, multi: !!o.getBoolean('coklu') });
      } else {
        const data = await makePollData(cfg, o.getString('konu'));
        if (!data) return interaction.editReply('Anket hazırlanamadı (yapay zeka kotası dolu olabilir), biraz sonra tekrar dene.');
        await sendPoll(interaction.channel, { ...data, hours: 48 });
      }
      return interaction.editReply('✅ Anket gönderildi.');
    } catch (e) { return interaction.editReply(`Anket gönderilemedi: ${e.message}`); }
  }

  if (cmd === 'tara') {
    await interaction.deferReply(EPH);
    const r = await sweep({ client, guild, cfg });
    return interaction.editReply(`Tarama bitti: ${r.scanned} yardım isteği incelendi, ${r.replied} tanesine cevap verildi.${r.capped ? ' (Kota koruması için erken durdu, tekrar çalıştırabilirsin.)' : ''}`);
  }

  if (cmd === 'mod') {
    const o = interaction.options;
    const perms = interaction.memberPermissions;
    if (sub === 'temizle') {
      if (!perms.has(P.ManageMessages)) return interaction.reply({ content: 'Mesajları Yönet yetkisi gerekli.', ...EPH });
      await interaction.deferReply(EPH);
      const del = await interaction.channel.bulkDelete(o.getInteger('adet'), true).catch(() => null);
      return interaction.editReply(del ? `🧹 ${del.size} mesaj silindi (14 günden eskiler silinemez).` : 'Silinemedi (yetkimi kontrol et).');
    }
    const user = o.getUser('kullanici');
    if (sub === 'uyarilar') {
      const items = active(await getWarns(guild.id, user.id));
      return interaction.reply({ ...EPH, content: items.length ? `**${user.tag}** — ${items.length} aktif uyarı:\n` + items.slice(-10).map((i) => `• <t:${Math.floor(i.ts / 1000)}:d> ${truncate(i.reason, 120)}`).join('\n') : 'Aktif uyarı yok.' });
    }
    if (sub === 'uyari-sifirla') { await clearWarns(guild.id, user.id); return interaction.reply({ content: '✅ Uyarılar sıfırlandı.', ...EPH }); }

    const member = await guild.members.fetch(user.id).catch(() => null);
    const reason = o.getString('sebep') || 'Sebep belirtilmedi';
    if (!member) return interaction.reply({ content: 'Kullanıcı sunucuda değil.', ...EPH });
    if (member.id === interaction.user.id || member.id === guild.ownerId) return interaction.reply({ content: 'Bunu yapamam.', ...EPH });
    const mine = interaction.member.roles.highest.position;
    if (guild.ownerId !== interaction.user.id && member.roles.highest.position >= mine) return interaction.reply({ content: 'Senden yüksek/eşit roldeki birine işlem yapamazsın.', ...EPH });

    try {
      if (sub === 'uyar') {
        const count = await addWarn(guild.id, user.id, reason, interaction.user.tag);
        const act = await escalate(member, count, cfg, reason);
        return interaction.reply({ content: `⚠️ ${user.tag} uyarıldı (aktif uyarı: ${count}).${act !== 'none' ? ` Otomatik işlem: ${act}` : ''}`, ...EPH });
      }
      if (sub === 'timeout') { await member.timeout(o.getInteger('dakika') * 60000, reason); return interaction.reply({ content: `⏳ ${user.tag} susturuldu.`, ...EPH }); }
      if (sub === 'at') { if (!perms.has(P.KickMembers)) return interaction.reply({ content: 'Üyeleri At yetkisi gerekli.', ...EPH }); await member.kick(reason); return interaction.reply({ content: `👢 ${user.tag} atıldı.`, ...EPH }); }
      if (sub === 'yasakla') { if (!perms.has(P.BanMembers)) return interaction.reply({ content: 'Üyeleri Yasakla yetkisi gerekli.', ...EPH }); await member.ban({ reason }); return interaction.reply({ content: `🔨 ${user.tag} yasaklandı.`, ...EPH }); }
    } catch (e) { return interaction.reply({ content: `İşlem başarısız: ${e.message} (botun rolü hedefin rolünden yukarıda olmalı)`, ...EPH }); }
  }
}

module.exports = { definitions, handle };
