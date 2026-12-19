'use strict';

const { Pool } = require('pg');
const { createApp } = require('./server');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required for the independent Mobile Developer database.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000
});

const server = createApp({ pool });
const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log('VallyTech Mobile Developer API listening on ' + port));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
