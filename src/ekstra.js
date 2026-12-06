const admin = require('firebase-admin');
const {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits, MessageFlags,
} = require('discord.js');

function db() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON tanımlı değil');
    admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
  }
  return admin.firestore();
}

const EPH = MessageFlags.Ephemeral;
const ROLLER = ['Oyuncu', 'Geliştirici', 'Sanatçı', 'Playtester'];
const KANAL_TURLERI = ['bug', 'oneri', 'playtest', 'ticket'];

const yetkili = (i) => i.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false;
const yetkiYok = (i) => i.reply({ content: 'Bu komut yetkililere açık.', flags: EPH });

async function ayarOku(gid) {
  const s = await db().collection('ekstra_ayar').doc(gid).get();
  return s.exists ? s.data() : {};
}

async function kanalGetir(guild, tur) {
  const id = (await ayarOku(guild.id))[tur];
  if (!id) return null;
  return guild.channels.fetch(id).catch(() => null);
}

async function sayacAl(ad) {
  const ref = db().collection('ekstra_sayac').doc(ad);
  return db().runTransaction(async (t) => {
    const s = await t.get(ref);
    const n = (s.exists ? s.data().n : 0) + 1;
    t.set(ref, { n });
    return n;
  });
}

function modal(id, baslik, alanlar) {
  const m = new ModalBuilder().setCustomId(id).setTitle(baslik);
  m.addComponents(...alanlar.map(([ad, etiket, stil, zorunlu]) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId(ad).setLabel(etiket).setStyle(stil).setRequired(zorunlu).setMaxLength(1000),
    )));
  return m;
}

const cekEmbed = (d, n) => new EmbedBuilder()
  .setTitle('🎉 Çekiliş')
  .setColor(0xfee75c)
  .setDescription(`Ödül: **${d.odul}**\nBitiş: <t:${Math.floor(d.bitis / 1000)}:R>\nKatılan: ${n}`);

// ---------- Slash komut tanımları ----------

const komutlar = [
  new SlashCommandBuilder().setName('bilgi').setDescription('Hexa komutlarını listeler'),

  new SlashCommandBuilder().setName('ekstra-kanal').setDescription('[Yetkili] Bug/öneri/playtest/ticket kanalını ayarla')
    .addStringOption((o) => o.setName('tur').setDescription('Kanal türü').setRequired(true)
      .addChoices(...KANAL_TURLERI.map((t) => ({ name: t, value: t }))))
    .addChannelOption((o) => o.setName('kanal').setDescription('Kanal').setRequired(true)
      .addChannelTypes(ChannelType.GuildText)),

  new SlashCommandBuilder().setName('bug').setDescription('Hata bildir'),
  new SlashCommandBuilder().setName('oner').setDescription('Öneri gönder'),

  new SlashCommandBuilder().setName('ticket').setDescription('Özel destek talebi aç')
    .addStringOption((o) => o.setName('konu').setDescription('Kısaca sorun').setRequired(true).setMaxLength(200)),
  new SlashCommandBuilder().setName('ticket-kapat').setDescription('Açık destek talebini kapat (talep içinde kullan)'),

  new SlashCommandBuilder().setName('playtest').setDescription('[Yetkili] Playtest duyurusu')
    .addStringOption((o) => o.setName('tarih').setDescription('Örn: 20 Aralık 21:00').setRequired(true))
    .addStringOption((o) => o.setName('link').setDescription('İndirme/katılım linki (https://...)').setRequired(true))
    .addStringOption((o) => o.setName('aciklama').setDescription('Kısa açıklama')),

  new SlashCommandBuilder().setName('cekilis').setDescription('[Yetkili] Çekiliş başlat')
    .addStringOption((o) => o.setName('odul').setDescription('Ödül').setRequired(true))
    .addIntegerOption((o) => o.setName('dakika').setDescription('Süre (dakika)').setRequired(true)
      .setMinValue(1).setMaxValue(10080)),

  new SlashCommandBuilder().setName('rol-panel').setDescription('[Yetkili] Rol seçme panelini bu kanala koy'),

  new SlashCommandBuilder().setName('bugdurum').setDescription('[Yetkili] Bug durumunu güncelle')
    .addIntegerOption((o) => o.setName('id').setDescription('Bug numarası').setRequired(true).setMinValue(1))
    .addStringOption((o) => o.setName('durum').setDescription('Yeni durum').setRequired(true)
      .addChoices(
        { name: 'İnceleniyor', value: 'inceleniyor' },
        { name: 'Çözüldü', value: 'cozuldu' },
        { name: 'Reddedildi', value: 'reddedildi' },
      )),
];

