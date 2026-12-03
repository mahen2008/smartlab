'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { init, pc, transaction, nextId } = require('./db');
const { seed, seedIfEmpty } = require('./seed');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1'; // isi 0.0.0.0 agar bisa diakses dari komputer lain di jaringan lab
const PUBLIC = path.join(__dirname, 'public');

const SEVERITY = { Ringan: 'Rendah', Sedang: 'Sedang', Berat: 'Tinggi' };
const TYPES = ['PC', 'PRJ', 'SW', 'PRN'];
const MTYPES = ['Perawatan rutin', 'Pembersihan', 'Perbaikan', 'Penggantian komponen', 'Pembaruan perangkat lunak'];

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => new HttpError(400, m);

/* ---------- util ---------- */
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
function str(v, name, max, required = true) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw bad(name + ' wajib diisi.');
  if (s.length > max) throw bad(name + ' maksimal ' + max + ' karakter.');
  return s;
}
async function deviceOr404(c, id) {
  const d = typeof id === 'string' ? await c.one('SELECT * FROM devices WHERE id=?', id) : null;
  if (!d) throw new HttpError(404, 'Perangkat tidak ditemukan.');
  return d;
}
async function ticketOr404(c, id) {
  const t = await c.one('SELECT * FROM tickets WHERE id=? FOR UPDATE', id);
  if (!t) throw new HttpError(404, 'Tiket tidak ditemukan.');
  return t;
}
const addHist = (c, tid, note) => c.run('INSERT INTO ticket_history(ticket_id,date,note) VALUES(?,?,?)', tid, todayStr(), note);
async function techOk(c, name) {
  if (typeof name !== 'string' || !(await c.one('SELECT 1 AS x FROM technicians WHERE name=?', name))) throw bad('Teknisi tidak terdaftar.');
  return name;
}

/* ---------- state (bentuk data sama dengan yang dipakai frontend) ---------- */
async function getState() {
  const c = pc();
  const [devices, bookings, reports, tickets, maint, hist] = await Promise.all([
    c.q('SELECT id, lab_id AS lab, type, name, spec, status, bought, last_maint AS `last` FROM devices ORDER BY id'),
    c.q('SELECT id, lab_id AS lab, date, hour_from AS `from`, hour_to AS `to`, purpose, booked_by AS `by` FROM bookings ORDER BY date, hour_from'),
    c.q('SELECT id, device_id AS dev, severity AS sev, description AS `desc`, reported_by AS `by`, date, ticket_id AS ticket FROM reports ORDER BY id'),
    c.q('SELECT id, device_id AS dev, title, priority AS pri, status, tech, created FROM tickets ORDER BY id'),
    c.q('SELECT id, device_id AS dev, date, type, tech, note FROM maintenance ORDER BY date, id'),
    c.q('SELECT ticket_id, date AS d, note AS n FROM ticket_history ORDER BY id'),
  ]);
  const byTicket = {};
  hist.forEach((h) => { (byTicket[h.ticket_id] = byTicket[h.ticket_id] || []).push({ d: h.d, n: h.n }); });
  return { devices, bookings, reports, tickets: tickets.map((t) => ({ ...t, hist: byTicket[t.id] || [] })), maint };
}

/* ---------- aksi ---------- */
async function addDevice(b) {
  const type = b.type, lab = b.lab;
  if (!TYPES.includes(type)) throw bad('Jenis perangkat tidak valid.');
  const name = str(b.name, 'Nama', 100), spec = str(b.spec, 'Spesifikasi', 200, false) || '-';
  if (!isDate(b.bought) || b.bought > todayStr()) throw bad('Tanggal beli tidak valid.');
  return transaction(async (c) => {
    // kunci baris lab agar dua penambahan serentak tidak menghasilkan ID yang sama
    if (typeof lab !== 'string' || !(await c.one('SELECT id FROM labs WHERE id=? FOR UPDATE', lab))) throw bad('Laboratorium tidak valid.');
    const pre = type + '-' + lab + '-';
    let n = (await c.q('SELECT id FROM devices WHERE id LIKE ?', pre + '%')).length + 1;
    while (await c.one('SELECT 1 AS x FROM devices WHERE id=?', pre + pad(n))) n++;
    const id = pre + pad(n);
    await c.run('INSERT INTO devices(id,lab_id,type,name,spec,status,bought,last_maint) VALUES(?,?,?,?,?,?,?,?)', id, lab, type, name, spec, 'Baik', b.bought, b.bought);
    return { id };
  });
}

