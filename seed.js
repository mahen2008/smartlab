'use strict';
const { pc, transaction, nextId } = require('./db');

const pad = (n) => String(n).padStart(2, '0');
const addDays = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

const LABS = [
  ['L1', 'Lab Jaringan', 'Gedung B · Ruang 201'],
  ['L2', 'Lab Multimedia', 'Gedung B · Ruang 202'],
  ['L3', 'Lab Pemrograman', 'Gedung C · Ruang 105'],
];
const TECHS = ['Budi Santoso', 'Rina Wulandari', 'Agus Prasetyo'];

async function ensureMaster(c) {
  for (const l of LABS) await c.run('INSERT IGNORE INTO labs(id,name,room) VALUES(?,?,?)', ...l);
  for (const t of TECHS) await c.run('INSERT IGNORE INTO technicians(name) VALUES(?)', t);
}

async function seed() {
  await transaction(async (c) => {
    for (const t of ['ticket_history', 'reports', 'maintenance', 'tickets', 'bookings', 'devices', 'counters']) await c.run('DELETE FROM ' + t);
    await ensureMaster(c);

    const specs = ['Intel Core i5-12400 · 16 GB RAM · SSD 512 GB', 'Intel Core i5-12400 · 16 GB RAM · SSD 512 GB', 'Intel Core i7-12700 · 32 GB RAM · SSD 1 TB'];
    const devices = [];
    LABS.forEach((l, li) => {
      for (let i = 1; i <= 10; i++) {
        const idx = li * 10 + i;
        let st = 'Baik';
        if (idx % 11 === 3) st = 'Rusak'; else if (idx % 13 === 4) st = 'Dalam Perbaikan'; else if (idx % 7 === 5) st = 'Perlu Perawatan';
        devices.push({ id: 'PC-' + l[0] + '-' + pad(i), lab: l[0], type: 'PC', name: (li === 1 ? 'Workstation ' : 'Komputer ') + pad(i), spec: specs[li === 1 ? 2 : i % 2], status: st, bought: addDays(-(300 + idx * 11)), last: addDays(-(8 + (idx * 13) % 130)) });
      }
      devices.push({ id: 'PRJ-' + l[0] + '-01', lab: l[0], type: 'PRJ', name: 'Proyektor Epson', spec: '3600 lumen · HDMI/VGA', status: li === 2 ? 'Perlu Perawatan' : 'Baik', bought: addDays(-700), last: addDays(li === 2 ? -110 : -40) });
    });
    devices.push({ id: 'SW-L1-01', lab: 'L1', type: 'SW', name: 'Switch Managed 24 Port', spec: 'Gigabit · PoE', status: 'Baik', bought: addDays(-900), last: addDays(-60) });
    for (const d of devices) await c.run('INSERT INTO devices(id,lab_id,type,name,spec,status,bought,last_maint) VALUES(?,?,?,?,?,?,?,?)', d.id, d.lab, d.type, d.name, d.spec, d.status, d.bought, d.last);

    const hist = (tid, date, note) => c.run('INSERT INTO ticket_history(ticket_id,date,note) VALUES(?,?,?)', tid, date, note);
    let n = 0;
    for (const d of devices) {
      if (d.status !== 'Rusak' && d.status !== 'Dalam Perbaikan') continue;
      n++;
      const busy = d.status === 'Dalam Perbaikan';
      const tid = await nextId(c, 'TK', 't'), rid = await nextId(c, 'LP', 'r'), created = addDays(-(2 + n % 4)), tech = TECHS[n % 3];
      await c.run('INSERT INTO tickets(id,device_id,title,priority,status,tech,created) VALUES(?,?,?,?,?,?,?)', tid, d.id, busy ? 'Layar berkedip, restart sendiri' : 'Perangkat tidak menyala', busy ? 'Sedang' : 'Tinggi', busy ? 'Dikerjakan' : 'Baru', busy ? tech : '', created);
      await hist(tid, created, 'Tiket dibuat dari laporan kerusakan.');
      if (busy) { await hist(tid, addDays(-1), 'Ditugaskan ke ' + tech + '.'); await hist(tid, addDays(0), 'Pengerjaan dimulai.'); }
      await c.run('INSERT INTO reports(id,device_id,severity,description,reported_by,date,ticket_id) VALUES(?,?,?,?,?,?,?)', rid, d.id, busy ? 'Sedang' : 'Berat', busy ? 'Layar berkedip dan sering restart sendiri.' : 'Tidak mau menyala, tidak ada indikator daya.', 'Dosen praktikum', created, tid);
    }

    const insM = async (dev, date, type, tech, note) => c.run('INSERT INTO maintenance(id,device_id,date,type,tech,note) VALUES(?,?,?,?,?,?)', await nextId(c, 'PM', 'm'), dev, date, type, tech, note);
    const mt = [['Perawatan rutin', 'Pembersihan debu dan cek kipas.'], ['Pembaruan perangkat lunak', 'Update Windows dan antivirus.'], ['Penggantian komponen', 'Ganti SSD lama dengan SSD baru.'], ['Pembersihan', 'Pembersihan keyboard dan mouse.']];
    for (const [i, d] of devices.slice(0, 14).entries()) await insM(d.id, d.last, mt[i % 4][0], TECHS[i % 3], mt[i % 4][1]);
    await insM('PC-L1-02', addDays(-150), 'Perawatan rutin', TECHS[0], 'Penggantian thermal paste prosesor.');

    const bookings = [['L1', 0, 9, 11, 'Praktikum Jaringan Komputer', 'Dr. Hendra'], ['L1', 0, 13, 15, 'Ujian Tengah Semester', 'Bu Siti'], ['L2', 0, 10, 12, 'Editing Video', 'Pak Dimas'], ['L3', 1, 8, 10, 'Pemrograman Web', 'Bu Laila'], ['L3', 1, 13, 16, 'Workshop Python', 'Pak Rudi'], ['L1', 2, 8, 11, 'Praktikum Cisco', 'Dr. Hendra']];
    for (const b of bookings) await c.run('INSERT INTO bookings(id,lab_id,date,hour_from,hour_to,purpose,booked_by) VALUES(?,?,?,?,?,?,?)', await nextId(c, 'BK', 'b'), b[0], addDays(b[1]), b[2], b[3], b[4], b[5]);
  });
}

async function seedIfEmpty() {
  await transaction(ensureMaster);
  const r = await pc().one('SELECT COUNT(*) AS c FROM devices');
  if (Number(r.c) === 0) await seed();
}

module.exports = { seed, seedIfEmpty, TECHS };