const KOMUT_ADLARI = new Set(komutlar.map((c) => c.name));

// ---------- Komutlar ----------

async function bilgi(i) {
  const embed = new EmbedBuilder().setTitle('Hexa komutları').setColor(0x5865f2).addFields(
    { name: 'Herkes', value: '`/bilgi` bu liste\n`/bug` hata bildir\n`/oner` öneri gönder\n`/ticket konu:` özel destek talebi\n`/ticket-kapat` talebi kapat (talep içinde)' },
    { name: 'Etkinlik', value: '`/playtest` playtest duyurusu [yetkili]\n`/cekilis` çekiliş başlat [yetkili]' },
    { name: 'Yetkili', value: '`/bugdurum` bug durumunu güncelle\n`/rol-panel` rol butonları\n`/ekstra-kanal` kanalları bağla\n`/mod`, `/tara`, `/anket`, `/ayar`, `/guvenlik-ayarla`' },
  );
  await i.reply({ embeds: [embed], flags: EPH });
}

async function kanalAyarla(i) {
  if (!yetkili(i)) return yetkiYok(i);
  const tur = i.options.getString('tur');
  const kanal = i.options.getChannel('kanal');
  await db().collection('ekstra_ayar').doc(i.guildId).set({ [tur]: kanal.id }, { merge: true });
  await i.reply({ content: `✅ ${tur} kanalı: <#${kanal.id}>`, flags: EPH });
}

async function ticketAc(i) {
  const konu = i.options.getString('konu');
  const kanal = await kanalGetir(i.guild, 'ticket');
  if (!kanal) return i.reply({ content: 'Destek kanalı ayarlı değil. Yetkili: `/ekstra-kanal tur:ticket`', flags: EPH });

  await i.deferReply({ flags: EPH });
  const th = await kanal.threads.create({
    name: `ticket-${i.user.username}`.slice(0, 90),
    type: ChannelType.PrivateThread,
    invitable: false,
    reason: konu,
  });
  await th.members.add(i.user.id);
  await db().collection('tickets').doc(th.id).set({ sahip: i.user.id, konu, acik: true, zaman: Date.now() });
  await th.send(`<@${i.user.id}> talebin açıldı.\n**Konu:** ${konu}\nYetkililer buradan yazacak. Kapatmak için \`/ticket-kapat\`.`);
  await i.editReply(`Talebin açıldı: <#${th.id}>`);
}

async function ticketKapat(i) {
  const ref = db().collection('tickets').doc(i.channelId);
  const s = await ref.get();
  if (!s.exists) return i.reply({ content: 'Bu kanal bir destek talebi değil.', flags: EPH });
  if (s.data().sahip !== i.user.id && !yetkili(i)) {
    return i.reply({ content: 'Sadece talep sahibi veya yetkili kapatabilir.', flags: EPH });
  }
  await ref.update({ acik: false });
  await i.reply('Talep kapatılıyor. 🔒');
  await i.channel.setLocked(true).catch(() => {});
  await i.channel.setArchived(true).catch(() => {});
}

