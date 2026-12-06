# Hexa — Oyun Stüdyosu Discord Botu (Moderatör + Destek + Topluluk)

Türkçe / İngilizce / Rusça konuşur. Mesajın dilini kendisi algılar.

## Ne yapar?
| Özellik | Nasıl çalışır |
|---|---|
| **Destek** | Her kanalda "yardım / nasıl / hata / ?" gibi destek isteklerini yakalar, sadece onlara cevap verir. Bota @etiket atan herkese her zaman cevap verir. Stüdyo hakkında **sadece `/ayar studyo-bilgi` içine yazdığın bilgileri** bilir, uydurmaz; bilmediğinde yetkililere bildirir. |
| **Otomod** | Spam/flood, davet linki, toplu etiket → sil + uyar. Ölüm tehdidi, T.C. no / adres ifşası, ağır nefret söylemi → sil + kaydet + admin kanalına bildir. Küfür/argo **silinmez** (sadece ağır toksiklik). |
| **Kademeli ceza** | Aktif (30 gün) uyarı: 3 → 1 saat timeout, 5 → 24 saat timeout, 8 → ban. `/ayar esikler` ile değişir, 0 = kapalı. |
| **Anketler** | `/anket olustur`, `/anket yapay-zeka`, ayrıca otomatik haftalık yapay zeka anketi (Discord'un yerel anket özelliği). |
| **Topluluk** | Günde 1 sohbet/ipucu/oyun daveti paylaşımı (TR+EN+RU, sadece 10:00–22:00 TSİ), yeni üye karşılama. |
| **/tara** | Son 24 saatte cevapsız kalan yardım isteklerini bulup yanıtlar. |
| **Yönetim** | `/mod uyar, timeout, at, yasakla, temizle, uyarilar, uyari-sifirla` |

Yetkililer (Mesajları Yönet / Üyeleri Zaman Aşımına Uğrat / yetkili rol) otomoddan muaftır.

## Kurulum
1. `npm install`
2. `.env.example` → `.env`, doldur (`DISCORD_TOKEN`, `CLIENT_ID`, `GEMINI_API_KEY`, tercihen `FIREBASE_SERVICE_ACCOUNT_JSON`).
3. Discord Developer Portal → Bot → **Message Content Intent** ve **Server Members Intent** AÇIK olmalı.
4. Bot davet izinleri: View Channels, Send Messages, Read Message History, Manage Messages, Moderate Members, Kick Members, Ban Members, Embed Links, Send Polls. **Botun rolünü sunucu rol listesinde moderatörlerin ve üyelerin üstüne taşı.**
5. `npm start` (slash komutlar açılışta otomatik kaydolur).
6. Sunucuda sırayla:
   ```
   /guvenlik-ayarla kanal-ayarla  kanal:#admin-log
   /ayar studyo-bilgi  metin: <stüdyo, oyun, SSS, linkler, kurallar...>
   /ayar yetkili-rol / anket-kanali / etkilesim-kanali / karsilama-kanali
   /ayar goster
   ```
   **Studyo bilgisi ne kadar iyiyse destek cevapları o kadar iyi olur.**

## Notlar
- **Gemini ücretsiz kota**: bot sadece destek isteği veya riskli görünen mesajları yapay zekaya gönderir, `AI_RPM` ile dakikalık sınır koyar. Kota dolarsa yerel kontroller (TC, tehdit kalıpları, spam, davet) çalışmaya devam eder.
- **Kalıcılık**: Firebase yoksa veriler `data/db.json`'a yazılır; Render ücretsiz planında bu silinir. Firebase servis hesabı JSON'unu `.env`'e koy. Firestore kuralları için `firestore-rules-eklentisi.txt`.
- **Render + UptimeRobot**: `GET /` bot durumunu JSON döner; 5 dakikada bir ping at.
- Yapay zeka yanılabilir. Otomatik ban eşiğini çok düşürme, admin kanalındaki kayıtları düzenli oku.
- Tehdit kayıtları yasal yaptırım gücü taşımaz; ciddi durumda kanıtla emniyete başvurulmalı.
- Başka sunuculara girip oyunu reklam etme (self-promo) Discord kurallarına aykırıdır ve hesabın/botun kapanmasına yol açar; bunu bilerek eklemedim.
