// Firestore (Admin SDK) varsa onu, yoksa yerel JSON dosyasını kullanır.
const fs = require('fs');
const path = require('path');

const LOCAL = path.join(__dirname, '..', 'data', 'db.json');
let fdb = null;
let mem = {};
let timer = null;

function init() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw && raw.trim()) {
    try {
      const admin = require('firebase-admin');
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
      fdb = admin.firestore();
      fdb.settings({ ignoreUndefinedProperties: true });
      console.log('[Depo] Firestore (Admin SDK) aktif.');
      return;
    } catch (e) {
      console.error('[Depo] Firestore başlatılamadı, yerel dosyaya geçiliyor:', e.message);
    }
  }
  try { mem = JSON.parse(fs.readFileSync(LOCAL, 'utf8')); } catch { mem = {}; }
  console.log('[Depo] Yerel JSON kullanılıyor (Render free planda kalıcı DEĞİL, Firebase ekle).');
}

function saveLocal() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(LOCAL), { recursive: true });
      fs.writeFileSync(LOCAL, JSON.stringify(mem));
    } catch (e) { console.error('[Depo] Yazma hatası:', e.message); }
  }, 500);
}

async function get(col, id) {
  if (fdb) {
    const s = await fdb.collection(col).doc(id).get();
    return s.exists ? s.data() : null;
  }
  return mem[col]?.[id] ?? null;
}

async function set(col, id, data) {
  if (fdb) { await fdb.collection(col).doc(id).set(data, { merge: true }); return; }
  mem[col] ??= {};
  mem[col][id] = { ...(mem[col][id] || {}), ...JSON.parse(JSON.stringify(data)) };
  saveLocal();
}

async function add(col, data) {
  if (fdb) {
    const admin = require('firebase-admin');
    const ref = await fdb.collection(col).add({ ...data, loggedAt: admin.firestore.FieldValue.serverTimestamp() });
    return ref.id;
  }
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  mem[col] ??= {};
  mem[col][id] = { ...JSON.parse(JSON.stringify(data)), loggedAt: new Date().toISOString() };
  saveLocal();
  return id;
}

module.exports = { init, get, set, add };
