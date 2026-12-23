const path = require('node:path');
const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));

createApp({ dataDir: DATA_DIR }).listen(PORT, HOST, () => {
  console.log(`Assignment portal listening on http://${HOST}:${PORT} (data directory: ${DATA_DIR})`);
});
