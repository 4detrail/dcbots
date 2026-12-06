require('dotenv').config();
const { REST, Routes } = require('discord.js');
const { definitions } = require('./commands');

async function deploy() {
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN.trim());
  await rest.put(Routes.applicationCommands(process.env.CLIENT_ID.trim()), { body: definitions });
  console.log(`✅ ${definitions.length} slash komutu kaydedildi.`);
}

module.exports = { deploy };
if (require.main === module) deploy().catch((e) => { console.error('❌', e.message); process.exit(1); });
