// Ağsız birim testi: node scripts/selftest.js
const assert = require('assert');
const { isValidTCKimlik, quickPiiScan, localThreatScan } = require('../src/threatDetector');
const { looksLikeHelp, looksRisky } = require('../src/brain');
const { detectLang, t } = require('../src/util');
const { definitions } = require('../src/commands');

assert(isValidTCKimlik('10000000146'));
assert(!isValidTCKimlik('12345678901'));
assert(quickPiiScan('tc: 10000000146').hasTC);
assert(localThreatScan('seni gebertirim'));
assert(!localThreatScan('bu maçta seni yeneceğim'));
assert(looksLikeHelp('oyun açılmıyor yardım edin'));
assert(looksLikeHelp('How do I install the game?'));
assert(looksLikeHelp('как скачать игру?'));
assert(!looksLikeHelp('selam'));
assert(looksRisky('adresini bulacağım'));
assert.strictEqual(detectLang('привет как дела'), 'ru');
assert.strictEqual(detectLang('merhaba nasılsın'), 'tr');
assert.strictEqual(detectLang('hello there'), 'en');
assert(t('spam', 'ru', { u: '@x' }).includes('@x'));
assert(definitions.length >= 6);
console.log('✅ Tüm yerel testler geçti.');
