// Telegram setup helper.
//   npm run telegram:chats  -> lists chats that have messaged your bot (copy the id into TELEGRAM_CHAT_IDS)
//   npm run telegram:test   -> sends a sample order message to every id in TELEGRAM_CHAT_IDS
const fs = require('fs');
const path = require('path');
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is empty. Create a bot with @BotFather and put its token in .env');
  process.exit(1);
}
const call = async (method, body) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${method}: ${data.description}`);
  return data.result;
};

(async () => {
  if (process.argv[2] === 'test') {
    const { orderMessage } = require('../server.js');
    const chats = String(process.env.TELEGRAM_CHAT_IDS || '').split(',').map((c) => c.trim()).filter(Boolean);
    if (!chats.length) throw new Error('TELEGRAM_CHAT_IDS is empty. Run `npm run telegram:chats` first.');
    const sample = {
      id: 'TEST123', name: 'Туршилт', phone: '99112233', address: 'БЗД, 26-р хороо, 5-р байр, 12 тоот', note: 'Энэ бол туршилтын мессеж',
      lines: [{ name: 'Одтой ширээний гацуур', qty: 1, sum: 22000 }], shipping: 7000, total: 29000,
    };
    for (const chat_id of chats) {
      await call('sendMessage', { chat_id, text: orderMessage(sample, process.env.SITE_URL), parse_mode: 'HTML', disable_web_page_preview: true });
      console.log('sent to', chat_id);
    }
    return;
  }
  const me = await call('getMe');
  const updates = await call('getUpdates');
  const chats = new Map();
  for (const u of updates) {
    const c = (u.message || u.channel_post || u.my_chat_member)?.chat;
    if (c) chats.set(c.id, c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username);
  }
  if (!chats.size) {
    console.log(`No messages yet. Open https://t.me/${me.username}, press Start or send any message, then run this again.`);
    return;
  }
  console.log(`Chats that messaged @${me.username}:`);
  for (const [id, name] of chats) console.log(`  ${id}  ${name}`);
  console.log(`\nPut the ids in .env, e.g. TELEGRAM_CHAT_IDS=${[...chats.keys()].join(',')}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
