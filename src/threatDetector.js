// Yerel (yapay zekasız) kontroller: geçerli TC Kimlik No + açık tehdit kalıpları.
function isValidTCKimlik(numStr) {
  if (!/^[1-9][0-9]{10}$/.test(numStr)) return false;
  const d = numStr.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7) - even) % 10 + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

function quickPiiScan(text) {
  const m = (text.match(/\b\d{11}\b/g) || []).filter(isValidTCKimlik);
  return { hasTC: m.length > 0, tcMatches: m };
}

const LOCAL_THREAT_PATTERNS = [
  /seni?\s+(gebert|öldür|oldur|katled)/i,
  /(canını|canini|hayatını|hayatini)\s+alacağım/i,
  /(seni|onu|sizi)\s+bulup\s+(öldür|oldur|geber)/i,
  /adresini\s+(bulacağım|bulup)/i,
  /kafanı\s+(kopar|patlat)/i,
  /gebereceksin/i,
  /i('| a)?m\s+(going\s+to|gonna)\s+kill\s+you/i,
  /i('ll| will)\s+(find|kill)\s+you/i,
  /(я\s+)?(тебя\s+)?(убью|найду\s+и\s+убью)/i,
];

function localThreatScan(text) {
  return LOCAL_THREAT_PATTERNS.some((re) => re.test(text));
}

module.exports = { isValidTCKimlik, quickPiiScan, localThreatScan };