async function addBooking(b) {
  if (!isDate(b.date)) throw bad('Tanggal tidak valid.');
  if (b.date < todayStr()) throw bad('Tanggal booking tidak boleh di masa lalu.');
  const from = +b.from, to = +b.to;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 8 || to > 17 || from >= to) throw bad('Jam booking harus antara 08.00 dan 17.00.');
  const purpose = str(b.purpose, 'Keperluan', 150), by = str(b.by, 'Nama pemesan', 80);
  return transaction(async (c) => {
    // kunci baris lab: booking untuk lab yang sama diproses satu per satu, jadi pengecekan bentrok aman
    if (typeof b.lab !== 'string' || !(await c.one('SELECT id FROM labs WHERE id=? FOR UPDATE', b.lab))) throw bad('Laboratorium tidak valid.');
    const clash = await c.one('SELECT purpose FROM bookings WHERE lab_id=? AND date=? AND hour_from < ? AND hour_to > ?', b.lab, b.date, to, from);
    if (clash) throw new HttpError(409, 'Jam yang dipilih bentrok dengan "' + clash.purpose + '".');
    const id = await nextId(c, 'BK', 'b');
    await c.run('INSERT INTO bookings(id,lab_id,date,hour_from,hour_to,purpose,booked_by) VALUES(?,?,?,?,?,?,?)', id, b.lab, b.date, from, to, purpose, by);
    return { id };
  });
}

async function addReport(b) {
  if (!SEVERITY[b.sev]) throw bad('Tingkat kerusakan tidak valid.');
  const title = str(b.title, 'Judul', 120), by = str(b.by, 'Pelapor', 80), desc = str(b.desc, 'Deskripsi', 1000, false) || title;
  return transaction(async (c) => {
    const d = await deviceOr404(c, b.dev);
    await c.one('SELECT id FROM devices WHERE id=? FOR UPDATE', d.id);
    const rid = await nextId(c, 'LP', 'r');
    const open = await c.one("SELECT id FROM tickets WHERE device_id=? AND status<>'Selesai' ORDER BY id LIMIT 1", d.id);
    let tid, merged = false;
    if (open) {
      tid = open.id; merged = true;
      await addHist(c, tid, 'Laporan tambahan ' + rid + ' dari ' + by + ': ' + title);
    } else {
      tid = await nextId(c, 'TK', 't');
      await c.run('INSERT INTO tickets(id,device_id,title,priority,status,tech,created) VALUES(?,?,?,?,?,?,?)', tid, d.id, title, SEVERITY[b.sev], 'Baru', '', todayStr());
      await addHist(c, tid, 'Tiket dibuat dari laporan ' + rid + ' oleh ' + by + '.');
      await c.run('UPDATE devices SET status=? WHERE id=?', b.sev === 'Ringan' ? 'Perlu Perawatan' : 'Rusak', d.id);
    }
    await c.run('INSERT INTO reports(id,device_id,severity,description,reported_by,date,ticket_id) VALUES(?,?,?,?,?,?,?)', rid, d.id, b.sev, desc, by, todayStr(), tid);
    return { id: rid, ticket: tid, merged };
  });
}

async function assignTicket(id, b) {
  return transaction(async (c) => {
    const t = await ticketOr404(c, id);
    if (t.status === 'Selesai') throw bad('Tiket sudah selesai.');
    const tech = await techOk(c, b.tech);
    await addHist(c, id, 'Ditugaskan ke ' + tech + '.');
    await c.run('UPDATE tickets SET tech=?, status=? WHERE id=?', tech, t.status === 'Baru' ? 'Ditugaskan' : t.status, id);
    return { id };
  });
}

async function startTicket(id) {
  return transaction(async (c) => {
    const t = await ticketOr404(c, id);
    if (t.status !== 'Ditugaskan') throw bad('Tiket harus ditugaskan ke teknisi sebelum dikerjakan.');
    await c.run("UPDATE tickets SET status='Dikerjakan' WHERE id=?", id);
    await c.run("UPDATE devices SET status='Dalam Perbaikan' WHERE id=?", t.device_id);
    await addHist(c, id, 'Pengerjaan dimulai oleh ' + t.tech + '.');
    return { id };
  });
}

