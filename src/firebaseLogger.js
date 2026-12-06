const storage = require('./storage');

async function logThreat(data) {
  const id = await storage.add('threat_logs', { ...data, status: 'new' });
  console.log(`[Kayıt] threat_logs/${id}`);
  return id;
}

module.exports = { logThreat };
