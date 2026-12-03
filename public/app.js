(function(){
'use strict';
/* ---------- util ---------- */
var $ = function(s,r){return (r||document).querySelector(s)};
var esc = function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var pad = function(n){return n<10?'0'+n:''+n};
var ymd = function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var addDays = function(n){var d=new Date();d.setHours(12);d.setDate(d.getDate()+n);return ymd(d)};
var parse = function(s){var p=s.split('-');return new Date(+p[0],+p[1]-1,+p[2],12)};
var fmtDate = function(s){return parse(s).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})};
var fmtLong = function(s){return parse(s).toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})};
var daysAgo = function(s){return Math.round((parse(ymd(new Date()))-parse(s))/864e5)};
var today = function(){return ymd(new Date())};
var KEY='smartlab.v1';
var INTERVAL=90; // hari antar perawatan rutin

var LABS=[{id:'L1',name:'Lab Jaringan',room:'Gedung B · Ruang 201'},{id:'L2',name:'Lab Multimedia',room:'Gedung B · Ruang 202'},{id:'L3',name:'Lab Pemrograman',room:'Gedung C · Ruang 105'}];
var TECHS=['Budi Santoso','Rina Wulandari','Agus Prasetyo'];
var STATUSES=['Baik','Perlu Perawatan','Dalam Perbaikan','Rusak'];
var ST={'Baik':'good','Perlu Perawatan':'warn','Dalam Perbaikan':'info','Rusak':'crit'};
var STCOL={'Baik':'var(--good)','Perlu Perawatan':'var(--warn)','Dalam Perbaikan':'var(--info)','Rusak':'var(--crit)'};
var COLS=['Baru','Ditugaskan','Dikerjakan','Selesai'];
var TYPES={PC:'Komputer',PRJ:'Proyektor',SW:'Switch',PRN:'Printer'};
var SLOTS=[8,9,10,11,12,13,14,15,16];
var MTYPES=['Perawatan rutin','Pembersihan','Perbaikan','Penggantian komponen','Pembaruan perangkat lunak'];

var labName=function(id){var l=LABS.filter(function(x){return x.id===id})[0];return l?l.name:id};
var pill=function(st){return '<span class="pill '+(ST[st]||'neutral')+'"><i></i>'+esc(st)+'</span>'};