async function finishTicket(id, b) {
  const note = str(b.note, 'Catatan penyelesaian', 1000);
  return transaction(async (c) => {
    const t = await ticketOr404(c, id);
    if (t.status !== 'Ditugaskan' && t.status !== 'Dikerjakan') throw bad('Tiket belum bisa diselesaikan dari status ' + t.status + '.');
    await c.run("UPDATE tickets SET status='Selesai' WHERE id=?", id);
    await c.run("UPDATE devices SET status='Baik', last_maint=? WHERE id=?", todayStr(), t.device_id);
    await c.run('INSERT INTO maintenance(id,device_id,date,type,tech,note) VALUES(?,?,?,?,?,?)', await nextId(c, 'PM', 'm'), t.device_id, todayStr(), 'Perbaikan', t.tech || '-', note + ' (tiket ' + id + ')');
    await addHist(c, id, 'Selesai: ' + note);
    return { id };
  });
}

async function addMaintenance(b) {
  if (!MTYPES.includes(b.type)) throw bad('Jenis perawatan tidak valid.');
  const note = str(b.note, 'Catatan', 1000);
  if (!isDate(b.date) || b.date > todayStr()) throw bad('Tanggal tidak valid.');
  return transaction(async (c) => {
    const d = await deviceOr404(c, b.dev);
    const tech = await techOk(c, b.tech);
    const id = await nextId(c, 'PM', 'm');
    await c.run('INSERT INTO maintenance(id,device_id,date,type,tech,note) VALUES(?,?,?,?,?,?)', id, d.id, b.date, b.type, tech, note);
    if (b.date > d.last_maint) await c.run('UPDATE devices SET last_maint=? WHERE id=?', b.date, d.id);
    if (d.status === 'Perlu Perawatan') await c.run("UPDATE devices SET status='Baik' WHERE id=?", d.id);
    return { id };
  });
}

/* ---------- router ---------- */
const routes = [
  ['GET', /^\/state$/, () => getState()],
  ['POST', /^\/devices$/, (m, b) => addDevice(b)],
  ['POST', /^\/bookings$/, (m, b) => addBooking(b)],
  ['DELETE', /^\/bookings\/([\w-]+)$/, async (m) => {
    const r = await pc().run('DELETE FROM bookings WHERE id=?', m[1]);
    if (!r.affectedRows) throw new HttpError(404, 'Booking tidak ditemukan.');
    return { ok: true };
  }],
  ['POST', /^\/reports$/, (m, b) => addReport(b)],
  ['POST', /^\/tickets\/([\w-]+)\/assign$/, (m, b) => assignTicket(m[1], b)],
  ['POST', /^\/tickets\/([\w-]+)\/start$/, (m) => startTicket(m[1])],
  ['POST', /^\/tickets\/([\w-]+)\/finish$/, (m, b) => finishTicket(m[1], b)],
  ['POST', /^\/maintenance$/, (m, b) => addMaintenance(b)],
  ['POST', /^\/reset$/, async () => { await seed(); return { ok: true }; }],
];

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 100000) { reject(new HttpError(413, 'Data terlalu besar.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(j && typeof j === 'object' ? j : {}); }
      catch (e) { reject(bad('Format JSON tidak valid.')); }
    });
    req.on('error', reject);
  });
}
const send = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
};

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Tidak ditemukan'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch (e) { res.writeHead(400); return res.end(); }
  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let p; try { p = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
    return serveStatic(req, res, p);
  }
  const sub = url.pathname.slice(4);
  try {
    for (const [method, re, fn] of routes) {
      const m = sub.match(re);
      if (m && req.method === method) {
        const body = method === 'GET' || method === 'DELETE' ? {} : await readBody(req);
        const out = await fn(m, body);
        return send(res, method === 'POST' && sub !== '/reset' && !/\/(assign|start|finish)$/.test(sub) ? 201 : 200, out);
      }
    }
    send(res, 404, { error: 'Endpoint tidak ditemukan.' });
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Terjadi kesalahan pada server.' });
  }
});

async function start() {
  await init();
  await seedIfEmpty();
  server.listen(PORT, HOST, () => console.log('SmartLab berjalan di http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT));
}
if (require.main === module) {
  start().catch((e) => { console.error('Gagal memulai SmartLab:', e.code || '', e.message); console.error('Periksa pengaturan DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME di file .env dan pastikan MySQL sedang berjalan.'); process.exit(1); });
}
module.exports = { server, start };
