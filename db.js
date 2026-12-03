'use strict';
const mysql = require('mysql2/promise');

const cfg = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: +process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'smartlab',
};
if (!/^\w+$/.test(cfg.database)) throw new Error('DB_NAME hanya boleh berisi huruf, angka, dan underscore.');

const { SCHEMA } = require('./schema');

let pool = null;

/* ctx membungkus pool atau koneksi transaksi menjadi tiga helper: q (banyak baris), one (satu baris), run (tulis) */
function ctx(ex) {
  return {
    q: async (sql, ...p) => { const [r] = await ex.query(sql, p); return r.map((x) => ({ ...x })); },
    one: async (sql, ...p) => { const [r] = await ex.query(sql, p); return r[0] ? { ...r[0] } : null; },
    run: async (sql, ...p) => { const [r] = await ex.query(sql, p); return r; },
  };
}
const pc = () => ctx(pool);

async function init() {
  const boot = await mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password });
  await boot.query('CREATE DATABASE IF NOT EXISTS `' + cfg.database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await boot.end();
  pool = mysql.createPool({ ...cfg, waitForConnections: true, connectionLimit: 10, charset: 'utf8mb4', dateStrings: true });
  for (const s of SCHEMA) await pool.query(s);
}

async function transaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(ctx(conn));
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

/* Harus dipanggil di dalam transaction: baris counter terkunci sampai commit, jadi nomor tidak pernah ganda. */
async function nextId(c, prefix, counter) {
  await c.run('INSERT INTO counters(name,val) VALUES(?,1) ON DUPLICATE KEY UPDATE val=val+1', counter);
  const r = await c.one('SELECT val FROM counters WHERE name=?', counter);
  return prefix + '-' + String(r.val).padStart(2, '0');
}

const close = () => (pool ? pool.end() : Promise.resolve());

module.exports = { init, pc, transaction, nextId, close, SCHEMA, cfg };