/* ---------- state & API ---------- */
var S={devices:[],bookings:[],reports:[],tickets:[],maint:[]};
var ui={view:'dashboard',inv:{q:'',lab:'',st:''},book:{lab:'L1',date:today(),from:null,to:null},mdev:'',repDev:''};
function api(method,path,body){
  return fetch('/api'+path,{method:method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
    .then(function(res){return res.json().catch(function(){return {}}).then(function(data){
      if(!res.ok)throw new Error(data.error||('Permintaan gagal ('+res.status+')'));
      return data;
    })});
}
function refresh(){return api('GET','/state').then(function(d){S=d;render()})}
/* kirim perubahan ke server, muat ulang data, tampilkan pesan; hasil null bila gagal */
function act(method,path,body,okMsg){
  return api(method,path,body).then(function(r){
    return refresh().then(function(){if(okMsg)toast(typeof okMsg==='function'?okMsg(r):okMsg);return r});
  }).catch(function(e){toast(e.message);return null});
}

/* ---------- helper domain ---------- */
var devById=function(id){return S.devices.filter(function(d){return d.id===id})[0]};
var devLabel=function(id){var d=devById(id);return d?id+' · '+d.name:id};
var openTickets=function(){return S.tickets.filter(function(t){return t.status!=='Selesai'})};
var dueDevices=function(){return S.devices.filter(function(d){return daysAgo(d.last)>=INTERVAL})};
function qr(text,size){
  try{
    var q=qrcode(0,'M');q.addData('SMARTLAB:'+text);q.make();
    var cell=Math.max(2,Math.floor(size/(q.getModuleCount()+2)));
    return '<div class="qr" role="img" aria-label="QR Code '+esc(text)+'">'+q.createSvgTag(cell,cell)+'</div>';
  }catch(e){return '<div class="qr mono" style="line-height:1.4;padding:14px">'+esc(text)+'</div>'}
}
function toast(msg){
  var r=$('#toastRoot');r.innerHTML='<div class="toast">'+esc(msg)+'</div>';
  clearTimeout(toast.t);toast.t=setTimeout(function(){r.innerHTML=''},2800);
}
function openModal(html){
  $('#modalRoot').innerHTML='<div class="scrim" data-act="scrim"><div class="modal" role="dialog" aria-modal="true">'+html+'</div></div>';
  var f=$('#modalRoot .modal input, #modalRoot .modal select, #modalRoot .modal textarea, #modalRoot .modal button');if(f)f.focus();
}
function closeModal(){$('#modalRoot').innerHTML=''}
var mhead=function(t,sub){return '<div class="modal-head"><div><h2>'+t+'</h2>'+(sub?'<div class="muted small">'+sub+'</div>':'')+'</div><button class="btn sm" data-act="close" type="button" aria-label="Tutup">Tutup</button></div>'};
function devOptions(sel){
  return LABS.map(function(l){
    return '<optgroup label="'+esc(l.name)+'">'+S.devices.filter(function(d){return d.lab===l.id}).map(function(d){return '<option value="'+esc(d.id)+'"'+(d.id===sel?' selected':'')+'>'+esc(d.id+' · '+d.name)+'</option>'}).join('')+'</optgroup>';
  }).join('');
}

/* ---------- VIEWS ---------- */
var NAV=[['dashboard','Dashboard'],['inventaris','Inventaris'],['booking','Booking Lab'],['laporan','Lapor Kerusakan'],['tiket','Tiket Perbaikan'],['pemeliharaan','Pemeliharaan']];
function renderNav(){
  var badge={tiket:openTickets().length,inventaris:S.devices.length};
  $('#nav').innerHTML=NAV.map(function(n){
    return '<a href="#'+n[0]+'"'+(ui.view===n[0]?' aria-current="page"':'')+'><span>'+n[1]+'</span>'+(badge[n[0]]!=null?'<span class="badge">'+badge[n[0]]+'</span>':'')+'</a>';
  }).join('');
}

function donut(counts,total){
  var r=40,c=2*Math.PI*r,off=0,segs='';
  STATUSES.forEach(function(s){
    var v=counts[s]||0;if(!v)return;
    var len=v/total*c;
    segs+='<circle cx="60" cy="60" r="'+r+'" fill="none" stroke="'+STCOL[s]+'" stroke-width="16" stroke-dasharray="'+len+' '+(c-len)+'" stroke-dashoffset="'+(-off)+'" transform="rotate(-90 60 60)"><title>'+s+': '+v+'</title></circle>';
    off+=len;
  });
  var pct=total?Math.round((counts['Baik']||0)/total*100):0;
  return '<svg width="150" height="150" viewBox="0 0 120 120" role="img" aria-label="Komposisi kondisi perangkat">'+segs+'<text x="60" y="58" text-anchor="middle" font-size="20" font-weight="600" font-family="IBM Plex Mono,monospace" fill="currentColor">'+pct+'%</text><text x="60" y="74" text-anchor="middle" font-size="9" fill="currentColor" opacity=".65">kondisi baik</text></svg>';
}

function vDashboard(){
  var total=S.devices.length, counts={};
  STATUSES.forEach(function(s){counts[s]=S.devices.filter(function(d){return d.status===s}).length});
  var open=openTickets(), due=dueDevices(), td=today();
  var bk=S.bookings.filter(function(b){return b.date===td});
  var upcoming=S.bookings.filter(function(b){return b.date>=td}).sort(function(a,b){return (a.date+pad(a.from)).localeCompare(b.date+pad(b.from))}).slice(0,5);
  var urgent=open.slice().sort(function(a,b){var o={Tinggi:0,Sedang:1,Rendah:2};return o[a.pri]-o[b.pri]}).slice(0,5);
  var recent=S.maint.slice().sort(function(a,b){return b.date.localeCompare(a.date)}).slice(0,5);
  var tiles='<div class="grid tiles">'
   +'<div class="tile"><div class="k">Total perangkat</div><div class="v">'+total+'</div><div class="n">di '+LABS.length+' laboratorium</div></div>'
   +'<div class="tile good"><div class="k">Kondisi baik</div><div class="v">'+counts['Baik']+'</div><div class="n">'+Math.round(counts['Baik']/total*100)+'% dari seluruh perangkat</div></div>'
   +'<div class="tile crit"><div class="k">Rusak</div><div class="v">'+counts['Rusak']+'</div><div class="n">'+counts['Dalam Perbaikan']+' sedang diperbaiki</div></div>'
   +'<div class="tile info"><div class="k">Tiket terbuka</div><div class="v">'+open.length+'</div><div class="n">'+open.filter(function(t){return t.pri==='Tinggi'}).length+' prioritas tinggi</div></div>'
   +'<div class="tile warn"><div class="k">Jatuh tempo perawatan</div><div class="v">'+due.length+'</div><div class="n">lebih dari '+INTERVAL+' hari</div></div>'
   +'<div class="tile"><div class="k">Booking hari ini</div><div class="v">'+bk.length+'</div><div class="n">sesi terjadwal</div></div></div>';
  var legend='<div class="legend">'+STATUSES.map(function(s){return '<div><span><span class="sw" style="background:'+STCOL[s]+'"></span>'+s+'</span><b class="mono">'+counts[s]+'</b></div>'}).join('')+'</div>';
  var bars='<div class="bars">'+LABS.map(function(l){
    var ds=S.devices.filter(function(d){return d.lab===l.id});
    return '<div class="bar-row"><div class="lbl"><span>'+esc(l.name)+'</span><span class="mono muted">'+ds.length+' unit</span></div><div class="bar">'+STATUSES.map(function(s){var n=ds.filter(function(d){return d.status===s}).length;return n?'<span style="width:'+(n/ds.length*100)+'%;background:'+STCOL[s]+'" title="'+s+': '+n+'"></span>':''}).join('')+'</div></div>';
  }).join('')+'</div>';
  function li(html,right){return '<div class="it"><div>'+html+'</div><div>'+right+'</div></div>'}
  return '<div class="page-head"><div><h1>Dashboard</h1><p class="sub">'+fmtLong(td)+'</p></div><div class="actions"><button class="btn" data-act="goto" data-v="laporan" type="button">Lapor kerusakan</button><button class="btn primary" data-act="goto" data-v="booking" type="button">Booking lab</button></div></div>'
   +tiles
   +'<div class="grid cols-2" style="margin-bottom:14px">'
   +'<section class="card"><h2>Kondisi perangkat</h2><div class="donut-wrap">'+donut(counts,total)+legend+'</div></section>'
   +'<section class="card"><h2>Kondisi per laboratorium</h2>'+bars+'</section></div>'
   +'<div class="grid cols-2">'
   +'<section class="card"><h2>Tiket perlu perhatian</h2><div class="list">'+(urgent.length?urgent.map(function(t){return li('<b>'+esc(t.title)+'</b><div class="small muted"><span class="mono">'+esc(t.dev)+'</span> · '+(t.tech?esc(t.tech):'belum ditugaskan')+'</div>','<span class="pill '+({Tinggi:'crit',Sedang:'warn',Rendah:'good'}[t.pri])+'">'+t.pri+'</span>')}).join(''):'<div class="empty">Tidak ada tiket terbuka.</div>')+'</div></section>'
   +'<section class="card"><h2>Jadwal lab mendatang</h2><div class="list">'+(upcoming.length?upcoming.map(function(b){return li('<b>'+esc(b.purpose)+'</b><div class="small muted">'+esc(labName(b.lab))+' · '+esc(b.by)+'</div>','<div class="mono small" style="text-align:right">'+(b.date===td?'Hari ini':fmtDate(b.date))+'<br>'+pad(b.from)+':00–'+pad(b.to)+':00</div>')}).join(''):'<div class="empty">Belum ada booking.</div>')+'</div></section>'
   +'<section class="card"><h2>Perangkat jatuh tempo perawatan</h2><div class="list">'+(due.length?due.slice(0,5).map(function(d){return li('<b>'+esc(d.name)+'</b><div class="small muted mono">'+esc(d.id)+' · '+esc(labName(d.lab))+'</div>','<span class="small muted">'+daysAgo(d.last)+' hari lalu</span>')}).join('')+(due.length>5?'<div class="small muted" style="padding-top:8px">dan '+(due.length-5)+' perangkat lain.</div>':''):'<div class="empty">Semua perangkat sudah dirawat.</div>')+'</div></section>'
   +'<section class="card"><h2>Riwayat pemeliharaan terbaru</h2><div class="list">'+(recent.length?recent.map(function(m){return li('<b>'+esc(m.type)+'</b><div class="small muted">'+esc(devLabel(m.dev))+' · '+esc(m.tech)+'</div>','<span class="small muted">'+fmtDate(m.date)+'</span>')}).join(''):'<div class="empty">Belum ada catatan.</div>')+'</div></section></div>';
}

/* Inventaris */
function invRows(){
  var q=ui.inv.q.trim().toLowerCase();
  var rows=S.devices.filter(function(d){
    return (!ui.inv.lab||d.lab===ui.inv.lab)&&(!ui.inv.st||d.status===ui.inv.st)&&(!q||(d.id+' '+d.name+' '+d.spec).toLowerCase().indexOf(q)>-1);
  });
  if(!rows.length)return '<tr><td colspan="6"><div class="empty">Tidak ada perangkat yang cocok dengan filter.</div></td></tr>';
  return rows.map(function(d){
    var age=daysAgo(d.last), due=age>=INTERVAL;
    return '<tr class="click" data-act="dev" data-id="'+esc(d.id)+'"><td class="mono"><b>'+esc(d.id)+'</b></td><td>'+esc(d.name)+'<div class="small muted">'+esc(d.spec)+'</div></td><td>'+esc(labName(d.lab))+'</td><td>'+pill(d.status)+'</td><td>'+fmtDate(d.last)+'<div class="small '+(due?'':'muted')+'" style="'+(due?'color:var(--warn);font-weight:600':'')+'">'+age+' hari lalu'+(due?' · jatuh tempo':'')+'</div></td><td><button class="btn sm" type="button" data-act="dev" data-id="'+esc(d.id)+'">Lihat QR</button></td></tr>';
  }).join('');
}
function vInventaris(){
  return '<div class="page-head"><div><h1>Inventaris Perangkat</h1><p class="sub">Setiap perangkat punya ID dan QR Code. Pindai atau ketik ID untuk membuka riwayatnya.</p></div><button class="btn primary" data-act="addDev" type="button">Tambah perangkat</button></div>'
   +'<div class="toolbar">'
   +'<input id="invQ" data-bind="invQ" type="search" placeholder="Cari ID, nama, spesifikasi" aria-label="Cari perangkat" value="'+esc(ui.inv.q)+'" style="flex:1;min-width:200px">'
   +'<select id="invLab" data-bind="invLab" aria-label="Filter lab"><option value="">Semua lab</option>'+LABS.map(function(l){return '<option value="'+l.id+'"'+(ui.inv.lab===l.id?' selected':'')+'>'+esc(l.name)+'</option>'}).join('')+'</select>'
   +'<select id="invSt" data-bind="invSt" aria-label="Filter kondisi"><option value="">Semua kondisi</option>'+STATUSES.map(function(s){return '<option'+(ui.inv.st===s?' selected':'')+'>'+s+'</option>'}).join('')+'</select>'
   +'<form data-form="scan" style="display:flex;gap:6px"><input id="scanId" placeholder="Pindai / ketik ID, mis. PC-L1-03" aria-label="Pindai ID perangkat" class="mono" style="width:230px"><button class="btn" type="submit">Buka</button></form></div>'
   +'<div class="tbl-wrap"><table><thead><tr><th>ID</th><th>Perangkat</th><th>Lab</th><th>Kondisi</th><th>Perawatan terakhir</th><th></th></tr></thead><tbody id="invBody">'+invRows()+'</tbody></table></div>';
}
function devModal(id){
  var d=devById(id);if(!d)return toast('Perangkat '+id+' tidak ditemukan.');
  var tks=S.tickets.filter(function(t){return t.dev===id}).sort(function(a,b){return b.created.localeCompare(a.created)});
  var ms=S.maint.filter(function(m){return m.dev===id}).sort(function(a,b){return b.date.localeCompare(a.date)});
  var ev=[];
  tks.forEach(function(t){ev.push({d:t.created,h:'Tiket '+t.id+' · '+esc(t.title),s:t.status+(t.tech?' · '+esc(t.tech):'')})});
  ms.forEach(function(m){ev.push({d:m.date,h:esc(m.type),s:esc(m.tech)+' · '+esc(m.note)})});
  ev.sort(function(a,b){return b.d.localeCompare(a.d)});
  openModal(mhead('<span class="mono">'+esc(d.id)+'</span> '+esc(d.name),esc(labName(d.lab))+' · '+esc(TYPES[d.type]||d.type))
   +'<div class="dev-top">'+qr(d.id,160)+'<dl class="kv"><dt>Kondisi</dt><dd>'+pill(d.status)+'</dd><dt>Spesifikasi</dt><dd>'+esc(d.spec)+'</dd><dt>Tanggal beli</dt><dd>'+fmtDate(d.bought)+'</dd><dt>Perawatan terakhir</dt><dd>'+fmtDate(d.last)+' ('+daysAgo(d.last)+' hari lalu)</dd><dt>Tiket terbuka</dt><dd>'+tks.filter(function(t){return t.status!=='Selesai'}).length+'</dd></dl></div>'
   +'<div class="actions" style="margin-bottom:16px"><button class="btn primary" data-act="reportFor" data-id="'+esc(d.id)+'" type="button">Lapor kerusakan</button><button class="btn" data-act="maintFor" data-id="'+esc(d.id)+'" type="button">Catat perawatan</button><button class="btn" data-act="copy" data-id="'+esc(d.id)+'" type="button">Salin ID</button></div>'
   +'<h2>Riwayat perangkat</h2>'+(ev.length?'<ul class="timeline">'+ev.map(function(e){return '<li><div class="d">'+fmtDate(e.d)+'</div><b>'+e.h+'</b><div class="small muted">'+e.s+'</div></li>'}).join('')+'</ul>':'<div class="empty">Belum ada riwayat.</div>'));
}
function addDevModal(){
  openModal(mhead('Tambah perangkat')+'<form class="form" data-form="addDev">'
   +'<div class="row"><label>Jenis<select id="nType" name="type">'+Object.keys(TYPES).map(function(k){return '<option value="'+k+'">'+TYPES[k]+'</option>'}).join('')+'</select></label><label>Laboratorium<select id="nLab" name="lab">'+LABS.map(function(l){return '<option value="'+l.id+'">'+esc(l.name)+'</option>'}).join('')+'</select></label></div>'
   +'<label>Nama perangkat<input id="nName" name="name" required placeholder="mis. Komputer 11"></label>'
   +'<label>Spesifikasi<input id="nSpec" name="spec" placeholder="mis. Core i5 · 16 GB · SSD 512 GB"></label>'
   +'<div class="row"><label>Tanggal beli<input id="nBought" name="bought" type="date" value="'+today()+'" required></label></div>'
   +'<div class="note">ID dan QR Code dibuat otomatis setelah disimpan.</div>'
   +'<div class="actions"><button class="btn primary" type="submit">Simpan perangkat</button></div></form>');
}

/* Booking */
function slotMap(lab,date){
  var m={};S.bookings.forEach(function(b){if(b.lab===lab&&b.date===date)for(var h=b.from;h<b.to;h++)m[h]=b});return m;
}
function vBooking(){
  var b=ui.book, map=slotMap(b.lab,b.date), td=today();
  var sel=(b.from!=null)?(pad(b.from)+':00–'+pad((b.to!=null?b.to:b.from)+1)+':00'):'';
  var slots=SLOTS.map(function(h){
    var bk=map[h], inSel=b.from!=null&&h>=b.from&&h<=(b.to!=null?b.to:b.from);
    return '<button type="button" class="slot'+(bk?' booked':'')+(inSel?' sel':'')+'" data-act="slot" data-h="'+h+'"'+(bk?' disabled':'')+'><span class="t">'+pad(h)+':00–'+pad(h+1)+':00</span><span class="s">'+(bk?esc(bk.purpose):'Tersedia')+'</span></button>';
  }).join('');
  var mine=S.bookings.filter(function(x){return x.date>=td}).sort(function(a,c){return (a.date+pad(a.from)).localeCompare(c.date+pad(c.from))});
  return '<div class="page-head"><div><h1>Booking Laboratorium</h1><p class="sub">Pilih lab dan tanggal, lalu klik jam mulai dan jam selesai.</p></div></div>'
   +'<div class="grid cols-2" style="margin-bottom:14px">'
   +'<section class="card"><div class="toolbar"><label>Laboratorium<select id="bLab" data-bind="bLab">'+LABS.map(function(l){return '<option value="'+l.id+'"'+(b.lab===l.id?' selected':'')+'>'+esc(l.name)+'</option>'}).join('')+'</select></label><label>Tanggal<input id="bDate" data-bind="bDate" type="date" min="'+td+'" value="'+b.date+'"></label></div>'
   +'<div class="small muted" style="margin-bottom:10px">'+esc(LABS.filter(function(l){return l.id===b.lab})[0].room)+' · '+S.devices.filter(function(d){return d.lab===b.lab&&d.type==='PC'&&d.status==='Baik'}).length+' PC siap pakai</div>'
   +'<div class="slots">'+slots+'</div></section>'
   +'<section class="card"><h2>Detail booking</h2><form class="form" data-form="book">'
   +'<div class="note" id="bSel">'+(sel?'Dipilih: '+fmtDate(b.date)+', '+sel:'Belum ada jam dipilih.')+'</div>'
   +'<label>Nama pemesan<input id="bBy" name="by" required placeholder="mis. Bu Laila"></label>'
   +'<label>Keperluan<input id="bPurpose" name="purpose" required placeholder="mis. Praktikum Basis Data"></label>'
   +'<div class="actions"><button class="btn primary" type="submit"'+(sel?'':' disabled')+'>Pesan lab</button><button class="btn" type="button" data-act="clearSlot">Hapus pilihan</button></div></form></section></div>'
   +'<h2>Semua jadwal mendatang</h2><div class="tbl-wrap"><table><thead><tr><th>Tanggal</th><th>Jam</th><th>Lab</th><th>Keperluan</th><th>Pemesan</th><th></th></tr></thead><tbody>'
   +(mine.length?mine.map(function(x){return '<tr><td>'+(x.date===td?'<b>Hari ini</b>':fmtDate(x.date))+'</td><td class="mono">'+pad(x.from)+':00–'+pad(x.to)+':00</td><td>'+esc(labName(x.lab))+'</td><td>'+esc(x.purpose)+'</td><td>'+esc(x.by)+'</td><td><button class="btn sm danger" type="button" data-act="cancelBook" data-id="'+x.id+'">Batalkan</button></td></tr>'}).join(''):'<tr><td colspan="6"><div class="empty">Belum ada jadwal.</div></td></tr>')
   +'</tbody></table></div>';
}

/* Laporan */
function vLaporan(){
  var reps=S.reports.slice().sort(function(a,b){return b.id.localeCompare(a.id)});
  return '<div class="page-head"><div><h1>Lapor Kerusakan</h1><p class="sub">Laporan otomatis membuat tiket perbaikan dan menandai perangkat.</p></div></div>'
   +'<div class="grid cols-2" style="margin-bottom:14px"><section class="card"><h2>Laporan baru</h2><form class="form" data-form="report">'
   +'<label>Perangkat<select id="rDev" name="dev">'+devOptions(ui.repDev)+'</select><span class="h">Atau pindai QR Code pada perangkat lalu ketik ID di kolom bawah.</span></label>'
   +'<label>ID dari QR (opsional)<input id="rScan" class="mono" placeholder="PC-L1-03" data-bind="rScan"></label>'
   +'<div class="row"><label>Tingkat kerusakan<select id="rSev" name="sev"><option>Ringan</option><option selected>Sedang</option><option>Berat</option></select></label><label>Pelapor<input id="rBy" name="by" required placeholder="Nama Anda"></label></div>'
   +'<label>Judul singkat<input id="rTitle" name="title" required placeholder="mis. Monitor tidak tampil"></label>'
   +'<label>Deskripsi<textarea id="rDesc" name="desc" placeholder="Apa yang terjadi, kapan mulai terjadi?"></textarea></label>'
   +'<div class="actions"><button class="btn primary" type="submit">Kirim laporan</button></div></form></section>'
   +'<section class="card"><h2>Prioritas tiket</h2><div class="list"><div class="it"><span>'+'<span class="pill crit">Tinggi</span>'+' Berat</span><span class="small muted">Perangkat ditandai Rusak</span></div><div class="it"><span><span class="pill warn">Sedang</span> Sedang</span><span class="small muted">Perangkat ditandai Rusak</span></div><div class="it"><span><span class="pill good">Rendah</span> Ringan</span><span class="small muted">Perangkat ditandai Perlu Perawatan</span></div></div><div class="note" style="margin-top:12px">Jika perangkat sudah punya tiket terbuka, laporan baru ditambahkan ke tiket tersebut.</div></section></div>'
   +'<h2>Laporan terbaru</h2><div class="tbl-wrap"><table><thead><tr><th>No.</th><th>Tanggal</th><th>Perangkat</th><th>Tingkat</th><th>Deskripsi</th><th>Tiket</th></tr></thead><tbody>'
   +(reps.length?reps.map(function(r){return '<tr><td class="mono">'+r.id+'</td><td>'+fmtDate(r.date)+'</td><td><a href="#" data-act="dev" data-id="'+esc(r.dev)+'" class="mono">'+esc(r.dev)+'</a></td><td>'+esc(r.sev)+'</td><td>'+esc(r.desc||'-')+'<div class="small muted">oleh '+esc(r.by)+'</div></td><td><a href="#" data-act="ticket" data-id="'+r.ticket+'" class="mono">'+r.ticket+'</a></td></tr>'}).join(''):'<tr><td colspan="6"><div class="empty">Belum ada laporan.</div></td></tr>')+'</tbody></table></div>';
}

/* Tiket */
function vTiket(){
  var load={};TECHS.forEach(function(t){load[t]=0});
  openTickets().forEach(function(t){if(t.tech)load[t.tech]=(load[t.tech]||0)+1});
  var tech='<div class="grid tiles" style="margin-bottom:14px">'+TECHS.map(function(t){return '<div class="tile"><div class="k">Teknisi</div><div style="font-weight:600">'+esc(t)+'</div><div class="n"><b class="mono">'+load[t]+'</b> tiket aktif</div></div>'}).join('')+'</div>';
  var cols=COLS.map(function(c){
    var ts=S.tickets.filter(function(t){return t.status===c}).sort(function(a,b){var o={Tinggi:0,Sedang:1,Rendah:2};return o[a.pri]-o[b.pri]||b.created.localeCompare(a.created)});
    if(c==='Selesai')ts=ts.slice(0,8);
    return '<div class="col"><h3><span>'+c+'</span><span class="mono muted">'+ts.length+'</span></h3>'+(ts.length?ts.map(function(t){
      return '<button type="button" class="tk p-'+t.pri+'" data-act="ticket" data-id="'+t.id+'"><span class="small mono muted">'+t.id+' · '+esc(t.dev)+'</span><b>'+esc(t.title)+'</b><span class="small muted">'+(t.tech?esc(t.tech):'Belum ada teknisi')+' · '+t.pri+'</span></button>';
    }).join(''):'<div class="small muted" style="padding:8px 2px">Kosong</div>')+'</div>';
  }).join('');
  return '<div class="page-head"><div><h1>Tiket Perbaikan</h1><p class="sub">Klik tiket untuk menugaskan teknisi dan memperbarui progres.</p></div></div>'+tech+'<div class="board">'+cols+'</div>';
}
function ticketModal(id){
  var t=S.tickets.filter(function(x){return x.id===id})[0];if(!t)return;
  var d=devById(t.dev);
  var act='';
  if(t.status==='Baru'||t.status==='Ditugaskan'){
    act+='<form class="form" data-form="assign" data-id="'+t.id+'"><div class="row"><label>Teknisi<select id="tTech" name="tech">'+TECHS.map(function(x){return '<option'+(t.tech===x?' selected':'')+'>'+esc(x)+'</option>'}).join('')+'</select></label></div><div class="actions"><button class="btn primary" type="submit">'+(t.status==='Baru'?'Tugaskan teknisi':'Ganti teknisi')+'</button>'+(t.status==='Ditugaskan'?'<button class="btn" type="button" data-act="start" data-id="'+t.id+'">Mulai dikerjakan</button>':'')+'</div></form>';
  }
  if(t.status==='Dikerjakan'||t.status==='Ditugaskan'){
    act+='<form class="form" data-form="finish" data-id="'+t.id+'" style="margin-top:14px"><label>Catatan penyelesaian<textarea id="tNote" name="note" required placeholder="Apa yang diperbaiki atau diganti?"></textarea></label><div class="actions"><button class="btn primary" type="submit">Tandai selesai</button></div></form>';
  }
  if(t.status==='Selesai')act='<div class="note">Tiket selesai. Perangkat sudah dikembalikan ke kondisi Baik dan tercatat di riwayat pemeliharaan.</div>';
  openModal(mhead('<span class="mono">'+t.id+'</span> '+esc(t.title),'<span class="mono">'+esc(t.dev)+'</span> · '+(d?esc(labName(d.lab)):''))
   +'<div class="actions" style="margin-bottom:14px"><span class="pill '+({Tinggi:'crit',Sedang:'warn',Rendah:'good'}[t.pri])+'">Prioritas '+t.pri+'</span><span class="pill info">'+t.status+'</span>'+(t.tech?'<span class="pill neutral">'+esc(t.tech)+'</span>':'')+'</div>'
   +act+'<h2 style="margin-top:18px">Pelacakan progres</h2><ul class="timeline">'+t.hist.slice().reverse().map(function(h){return '<li><div class="d">'+fmtDate(h.d)+'</div>'+esc(h.n)+'</li>'}).join('')+'</ul>');
}

/* Pemeliharaan */
function vPemeliharaan(){
  var rows=S.maint.filter(function(m){return !ui.mdev||m.dev===ui.mdev}).sort(function(a,b){return b.date.localeCompare(a.date)});
  return '<div class="page-head"><div><h1>Riwayat Pemeliharaan</h1><p class="sub">Catatan perawatan menjaga jadwal rutin tiap '+INTERVAL+' hari.</p></div><button class="btn primary" data-act="maintFor" data-id="" type="button">Catat perawatan</button></div>'
   +'<div class="toolbar"><label style="flex-direction:row;align-items:center;gap:8px">Perangkat<select id="mDev" data-bind="mDev"><option value="">Semua perangkat</option>'+devOptions(ui.mdev)+'</select></label><span class="muted small">'+rows.length+' catatan</span></div>'
   +'<div class="tbl-wrap"><table><thead><tr><th>Tanggal</th><th>Perangkat</th><th>Jenis</th><th>Teknisi</th><th>Catatan</th></tr></thead><tbody>'
   +(rows.length?rows.map(function(m){return '<tr><td>'+fmtDate(m.date)+'</td><td><a href="#" data-act="dev" data-id="'+esc(m.dev)+'" class="mono">'+esc(m.dev)+'</a></td><td>'+esc(m.type)+'</td><td>'+esc(m.tech)+'</td><td>'+esc(m.note)+'</td></tr>'}).join(''):'<tr><td colspan="5"><div class="empty">Belum ada catatan untuk perangkat ini.</div></td></tr>')+'</tbody></table></div>';
}
function maintModal(devId){
  openModal(mhead('Catat perawatan')+'<form class="form" data-form="maint">'
   +'<label>Perangkat<select id="mmDev" name="dev">'+devOptions(devId)+'</select></label>'
   +'<div class="row"><label>Jenis<select id="mmType" name="type">'+MTYPES.map(function(x){return '<option>'+x+'</option>'}).join('')+'</select></label><label>Teknisi<select id="mmTech" name="tech">'+TECHS.map(function(x){return '<option>'+esc(x)+'</option>'}).join('')+'</select></label><label>Tanggal<input id="mmDate" name="date" type="date" value="'+today()+'" max="'+today()+'" required></label></div>'
   +'<label>Catatan<textarea id="mmNote" name="note" required placeholder="Apa yang dikerjakan?"></textarea></label>'
   +'<div class="actions"><button class="btn primary" type="submit">Simpan catatan</button></div></form>');
}

/* ---------- render ---------- */
var VIEWS={dashboard:vDashboard,inventaris:vInventaris,booking:vBooking,laporan:vLaporan,tiket:vTiket,pemeliharaan:vPemeliharaan};
function render(){
  if(!VIEWS[ui.view])ui.view='dashboard';
  renderNav();
  $('#main').innerHTML=VIEWS[ui.view]();
}
function route(){
  var h=location.hash.replace('#','');
  ui.view=VIEWS[h]?h:'dashboard';
  render();window.scrollTo(0,0);
}
function go(v){if(location.hash==='#'+v){route()}else{location.hash=v}}

/* ---------- aksi ---------- */
document.addEventListener('click',function(e){
  var el=e.target.closest('[data-act]');if(!el)return;
  var a=el.dataset.act,id=el.dataset.id;
  if(el.tagName==='A')e.preventDefault();
  if(a==='scrim'){if(e.target===el)closeModal();return}
  if(a==='close')return closeModal();
  if(a==='goto')return go(el.dataset.v);
  if(a==='dev'){e.stopPropagation();return devModal(id)}
  if(a==='addDev')return addDevModal();
  if(a==='copy'){try{navigator.clipboard.writeText(id).then(function(){toast('ID '+id+' disalin.')},function(){toast('Salin gagal. ID: '+id)})}catch(x){toast('ID perangkat: '+id)}return}
  if(a==='reportFor'){ui.repDev=id;closeModal();return go('laporan')}
  if(a==='maintFor'){closeModal();return maintModal(id)}
  if(a==='ticket'){closeModal();return ticketModal(id)}
  if(a==='slot'){
    var h=+el.dataset.h,b=ui.book,map=slotMap(b.lab,b.date);
    if(b.from==null||b.to!=null&&b.to!==b.from||h<b.from){b.from=h;b.to=null}
    else{
      var ok=true;for(var i=b.from;i<=h;i++)if(map[i])ok=false;
      if(!ok){toast('Rentang jam melewati sesi yang sudah dipesan.');b.from=h;b.to=null}else b.to=h;
    }
    if(b.to==null)b.to=null;
    return render();
  }
  if(a==='clearSlot'){ui.book.from=ui.book.to=null;return render()}
  if(a==='cancelBook'){act('DELETE','/bookings/'+id,null,'Booking dibatalkan.');return}
  if(a==='start'){act('POST','/tickets/'+id+'/start',{},'Pengerjaan dimulai.').then(function(r){if(r)ticketModal(id)});return}
  if(a==='reload'){refresh().then(function(){toast('Data dimuat ulang.')}).catch(function(e){toast(e.message)});return}
  if(a==='reset'){return openModal(mhead('Reset data contoh')+'<p>Semua data di database akan dihapus dan diganti data contoh. Tindakan ini berlaku untuk semua pengguna dan tidak bisa dibatalkan.</p><div class="actions"><button class="btn danger" type="button" data-act="resetYes">Ya, reset data</button><button class="btn" type="button" data-act="close">Batal</button></div>')}
  if(a==='resetYes'){ui.book={lab:'L1',date:today(),from:null,to:null};ui.mdev='';ui.repDev='';closeModal();act('POST','/reset',{},'Data contoh dikembalikan.');return}
});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeModal()});