async function bugGonder(i) {
  const kanal = await kanalGetir(i.guild, 'bug');
  if (!kanal) return i.reply({ content: 'Bug kanalı ayarlı değil. Yetkili: `/ekstra-kanal tur:bug`', flags: EPH });

  const n = await sayacAl('bug');
  const baslik = i.fields.getTextInputValue('baslik');
  const adim = i.fields.getTextInputValue('adim');
  const beklenen = i.fields.getTextInputValue('beklenen') || '—';

  const msg = await kanal.send({
    embeds: [new EmbedBuilder()
      .setTitle(`🐞 #${n} ${baslik}`)
      .setColor(0xed4245)
      .addFields(
        { name: 'Adımlar', value: adim.slice(0, 1000) },
        { name: 'Beklenen / Sonuç', value: beklenen.slice(0, 1000) },
        { name: 'Bildiren', value: `<@${i.user.id}>` },
      )
      .setFooter({ text: 'Durum: Açık' })
      .setTimestamp()],
  });
  await db().collection('bugs').doc(String(n)).set({
    mesaj: msg.id, kanal: kanal.id, sahip: i.user.id, durum: 'acik',
  });
  await i.reply({ content: `Teşekkürler, bug #${n} kaydedildi.`, flags: EPH });
}

async function bugDurum(i) {
  if (!yetkili(i)) return yetkiYok(i);
  const id = String(i.options.getInteger('id'));
  const durum = i.options.getString('durum');
  const ref = db().collection('bugs').doc(id);
  const s = await ref.get();
  if (!s.exists) return i.reply({ content: 'Bu numarada bug yok.', flags: EPH });

  const d = s.data();
  await ref.update({ durum });
  const etiket = { inceleniyor: 'İnceleniyor', cozuldu: 'Çözüldü', reddedildi: 'Reddedildi' }[durum];
  const renk = { inceleniyor: 0xfee75c, cozuldu: 0x57f287, reddedildi: 0x95a5a6 }[durum];

  const kanal = await i.guild.channels.fetch(d.kanal).catch(() => null);
  const msg = kanal ? await kanal.messages.fetch(d.mesaj).catch(() => null) : null;
  if (msg) {
    const e = EmbedBuilder.from(msg.embeds[0]).setColor(renk).setFooter({ text: `Durum: ${etiket}` });
    await msg.edit({ embeds: [e] });
  }
  await i.reply({ content: `Bug #${id} → ${etiket}`, flags: EPH });
}

async function onerGonder(i) {
  const kanal = await kanalGetir(i.guild, 'oneri');
  if (!kanal) return i.reply({ content: 'Öneri kanalı ayarlı değil. Yetkili: `/ekstra-kanal tur:oneri`', flags: EPH });

  const n = await sayacAl('oneri');
  const baslik = i.fields.getTextInputValue('baslik');
  const aciklama = i.fields.getTextInputValue('aciklama');

  const msg = await kanal.send({
    embeds: [new EmbedBuilder()
      .setTitle(`💡 #${n} ${baslik}`)
      .setDescription(aciklama.slice(0, 2000))
      .setColor(0x5865f2)
      .setFooter({ text: `Öneren: ${i.user.username} • 👍/👎 ile oy ver` })
      .setTimestamp()],
  });
  await msg.react('👍');
  await msg.react('👎');
  await i.reply({ content: `Öneri #${n} gönderildi.`, flags: EPH });
}

async function playtest(i) {
  if (!yetkili(i)) return yetkiYok(i);
  const tarih = i.options.getString('tarih');
  const link = i.options.getString('link');
  const aciklama = i.options.getString('aciklama') || '';
  if (!/^https?:\/\//.test(link)) return i.reply({ content: 'Link https:// ile başlamalı.', flags: EPH });

  await i.deferReply({ flags: EPH });
  const kanal = (await kanalGetir(i.guild, 'playtest')) ?? i.channel;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('pt:katil').setLabel('Katılıyorum').setEmoji('🎮').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setLabel('Oyunu dene').setURL(link).setStyle(ButtonStyle.Link),
  );
  const msg = await kanal.send({
    embeds: [new EmbedBuilder()
      .setTitle('🎮 Playtest!')
      .setColor(0x57f287)
      .setDescription(`**Ne zaman:** ${tarih}${aciklama ? `\n${aciklama}` : ''}`)
      .setFooter({ text: 'Katılımcı: 0' })],
    components: [row],
  });
  await db().collection('playtest').doc(msg.id).set({ katilimcilar: [] });
  await i.editReply(`Duyuru <#${kanal.id}> kanalına atıldı.`);
}

