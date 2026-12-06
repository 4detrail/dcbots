const { GoogleGenAI } = require('@google/genai');
const { sleep } = require('./util');

const KEY = process.env.GEMINI_API_KEY?.trim();
const ai = KEY ? new GoogleGenAI({ apiKey: KEY }) : null;
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const RPM = parseInt(process.env.AI_RPM || '12', 10);
const stamps = [];

function freeSlots() {
  const now = Date.now();
  while (stamps.length && now - stamps[0] > 60000) stamps.shift();
  return RPM - stamps.length;
}

// Kota doluysa en fazla maxWaitMs bekler; yer açılmazsa false (isteği bırak).
async function acquire(maxWaitMs = 0) {
  const end = Date.now() + maxWaitMs;
  for (;;) {
    if (freeSlots() > 0) { stamps.push(Date.now()); return true; }
    if (Date.now() >= end) return false;
    await sleep(400);
  }
}

async function callWithRetry(params, retries = 2) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try { return await ai.models.generateContent(params); }
    catch (err) {
      last = err;
      const st = err?.status || err?.error?.code;
      if (!( !st || st === 429 || st >= 500) || i === retries) break;
      await sleep(400 * (i + 1));
    }
  }
  throw last;
}

function parseJson(raw) {
  if (!raw) return null;
  const s = raw.replace(/```json|```/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < 0) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

async function generate({ system, user, json = false, maxTokens = 700, temperature = 0.3, wait = 0 }) {
  if (!ai) return null;
  if (!(await acquire(wait))) return null;
  try {
    const res = await callWithRetry({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ text: user }] }],
      config: {
        systemInstruction: { role: 'system', parts: [{ text: system }] },
        ...(json ? { responseMimeType: 'application/json' } : {}),
        temperature,
        maxOutputTokens: maxTokens,
      },
    });
    const text = res.text;
    return json ? parseJson(text) : (text || '').trim() || null;
  } catch (err) {
    console.error('[AI] Hata:', err?.message || err);
    return null;
  }
}

module.exports = { generate, hasAI: !!ai };