document.addEventListener('input',function(e){
  var k=e.target.dataset.bind;if(!k)return;
  if(k==='invQ'){ui.inv.q=e.target.value;$('#invBody').innerHTML=invRows()}
  if(k==='rScan'){var v=e.target.value.trim().toUpperCase();if(devById(v)){$('#rDev').value=v}}
});
document.addEventListener('change',function(e){
  var k=e.target.dataset.bind;if(!k)return;
  if(k==='invLab'){ui.inv.lab=e.target.value;$('#invBody').innerHTML=invRows()}
  if(k==='invSt'){ui.inv.st=e.target.value;$('#invBody').innerHTML=invRows()}
  if(k==='bLab'){ui.book.lab=e.target.value;ui.book.from=ui.book.to=null;render()}
  if(k==='bDate'){if(e.target.value){ui.book.date=e.target.value<today()?today():e.target.value;ui.book.from=ui.book.to=null;render()}}
  if(k==='mDev'){ui.mdev=e.target.value;render()}
});

document.addEventListener('submit',function(e){
  var f=e.target.closest('form[data-form]');if(!f)return;
  e.preventDefault();
  var type=f.dataset.form, fd=new FormData(f), v=function(k){return String(fd.get(k)||'').trim()};
  if(type==='scan'){
    var id=$('#scanId').value.trim().toUpperCase();if(!id)return;
    if(!devById(id))return toast('ID '+id+' tidak terdaftar.');
    return devModal(id);
  }
  if(type==='addDev'){
    act('POST','/devices',{type:v('type'),lab:v('lab'),name:v('name'),spec:v('spec'),bought:v('bought')},function(r){return 'Perangkat '+r.id+' ditambahkan.'}).then(function(r){
      if(!r)return;closeModal();ui.inv={q:'',lab:'',st:''};render();devModal(r.id);
    });return;
  }
  if(type==='book'){
    var b=ui.book;if(b.from==null)return;
    act('POST','/bookings',{lab:b.lab,date:b.date,from:b.from,to:(b.to!=null?b.to:b.from)+1,purpose:v('purpose'),by:v('by')},'Lab berhasil dipesan.').then(function(r){
      if(r){b.from=b.to=null;render()}
    });return;
  }
  if(type==='report'){
    act('POST','/reports',{dev:v('dev'),sev:v('sev'),title:v('title'),desc:v('desc'),by:v('by')},function(r){return r.merged?'Ditambahkan ke tiket '+r.ticket+'.':'Tiket '+r.ticket+' dibuat.'}).then(function(r){
      if(r){ui.repDev='';render()}
    });return;
  }
  if(type==='assign'){
    act('POST','/tickets/'+f.dataset.id+'/assign',{tech:v('tech')},'Teknisi ditugaskan.').then(function(r){if(r)ticketModal(f.dataset.id)});return;
  }
  if(type==='finish'){
    act('POST','/tickets/'+f.dataset.id+'/finish',{note:v('note')},'Tiket selesai dan riwayat tercatat.').then(function(r){if(r)ticketModal(f.dataset.id)});return;
  }
  if(type==='maint'){
    act('POST','/maintenance',{dev:v('dev'),type:v('type'),tech:v('tech'),date:v('date'),note:v('note')},'Catatan perawatan disimpan.').then(function(r){if(r)closeModal()});return;
  }
});

window.addEventListener('hashchange',route);
refresh().then(route).catch(function(e){
  $('#main').innerHTML='<div class="card"><h2>Tidak bisa terhubung ke server</h2><p class="muted">'+esc(e.message)+'</p><button class="btn primary" type="button" onclick="location.reload()">Coba lagi</button></div>';
  renderNav();
});
})();