async function cekilis(i) {
  if (!yetkili(i)) return yetkiYok(i);
  const odul = i.options.getString('odul');
  const dk = i.options.getInteger('dakika');
  const d = { odul, bitis: Date.now() + dk * 60000 };

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('cek:katil').setLabel('Katıl').setEmoji('🎉').setStyle(ButtonStyle.Primary),
  );
  const msg = await i.reply({ embeds: [cekEmbed(d, 0)], components: [row], fetchReply: true });
  await db().collection('cekilis').doc(msg.id).set({
    kanal: i.channelId, odul, bitis: d.bitis, katilimcilar: [], bitti: false,
  });
  setTimeout(() => cekilisBitir(i.client, msg.id).catch(console.error), dk * 60000);
}

async function cekilisBitir(client, mesajId) {
  const ref = db().collection('cekilis').doc(mesajId);
  const s = await ref.get();
  if (!s.exists || s.data().bitti) return;
  const d = s.data();
  await ref.update({ bitti: true });

  const kanal = await client.channels.fetch(d.kanal).catch(() => null);
  if (!kanal) return;
  const liste = d.katilimcilar || [];
  const kazanan = liste.length ? liste[Math.floor(Math.random() * liste.length)] : null;

  const msg = await kanal.messages.fetch(mesajId).catch(() => null);
  if (msg) {
    await msg.edit({
      embeds: [EmbedBuilder.from(msg.embeds[0]).setColor(0x95a5a6)
        .setDescription(`Ödül: **${d.odul}**\nÇekiliş sona erdi. Katılan: ${liste.length}`)],
      components: [],
    });
  }
  await kanal.send(kazanan
    ? `🎉 Tebrikler <@${kazanan}>! **${d.odul}** kazandın.`
    : 'Çekilişe kimse katılmadı.');
}

async function rolPanel(i) {
  if (!yetkili(i)) return yetkiYok(i);
  await i.guild.roles.fetch();
  const roller = ROLLER.map((ad) => i.guild.roles.cache.find((r) => r.name === ad)).filter(Boolean);
  if (!roller.length) {
    return i.reply({ content: `Sunucuda şu rollerden hiçbiri yok: ${ROLLER.join(', ')}`, flags: EPH });
  }
  const row = new ActionRowBuilder().addComponents(
    roller.map((r) => new ButtonBuilder().setCustomId(`rol:${r.id}`).setLabel(r.name).setStyle(ButtonStyle.Secondary)),
  );
  await i.channel.send({
    embeds: [new EmbedBuilder().setTitle('Rol seç').setColor(0x5865f2)
      .setDescription('Butona bas, rolünü al. Tekrar basarsan rolü bırakırsın.')],
    components: [row],
  });
  await i.reply({ content: 'Panel kuruldu.', flags: EPH });
}

async function komutCalistir(i) {
  switch (i.commandName) {
    case 'bilgi': return bilgi(i);
    case 'ekstra-kanal': return kanalAyarla(i);
    case 'bug': return i.showModal(modal('modal:bug', 'Hata Bildir', [
      ['baslik', 'Kısa başlık', TextInputStyle.Short, true],
      ['adim', 'Nasıl tekrarlanır?', TextInputStyle.Paragraph, true],
      ['beklenen', 'Ne olmalıydı / ne oldu?', TextInputStyle.Paragraph, false],
    ]));
    case 'oner': return i.showModal(modal('modal:oneri', 'Öneri Gönder', [
      ['baslik', 'Öneri başlığı', TextInputStyle.Short, true],
      ['aciklama', 'Detay', TextInputStyle.Paragraph, true],
    ]));
    case 'ticket': return ticketAc(i);
    case 'ticket-kapat': return ticketKapat(i);
    case 'playtest': return playtest(i);
    case 'cekilis': return cekilis(i);
    case 'rol-panel': return rolPanel(i);
    case 'bugdurum': return bugDurum(i);
  }
}

