'use strict';
// Uji otomatis API SmartLab. Jalankan: npm test (memakai database sementara)
// Butuh MySQL yang berjalan. Memakai database terpisah (default smartlab_test) agar data asli aman.
const assert = require('node:assert/strict');
process.env.DB_NAME = process.env.TEST_DB_NAME || 'smartlab_test';
const { server } = require('./server');
const { init, seed, close } = Object.assign({}, require('./db'), require('./seed'));

const pad = (n) => String(n).padStart(2, '0');
const dstr = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

(async () => {
  await init();
  await seed(); // mulai dari data contoh yang bersih
  server.listen(0, '127.0.0.1', run);
})().catch((e) => { console.error('Tidak bisa menyiapkan database uji:', e.message); process.exit(1); });

async function run() {
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  let n = 0; const ok = (name) => console.log('  ok  ' + (++n) + ' ' + name);
  try {
    let r = await call('GET', '/api/state');
    assert.equal(r.status, 200); assert.equal(r.body.devices.length, 34); assert.ok(r.body.tickets.every((t) => Array.isArray(t.hist))); ok('state berisi data contoh');

    r = await call('POST', '/api/bookings', { lab: 'L2', date: dstr(3), from: 9, to: 11, purpose: 'Kuliah Desain', by: 'Bu Ani' });
    assert.equal(r.status, 201); const bid = r.body.id; ok('booking baru dibuat');
    r = await call('POST', '/api/bookings', { lab: 'L2', date: dstr(3), from: 10, to: 12, purpose: 'Bentrok', by: 'X' });
    assert.equal(r.status, 409); ok('booking bentrok ditolak (409)');
    r = await call('POST', '/api/bookings', { lab: 'L2', date: dstr(3), from: 11, to: 12, purpose: 'Sambungan', by: 'X' });
    assert.equal(r.status, 201); ok('booking berurutan diterima');
    r = await call('POST', '/api/bookings', { lab: 'L2', date: dstr(-1), from: 9, to: 10, purpose: 'Lampau', by: 'X' });
    assert.equal(r.status, 400); ok('booking tanggal lampau ditolak');
    r = await call('DELETE', '/api/bookings/' + bid); assert.equal(r.status, 200);
    r = await call('DELETE', '/api/bookings/' + bid); assert.equal(r.status, 404); ok('batalkan booking');

    r = await call('POST', '/api/devices', { type: 'PC', lab: 'L1', name: 'Komputer 11', spec: 'i5', bought: dstr(-5) });
    assert.equal(r.status, 201); assert.equal(r.body.id, 'PC-L1-11'); ok('tambah perangkat membuat ID otomatis');

    r = await call('POST', '/api/reports', { dev: 'PC-L1-11', sev: 'Berat', title: 'Tidak menyala', by: 'Dosen' });
    assert.equal(r.status, 201); const tid = r.body.ticket; assert.equal(r.body.merged, false);
    let st = (await call('GET', '/api/state')).body;
    assert.equal(st.devices.find((d) => d.id === 'PC-L1-11').status, 'Rusak');
    assert.equal(st.tickets.find((t) => t.id === tid).pri, 'Tinggi'); ok('laporan membuat tiket dan menandai Rusak');
    r = await call('POST', '/api/reports', { dev: 'PC-L1-11', sev: 'Ringan', title: 'Kipas berisik', by: 'Dosen' });
    assert.equal(r.body.merged, true); assert.equal(r.body.ticket, tid); ok('laporan kedua digabung ke tiket terbuka');

    r = await call('POST', '/api/tickets/' + tid + '/start', {}); assert.equal(r.status, 400); ok('tiket tanpa teknisi tidak bisa dimulai');
    r = await call('POST', '/api/tickets/' + tid + '/assign', { tech: 'Orang Asing' }); assert.equal(r.status, 400); ok('teknisi tak terdaftar ditolak');
    r = await call('POST', '/api/tickets/' + tid + '/assign', { tech: 'Budi Santoso' }); assert.equal(r.status, 200);
    r = await call('POST', '/api/tickets/' + tid + '/start', {}); assert.equal(r.status, 200);
    st = (await call('GET', '/api/state')).body;
    assert.equal(st.devices.find((d) => d.id === 'PC-L1-11').status, 'Dalam Perbaikan'); ok('tugaskan dan mulai kerjakan');
    r = await call('POST', '/api/tickets/' + tid + '/finish', {}); assert.equal(r.status, 400);
    r = await call('POST', '/api/tickets/' + tid + '/finish', { note: 'Ganti PSU' }); assert.equal(r.status, 200);
    st = (await call('GET', '/api/state')).body;
    const dev = st.devices.find((d) => d.id === 'PC-L1-11');
    assert.equal(dev.status, 'Baik'); assert.equal(dev.last, dstr(0));
    assert.ok(st.maint.some((m) => m.dev === 'PC-L1-11' && m.type === 'Perbaikan'));
    assert.equal(st.tickets.find((t) => t.id === tid).status, 'Selesai'); ok('selesai: perangkat Baik dan riwayat tercatat');
    r = await call('POST', '/api/tickets/' + tid + '/finish', { note: 'lagi' }); assert.equal(r.status, 400); ok('tiket selesai tidak bisa diselesaikan ulang');

    r = await call('POST', '/api/maintenance', { dev: 'PC-L1-01', type: 'Pembersihan', tech: 'Rina Wulandari', date: dstr(0), note: 'Bersih debu' });
    assert.equal(r.status, 201); ok('catat perawatan');
    r = await call('POST', '/api/maintenance', { dev: 'PC-L1-01', type: 'Hack', tech: 'Rina Wulandari', date: dstr(0), note: 'x' }); assert.equal(r.status, 400); ok('jenis perawatan tidak valid ditolak');

    r = await call('POST', '/api/devices', { type: "PC'; DROP TABLE devices;--", lab: 'L1', name: 'x', bought: dstr(-1) }); assert.equal(r.status, 400);
    r = await call('POST', '/api/reports', { dev: "x' OR '1'='1", sev: 'Berat', title: 't', by: 'b' }); assert.equal(r.status, 404); ok('input berbahaya ditolak');

    let h = await fetch(base + '/'); assert.equal(h.status, 200); assert.match(await h.text(), /SmartLab/);
    h = await fetch(base + '/%2e%2e/%2e%2e/etc/passwd'); assert.notEqual(h.status, 200);
    h = await fetch(base + '/app.js'); assert.equal(h.status, 200); ok('file statis dilayani, path traversal diblok');

    r = await call('POST', '/api/reset', {}); assert.equal(r.status, 200);
    st = (await call('GET', '/api/state')).body; assert.equal(st.devices.length, 34); ok('reset mengembalikan data contoh');
    console.log('\nSemua ' + n + ' uji lulus.');
    process.exitCode = 0;
  } catch (e) { console.error('\nGAGAL:', e.message); process.exitCode = 1; }
  server.close(); await close();
}
