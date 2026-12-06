const TR_WORDS = /\b(nasıl|nasil|neden|niye|yardım|yardim|sorun|çalışmıyor|calismiyor|açılmıyor|acilmiyor|oyun|merhaba|selam|var mı|varmı|nerede|hata|ben|bir|bu|ne|mi|mı)\b/i;

function detectLang(text = '') {
  if (/[а-яёіїє]/i.test(text)) return 'ru';
  if (/[çğıöşüÇĞİÖŞÜ]/.test(text) || TR_WORDS.test(text)) return 'tr';
  return 'en';
}

const S = {
  tr: {
    spam: '{u} lütfen spam yapma. Uyarı aldın.',
    invite: '{u} burada davet linki paylaşmak yasak.',
    mention: '{u} toplu etiket atmak yasak.',
    toxic: '{u} mesajın kurallara aykırı olduğu için silindi.',
    threat: '{u} tehdit / kişisel bilgi paylaşımı yasaktır. Mesaj silindi ve yetkililere bildirildi.',
    welcome: 'Hoş geldin {u}! 🎮 Sorun olursa bana yazman yeterli, yardımcı olurum.',
    fallback: 'Buradayım! Ne konuda yardım istiyorsun? 🙂',
    staff: 'Bu konuda emin değilim, yetkililere haber verdim. 🙏',
  },
  en: {
    spam: '{u} please don\'t spam. You received a warning.',
    invite: '{u} sharing invite links is not allowed here.',
    mention: '{u} mass mentions are not allowed.',
    toxic: '{u} your message was removed for breaking the rules.',
    threat: '{u} threats / sharing personal info is forbidden. Message removed and staff notified.',
    welcome: 'Welcome {u}! 🎮 If you need anything, just message me and I\'ll help.',
    fallback: 'I\'m here! What do you need help with? 🙂',
    staff: 'I\'m not sure about this one, I\'ve notified the staff. 🙏',
  },
  ru: {
    spam: '{u} пожалуйста, не спамь. Ты получил предупреждение.',
    invite: '{u} делиться ссылками-приглашениями здесь запрещено.',
    mention: '{u} массовые упоминания запрещены.',
    toxic: '{u} твоё сообщение удалено за нарушение правил.',
    threat: '{u} угрозы и публикация личных данных запрещены. Сообщение удалено, модераторы уведомлены.',
    welcome: 'Добро пожаловать, {u}! 🎮 Если что-то нужно, просто напиши мне.',
    fallback: 'Я здесь! Чем могу помочь? 🙂',
    staff: 'Я не уверен в ответе, уведомил модераторов. 🙏',
  },
};

function t(key, lang, vars = {}) {
  const l = S[lang] ? lang : 'en';
  return (S[l][key] || S.en[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

const truncate = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { detectLang, t, truncate, sleep };