// ---------- Modal ve buton ----------

async function modalIsle(i) {
  if (i.customId === 'modal:bug') return bugGonder(i);
  if (i.customId === 'modal:oneri') return onerGonder(i);
}

async function butonIsle(i) {
  if (i.customId === 'pt:katil') {
    await db().collection('playtest').doc(i.message.id)
      .set({ katilimcilar: admin.firestore.FieldValue.arrayUnion(i.user.id) }, { merge: true });
    const s = await db().collection('playtest').doc(i.message.id).get();
    const n = s.data().katilimcilar.length;
    const e = EmbedBuilder.from(i.message.embeds[0]).setFooter({ text: `Katılımcı: ${n}` });
    return i.update({ embeds: [e] });
  }

  if (i.customId === 'cek:katil') {
    const ref = db().collection('cekilis').doc(i.message.id);
    const s = await ref.get();
    if (!s.exists || s.data().bitti) return i.reply({ content: 'Bu çekiliş bitti.', flags: EPH });
    await ref.update({ katilimcilar: admin.firestore.FieldValue.arrayUnion(i.user.id) });
    const d = (await ref.get()).data();
    return i.update({ embeds: [cekEmbed(d, d.katilimcilar.length)] });
  }

  if (i.customId.startsWith('rol:')) {
    const roleId = i.customId.slice(4);
    const role = i.guild.roles.cache.get(roleId);
    if (!role) return i.reply({ content: 'Bu rol artık yok.', flags: EPH });
    if (i.member.roles.cache.has(roleId)) {
      await i.member.roles.remove(roleId);
      return i.reply({ content: `${role.name} rolünü bıraktın.`, flags: EPH });
    }
    await i.member.roles.add(roleId);
    return i.reply({ content: `${role.name} rolünü aldın.`, flags: EPH });
  }
}

// ---------- Dışa açık fonksiyonlar ----------

/** index.js'de interactionCreate'in EN BAŞINDA çağır. true dönerse olay işlendi demektir. */
async function ekstraIsle(i) {
  try {
    if (i.isChatInputCommand() && KOMUT_ADLARI.has(i.commandName)) { await komutCalistir(i); return true; }
    if (i.isModalSubmit() && i.customId.startsWith('modal:')) { await modalIsle(i); return true; }
    if (i.isButton() && /^(pt|cek|rol):/.test(i.customId)) { await butonIsle(i); return true; }
    return false;
  } catch (e) {
    console.error('[Ekstra] Hata:', e);
    const msg = { content: 'Bir hata oldu, loglara bakıldı.', flags: EPH };
    if (i.replied || i.deferred) i.followUp(msg).catch(() => {});
    else i.reply(msg).catch(() => {});
    return true;
  }
}

/** Bot hazır olunca çağır: komutları kaydeder, yarım kalan çekilişlerin zamanlayıcısını yeniden kurar. */
async function ekstraKayit(client) {
  for (const c of komutlar) {
    await client.application.commands.create(c.toJSON())
      .catch((e) => console.error('[Ekstra] Komut kaydı:', c.name, e.message));
  }
  try {
    const acik = await db().collection('cekilis').where('bitti', '==', false).get();
    acik.forEach((doc) => {
      const kalan = Math.max(0, doc.data().bitis - Date.now());
      setTimeout(() => cekilisBitir(client, doc.id).catch(console.error), kalan);
    });
    console.log(`[Ekstra] ${komutlar.length} komut hazır, ${acik.size} çekiliş takipte.`);
  } catch (e) {
    console.error('[Ekstra] Firebase hazır değil, çekiliş kurtarma atlandı:', e.message);
  }
}

module.exports = { ekstraIsle, ekstraKayit };
