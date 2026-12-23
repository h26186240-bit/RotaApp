const LS_KEY = 'rotaizmir_temiz_v1';
let state = JSON.parse(localStorage.getItem(LS_KEY) || 'null') || {
  haritaMod: 'vektor',
  mapboxToken: '',
  dukkan: { lat: 38.3925, lng: 27.1145, ad: 'Dükkan Merkezi' },
  duraklar: [],
  bolgeler: JSON.parse(JSON.stringify(window.IZMIR_DATA.ilceler))
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});

let map = null, markers = [], dukkanMarker = null, gpsMarker = null, canliGps = null, dinliyor = false, recog = null;
function kaydet() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
function bildirim(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(window._tTmr); window._tTmr = setTimeout(() => t.style.display = 'none', 2600);
}

function stilOlustur(mod) {
  
  if (mod === "uydu") return { version: 8, sources: { u: { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 18 }, e: { type: "raster", tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 18 } }, layers: [{ id: "ul", type: "raster", source: "u" }, { id: "el", type: "raster", source: "e" }] };
  if (mod === "mapbox" && state.mapboxToken) return "https://api.mapbox.com/styles/v1/mapbox/navigation-night-v1?access_token=" + state.mapboxToken;
  return { version: 8, sources: { v: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19 } }, layers: [{ id: "vl", type: "raster", source: "v" }] };
}
function dairePoligon(lng, lat, km) {
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i * 10) * Math.PI / 180;
    const dLat = (km / 111.32) * Math.sin(a);
    const dLng = (km / (111.32 * Math.cos(lat * Math.PI / 180))) * Math.cos(a);
    pts.push([lng + dLng, lat + dLat]);
  }
  return [pts];
}

function haritaKatmanlariYukle() {
  const cv = document.querySelector("#map canvas");
  if (cv) cv.style.filter = (state.haritaMod === "mapbox" && !state.mapboxToken) ? "invert(90%) hue-rotate(180deg) brightness(95%)" : "none";
  if (!map) return;
  const pasifFeatures = state.bolgeler.filter(b => !b.aktif).map(b => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: dairePoligon(b.lng, b.lat, b.yaricapKm || 6) },
    properties: { ad: b.ad }
  }));
  if (!map.getSource('pasif-bolge')) {
    map.addSource('pasif-bolge', { type: 'geojson', data: { type: 'FeatureCollection', features: pasifFeatures } });
    map.addLayer({ id: 'pasif-fill', type: 'fill', source: 'pasif-bolge', paint: { 'fill-color': '#02040a', 'fill-opacity': 0.72 } });
    map.addLayer({ id: 'pasif-line', type: 'line', source: 'pasif-bolge', paint: { 'line-color': '#334155', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
  } else {
    map.getSource('pasif-bolge').setData({ type: 'FeatureCollection', features: pasifFeatures });
  }

  const coords = state.duraklar.length ? [[state.dukkan.lng, state.dukkan.lat], ...state.duraklar.map(d => [d.lng, d.lat])] : [];
  const geoRota = { type: 'Feature', geometry: { type: 'LineString', coordinates: coords } };
  if (!map.getSource('rota-src')) {
    map.addSource('rota-src', { type: 'geojson', data: geoRota });
    map.addLayer({ id: 'rota-glow', type: 'line', source: 'rota-src', paint: { 'line-color': '#22c55e', 'line-width': 8, 'line-opacity': 0.3 } });
    map.addLayer({ id: 'rota-line', type: 'line', source: 'rota-src', paint: { 'line-color': '#4ade80', 'line-width': 4 } });
  } else {
    map.getSource('rota-src').setData(geoRota);
  }
  pinleriCiz();
}

function haritaBaslat() {
  map = new maplibregl.Map({
    container: 'map',
    style: stilOlustur(state.haritaMod),
    center: [state.dukkan.lng, state.dukkan.lat],
    zoom: 14.5,
    pitch: 45,
    maxZoom: 21
  });
  map.on('style.load', haritaKatmanlariYukle);
  map.on('contextmenu', e => {
    state.dukkan = { lat: +e.lngLat.lat.toFixed(6), lng: +e.lngLat.lng.toFixed(6), ad: 'Seçilen Dükkan' };
    kaydet(); haritaKatmanlariYukle(); bildirim('📍 Dükkan merkezi güncellendi');
  });
}

function haritaModDegis(mod) {
  if (false) {
    sekmeAc('ayar');
    bildirim('Önce Ayarlar sekmesinden ücretsiz Mapbox anahtarı girin');
    return;
  }
  state.haritaMod = mod; kaydet();
  document.querySelectorAll('.mod-btn').forEach(b => b.classList.remove('aktif'));
  document.getElementById('mod-' + mod)?.classList.add('aktif');
  map.setStyle(stilOlustur(mod)); document.getElementById("map").style.filter = (mod === "mapbox" && !state.mapboxToken) ? "invert(1) hue-rotate(180deg) brightness(0.88) contrast(1.35)" : "none";
}

let egim3d = true, yonKilidi = false, rotaAktif = false, tamEkran = false, cekmeceKucuk = false;
function egimToggle() {
  egim3d = !egim3d;
  map.easeTo({ pitch: egim3d ? 48 : 0, duration: 400 });
  const b = document.getElementById('btn-egim');
  b.textContent = egim3d ? '📐 Kuşbakışı' : '🏢 3D Eğim';
  b.classList.toggle('aktif', egim3d);
}
function yonKilidiToggle() {
  yonKilidi = !yonKilidi;
  if (!yonKilidi) map.easeTo({ bearing: 0, duration: 400 });
  document.getElementById('btn-yon').classList.toggle('aktif', yonKilidi);
  bildirim(yonKilidi ? '🧭 Sürüş yönü kilidi açık' : '🧭 Kuzey yönü serbest');
}
function haritaOdakla() {
  const hedef = canliGps || state.dukkan;
  map.flyTo({ center: [hedef.lng, hedef.lat], zoom: 16, pitch: egim3d ? 48 : 0 });
}
function tamEkranToggle() {
  tamEkran = !tamEkran;
  document.getElementById('alt-panel').style.display = tamEkran ? 'none' : 'flex';
  document.getElementById('harita-alani').classList.toggle('tam', tamEkran);
  document.getElementById('btn-tamekran').textContent = tamEkran ? '🗗 Küçült' : '⛶ Tam Ekran';
  setTimeout(() => map && map.resize(), 260);
}
function cekmeceToggle() {
  cekmeceKucuk = !cekmeceKucuk;
  document.getElementById('alt-panel').classList.toggle('kucuk', cekmeceKucuk);
  document.getElementById('btn-cekmece').textContent = cekmeceKucuk ? '⌃ Aç' : '⌄ Küçült';
  setTimeout(() => map && map.resize(), 260);
}
function rotaBaslaToggle() {
  rotaAktif = !rotaAktif;
  const b = document.getElementById('btn-basla');
  b.textContent = rotaAktif ? '⏸ Durdur' : '🚀 Başla';
  b.style.background = rotaAktif ? 'linear-gradient(135deg,#dc2626,#ef4444)' : 'linear-gradient(135deg,#16a34a,#22c55e)';
  b.style.color = rotaAktif ? '#fff' : '#000';
  if (rotaAktif && state.duraklar.length) {
    cekmeceKucuk = true;
    document.getElementById('alt-panel').classList.add('kucuk');
    document.getElementById('btn-cekmece').textContent = '⌃ Aç';
    setTimeout(() => map && map.resize(), 260);
    haritaOdakla();
    bildirim('🚀 Rota takibi başladı!');
  }
}
function kuryeGpsCiz() {
  if (!map || !canliGps) return;
  if (!gpsMarker) {
    const el = document.createElement('div');
    el.innerHTML = '🛵';
    el.style.cssText = 'width:32px;height:32px;border-radius:50%;background:#2563eb;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:17px;box-shadow:0 0 14px #38bdf8';
    gpsMarker = new maplibregl.Marker({ element: el }).setLngLat([canliGps.lng, canliGps.lat]).addTo(map);
  } else {
    gpsMarker.setLngLat([canliGps.lng, canliGps.lat]);
  }
  if (rotaAktif) {
    const opt = { center: [canliGps.lng, canliGps.lat], duration: 500 };
    if (yonKilidi && typeof canliGps.heading === 'number' && !isNaN(canliGps.heading)) opt.bearing = canliGps.heading;
    map.easeTo(opt);
  }
}

function pinleriCiz() {
  if (!map) return;
  markers.forEach(m => m.remove()); markers = [];
  if (dukkanMarker) dukkanMarker.remove();
  const dEl = document.createElement('div');
  dEl.innerHTML = '🏰'; dEl.style.fontSize = '28px'; dEl.style.cssText = 'font-size:24px;filter:drop-shadow(0 2px 6px #000)';
  dukkanMarker = new maplibregl.Marker({ element: dEl }).setLngLat([state.dukkan.lng, state.dukkan.lat]).addTo(map);
  state.duraklar.forEach((d, idx) => {
    const el = document.createElement('div');
    el.textContent = idx + 1;
    el.style.cssText = `width:28px;height:28px;border-radius:50%;background:${idx===0?'#22c55e':'#f59e0b'};color:#000;font-weight:900;font-size:13px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.8)`;
    markers.push(new maplibregl.Marker({ element: el }).setLngLat([d.lng, d.lat]).addTo(map));
  });
  arayuzGuncelle();
}

function dukkanMerkezGps() {
  if (!navigator.geolocation) return bildirim('GPS desteklenmiyor');
  bildirim('📍 Konum alınıyor...');
  navigator.geolocation.getCurrentPosition(p => {
    state.dukkan = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), ad: 'Dükkan Merkezi (GPS)' };
    kaydet(); map.flyTo({ center: [state.dukkan.lng, state.dukkan.lat], zoom: 14.5 });
    haritaKatmanlariYukle(); bildirim('✅ Dükkan merkezi güncellendi');
  }, () => bildirim('Konum izni alınamadı'));
}

function sesliDinleToggle() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return bildirim('Tarayıcı sesli girişi desteklemiyor');
  const btn = document.getElementById('btn-mik');
  if (dinliyor && recog) { recog.stop(); return; }
  recog = new SR(); recog.lang = 'tr-TR'; recog.interimResults = false;
  recog.onstart = () => { dinliyor = true; btn.classList.add('dinliyor'); };
  recog.onend = () => { dinliyor = false; btn.classList.remove('dinliyor'); };
  recog.onresult = e => {
    const txt = e.results[0][0].transcript;
    document.getElementById('inp-adres').value = txt;
    bildirim('🎙️ Algılandı: ' + txt);
  };
  recog.start();
}

function trSayiCevir(s) {
  const b = {bir:1,iki:2,üç:3,uc:3,dört:4,dort:4,beş:5,bes:5,altı:6,alti:6,yedi:7,sekiz:8,dokuz:9};
  const o = {on:10,yirmi:20,otuz:30,kırk:40,kirk:40,elli:50,altmış:60,altmis:60,yetmiş:70,yetmis:70,seksen:80,doksan:90};
  return s.replace(/\b(yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\s+(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x, y) => String(o[x.toLowerCase()] + b[y.toLowerCase()]))
          .replace(/\b(on|yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\b/gi, (_, x) => String(o[x.toLowerCase()]))
          .replace(/\b(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x) => String(b[x.toLowerCase()]));
}

function sokakKapiAyir(ham) {
  let t = trSayiCevir(ham.trim()).replace(/numara|no[:\.]?|bina|kapı|kapi/gi, ' No:');
  let bulunanMah = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasif = b.pasifMahalleler || [];
    for (const m of b.mahalleler) {
      if (!pasif.includes(m) && t.toLowerCase().includes(m.toLowerCase())) {
        bulunanMah = m;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk|cadde|cd)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]) : '';
  const sokM = t.match(/(\d+(?:\/\d+)?)\s*(?:sokak|sk)?/i);
  const sokak = sokM ? `${sokM[1]} Sokak` : t.replace(/No:.*/i, '').trim();
  const tam = [bulunanMah ? bulunanMah + ' Mah.' : '', sokak, kapi ? 'No:' + kapi : ''].filter(Boolean).join(' ');
  return { sokak, kapi, mahalle: bulunanMah, tam };
}

async function adresKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  let yakinIlce = aktifler[0]?.ad || 'Karabağlar', minD = 999999;
  aktifler.forEach(b => {
    const d = Math.hypot(b.lat - state.dukkan.lat, b.lng - state.dukkan.lng);
    if (d < minD) { minD = d; yakinIlce = b.ad; }
  });
  const bolgeEk = parca.mahalle ? `${parca.mahalle}, ${yakinIlce}` : yakinIlce;
  const sorgular = [];
  if (parca.kapi) sorgular.push({ q: `${parca.sokak} ${parca.kapi}, ${bolgeEk}, İzmir`, tip: 'Kapı No' });
  sorgular.push({ q: `${parca.sokak}, ${bolgeEk}, İzmir`, tip: 'Sokak Merkezi' });
  const uPh = "https://photon." + "komoot." + "io/api/";
  for (const s of sorgular) {
    try {
      const r = await fetch(`${uPh}?q=${encodeURIComponent(s.q)}&lat=${state.dukkan.lat}&lon=${state.dukkan.lng}&limit=1`);
      const d = await r.json();
      const feat = d.features?.[0];
      if (feat) { const [lng, lat] = feat.geometry.coordinates; return { lat, lng, tip: s.tip, ilce: bolgeEk }; }
    } catch (e) {}
  }
  return { lat: state.dukkan.lat + (Math.random()-0.5)*0.008, lng: state.dukkan.lng + (Math.random()-0.5)*0.008, tip: 'Yakın Bölge', ilce: bolgeEk };
}

async function adresOnayla() {
  const inp = document.getElementById('inp-adres');
  const ham = inp.value.trim();
  if (!ham) return bildirim('Önce sokak ve kapı numarası girin');
  const parca = sokakKapiAyir(ham);
  bildirim('🔍 Sokak aranıyor...');
  const kon = await adresKoordinatBul(parca);
  state.duraklar.push({ id: Date.now(), adres: parca.tam, lat: kon.lat, lng: kon.lng, tip: kon.tip, ilce: kon.ilce });
  inp.value = ''; kaydet(); haritaKatmanlariYukle();
  map.flyTo({ center: [kon.lng, kon.lat], zoom: 15 });
  bildirim(`✅ Eklendi: ${parca.tam} (${kon.tip})`);
}

function mesafeKm(a, b) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1-x));
}

function akilliSirala() {
  if (state.duraklar.length < 2) return bildirim('Sıralamak için en az 2 paket ekleyin');
  let kalan = [...state.duraklar], sirali = [], mevcut = canliGps || state.dukkan;
  while (kalan.length) {
    kalan.sort((a, b) => mesafeKm(mevcut, a) - mesafeKm(mevcut, b));
    const sec = kalan.shift(); sirali.push(sec); mevcut = sec;
  }
  state.duraklar = sirali; kaydet(); haritaKatmanlariYukle();
  bildirim('⚡ En kısa rota sırasına dizildi!');
}
function durakSil(id) { state.duraklar = state.duraklar.filter(d => d.id !== id); kaydet(); haritaKatmanlariYukle(); }
function tumunuTemizle() { state.duraklar = []; kaydet(); haritaKatmanlariYukle(); bildirim('Liste temizlendi'); }
function siradakiTeslim() { if (!state.duraklar.length) return; state.duraklar.shift(); kaydet(); haritaKatmanlariYukle(); bildirim('✅ Teslim edildi, sıradaki durağa geçildi'); }
function googleNavAc() { const d = state.duraklar[0]; if (d) window.open(`https://www.google.com/maps/{d.lat},${d.lng}`, '_blank'); }

function arayuzGuncelle() {
  document.getElementById('paket-say').textContent = state.duraklar.length;
  const sk = document.getElementById('siradaki-kart');
  if (state.duraklar.length) {
    sk.style.display = 'flex';
    document.getElementById('sk-baslik').textContent = `SIRADAKİ DURAK #1 (${state.duraklar[0].tip})`;
    document.getElementById('sk-adres').textContent = state.duraklar[0].adres;
  } else sk.style.display = 'none';
  document.getElementById('durak-listesi').innerHTML = state.duraklar.map((d, i) => `
    <div class="durak-item">
      <div class="sira-rozet">${i+1}</div>
      <div style="flex:1;min-width:0">
        <div style="font-weight:900;font-size:13px">${d.adres}</div>
        <div style="font-size:11px;color:#94a3b8">${d.ilce} • ${d.tip} • ${mesafeKm(state.dukkan, d).toFixed(1)} km</div>
      </div>
      <button onclick="durakSil(${d.id})" style="background:#7f1d1d;color:#fecaca;border:none;border-radius:7px;padding:6px 8px;font-weight:900;font-size:11px">Sil</button>
    </div>`).join('') || '<div style="text-align:center;color:#64748b;padding:24px;font-size:13px">Mikrofona basıp sokak ve kapı no söyleyin</div>';
}

function sekmeAc(ad) {
  ['rota','bolge','ayar'].forEach(s => {
    document.getElementById('icerik-'+s).style.display = s===ad ? 'block' : 'none';
    document.getElementById('tab-'+s).classList.toggle('aktif', s===ad);
  });
  if (ad === 'bolge') bolgeCiz();
  if (ad === 'ayar') ayarCiz();
}

let acikIlceIdx = 0;
function bolgeCiz() {
  const ara = (document.getElementById('ilce-ara')?.value || '').toLowerCase();
  document.getElementById('icerik-bolge').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px">
      <input id="ilce-ara" value="${ara}" oninput="bolgeCiz()" placeholder="🔍 İlçe ara..." style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px;color:#fff;font-size:12px" />
      <div style="display:flex;gap:4px">
        <input id="yeni-ilce-ad" placeholder="Yeni ilçe/il..." style="flex:1;min-width:0;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px;color:#fff;font-size:12px" />
        <button onclick="yeniBolgeEkle()" style="background:#f59e0b;color:#000;border:none;border-radius:8px;padding:0 10px;font-weight:900;font-size:12px">+</button>
      </div>
    </div>
    ${state.bolgeler.map((b, idx) => {
      if (ara && !b.ad.toLowerCase().includes(ara)) return '';
      if (!b.pasifMahalleler) b.pasifMahalleler = [];
      const aktifMahSay = b.mahalleler.filter(m => !b.pasifMahalleler.includes(m)).length;
      const acik = acikIlceIdx === idx;
      return `<div style="background:#1e293b;border:1px solid ${b.aktif?'#22c55e':'#334155'};border-radius:10px;padding:8px 10px;margin-bottom:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <div onclick="acikIlceIdx = (${acik} ? -1 : ${idx}); bolgeCiz()" style="flex:1;cursor:pointer">
            <span style="font-weight:900;font-size:13px">${acik?'▼':'▶'} ${b.ad}</span>
            <span style="font-size:11px;color:#94a3b8;margin-left:4px">(${aktifMahSay}/${b.mahalleler.length} Mah.)</span>
          </div>
          <button onclick="bolgeToggle(${idx})" style="background:${b.aktif?'#16a34a':'#334155'};color:#fff;border:none;border-radius:7px;padding:5px 10px;font-weight:900;font-size:11px">${b.aktif?'AKTİF':'PASİF (Karanlık)'}</button>
        </div>
        ${acik ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #334155">
          <div style="display:flex;gap:5px;margin-bottom:8px">
            <input id="mah-inp-${idx}" placeholder="${b.ad} için yeni mahalle ekle..." style="flex:1;background:#0f172a;border:1px solid #334155;border-radius:6px;padding:6px 8px;color:#fff;font-size:11px" />
            <button onclick="mahalleEkle(${idx})" style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-weight:800;font-size:11px">+ Ekle</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;max-height:170px;overflow-y:auto">
            ${b.mahalleler.map(m => {
              const kapali = b.pasifMahalleler.includes(m);
              return `<button onclick="mahalleToggle(${idx}, '${m.replace(/'/g,"\\'")}')" style="background:${kapali?'#0f172a':'#064e3b'};color:${kapali?'#64748b':'#6ee7b7'};border:1px solid ${kapali?'#334155':'#10b981'};border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;text-decoration:${kapali?'line-through':'none'}">${kapali?'✕':'✓'} ${m}</button>`;
            }).join('')}
          </div>
        </div>` : ''}
      </div>`;
    }).join('')}`;
}

function bolgeToggle(idx) { state.bolgeler[idx].aktif = !state.bolgeler[idx].aktif; kaydet(); haritaKatmanlariYukle(); bolgeCiz(); }
function mahalleToggle(idx, mah) {
  const b = state.bolgeler[idx];
  if (!b.pasifMahalleler) b.pasifMahalleler = [];
  if (b.pasifMahalleler.includes(mah)) b.pasifMahalleler = b.pasifMahalleler.filter(x => x !== mah);
  else b.pasifMahalleler.push(mah);
  kaydet(); bolgeCiz();
}
function mahalleEkle(idx) { const v = document.getElementById('mah-inp-'+idx).value.trim(); if(!v)return; state.bolgeler[idx].mahalleler.unshift(v); kaydet(); bolgeCiz(); bildirim(v + ' eklendi'); }
function yeniBolgeEkle() {
  const ad = document.getElementById('yeni-ilce-ad').value.trim(); if(!ad)return;
  state.bolgeler.unshift({ id: 'b_'+Date.now(), ad, aktif: true, lat: state.dukkan.lat, lng: state.dukkan.lng, yaricapKm: 6, mahalleler: [], pasifMahalleler: [] });
  acikIlceIdx = 0; kaydet(); haritaKatmanlariYukle(); bolgeCiz(); bildirim(ad + ' eklendi');
}

function ayarCiz() {
  document.getElementById('icerik-ayar').innerHTML = `
    <div style="background:#1e293b;border-radius:10px;padding:10px;margin-bottom:8px">
      <div style="font-weight:900;font-size:13px;color:#fbbf24;margin-bottom:6px">📍 Aktif Dükkan Merkezi</div>
      <div style="font-size:12px;color:#cbd5e1;margin-bottom:8px">Enlem: ${state.dukkan.lat} • Boylam: ${state.dukkan.lng}<br><small style="color:#94a3b8">(Haritada noktaya basılı tutarak da dükkan seçebilirsiniz)</small></div>
      <button onclick="dukkanMerkezGps()" style="width:100%;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:9px;font-weight:900;font-size:12px">📍 Şu Anki GPS Konumumu Dükkan Yap</button>
    </div>
    <div style="background:#1e293b;border-radius:10px;padding:10px">
      <div style="font-weight:900;font-size:13px;color:#fbbf24;margin-bottom:6px">🗺️ Mapbox 3D Pro Anahtarı (İsteğe Bağlı)</div>
      <input id="inp-mb-token" value="${state.mapboxToken||''}" placeholder="pk.eyJ1..." style="width:100%;background:#0f172a;border:1px solid #334155;border-radius:8px;padding:8px;color:#fff;font-size:12px;margin-bottom:8px" />
      <button onclick="state.mapboxToken=document.getElementById('inp-mb-token').value.trim();kaydet();bildirim('Anahtar kaydedildi')" style="width:100%;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:9px;font-weight:900;font-size:12px">💾 Kaydet</button>
    </div>`;
}

window.addEventListener('DOMContentLoaded', () => {
  haritaBaslat();
  if (navigator.geolocation) navigator.geolocation.watchPosition(p => { canliGps = { lat: p.coords.latitude, lng: p.coords.longitude, heading: p.coords.heading }; kuryeGpsCiz(); }, ()=>{}, { enableHighAccuracy: true });
});

if (typeof arayuzGuncelle === 'function') arayuzGuncelle();

function ayarCiz() {
  document.getElementById("icerik-ayar").innerHTML = `
    <div style="background:#0b1120;border:1.5px solid #334155;border-radius:14px;padding:12px">
      <div style="font-size:12px;font-weight:900;color:#f87171;margin-bottom:10px">📍 DÜKKAN KONUM</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
        <input id="ayar-lat" type="number" step="any" value="${state.dukkan.lat}" style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:9px;padding:10px;color:#fff;font-size:13px;font-weight:800;outline:none" />
        <input id="ayar-lng" type="number" step="any" value="${state.dukkan.lng}" style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:9px;padding:10px;color:#fff;font-size:13px;font-weight:800;outline:none" />
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button onclick="ayarGpsAl()" style="background:#1d4ed8;color:#fff;border:none;border-radius:9px;padding:11px;font-weight:900;font-size:13px">📡 GPS Al</button>
        <button onclick="ayarKonumKaydet()" style="background:#16a34a;color:#fff;border:none;border-radius:9px;padding:11px;font-weight:900;font-size:13px">💾 Kaydet</button>
      </div>
    </div>`;
}
function ayarGpsAl() {
  navigator.geolocation.getCurrentPosition(p => {
    document.getElementById("ayar-lat").value = p.coords.latitude.toFixed(6);
    document.getElementById("ayar-lng").value = p.coords.longitude.toFixed(6);
    bildirim("📍 GPS alındı, Kaydet butonuna basın");
  }, () => bildirim("GPS alınamadı"), { enableHighAccuracy: true });
}
function ayarKonumKaydet() {
  const a = parseFloat(document.getElementById("ayar-lat").value);
  const b = parseFloat(document.getElementById("ayar-lng").value);
  if (!isNaN(a) && !isNaN(b)) {
    state.dukkan = { lat: +a.toFixed(6), lng: +b.toFixed(6), ad: "Dükkan Merkezi" };
    kaydet(); haritaKatmanlariYukle(); haritaOdakla();
    bildirim("✅ Dükkan konumu kaydedildi");
  }
}

let onizlemeSonuc = null, onizlemeTimer = null, aramaToken = 0;
function normTr(s) { return (s || '').toLocaleLowerCase('tr-TR').replace(/i̇/g, 'i').trim(); }
function mesafeVeYon(lat2, lng2) {
  const lat1 = state.dukkan.lat, lng1 = state.dukkan.lng, R = 6371;
  const r1 = lat1 * Math.PI / 180, r2 = lat2 * Math.PI / 180;
  const dLat = (lat2 - lat1) * Math.PI / 180, dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(r1)*Math.cos(r2)*Math.sin(dLng/2)**2;
  const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(dLng) * Math.cos(r2);
  const x = Math.cos(r1)*Math.sin(r2) - Math.sin(r1)*Math.cos(r2)*Math.cos(dLng);
  const aci = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  const yonler = ["Kuzey", "Kuzey-Doğu", "Doğu", "Güney-Doğu", "Güney", "Güney-Batı", "Batı", "Kuzey-Batı"];
  return { km, yon: yonler[Math.floor((aci + 22.5) / 45) % 8] };
}
function trSayiCevir(s) {
  const b = {bir:1,iki:2,üç:3,uc:3,dört:4,dort:4,beş:5,bes:5,altı:6,alti:6,yedi:7,sekiz:8,dokuz:9};
  const o = {on:10,yirmi:20,otuz:30,kırk:40,kirk:40,elli:50,altmış:60,altmis:60,yetmiş:70,yetmis:70,seksen:80,doksan:90};
  return s.replace(/\b(yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\s+(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x, y) => String(o[normTr(x)] + b[normTr(y)]))
          .replace(/\b(on|yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\b/gi, (_, x) => String(o[normTr(x)]))
          .replace(/\b(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x) => String(b[normTr(x)]));
}
function adresAnalizEt(ham) {
  let t = trSayiCevir(ham.trim());
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  t = t.replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk\.?|cadde|cd\.?)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]).toUpperCase() : '';
  const sokM = t.match(/(\d+(?:\/\d+)?)\s*(?:sokak|sk\.?)?/i);
  const sokak = sokM ? sokM[1] + '. Sokak' : t.replace(/No:.*/i, '').trim();
  if (!sokak) return { hata: 'Sokak ve bina no yazın...' };
  return { sokak, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? sokak + ' No:' + kapi : sokak };
}
function koordinatBolgeIciMi(lat, lng, dispName) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return false;
  const dNorm = normTr(dispName);
  for (const p of state.bolgeler.filter(b => !b.aktif)) { if (dNorm.includes(normTr(p.ad))) return false; }
  for (const a of aktifler) {
    if (dNorm.includes(normTr(a.ad))) return true;
    if (Math.hypot(lat - a.lat, lng - a.lng) < 0.075) return true;
  }
  return false;
}
async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const hedefIlceler = parca.ilce ? aktifler.filter(b => b.ad === parca.ilce) : aktifler;
  const sokakNoSade = parca.sokak.replace(/\.?\s*sokak/i, '').trim();
  const sokakArama = sokakNoSade + ' Sokak';
  const streetQuery = parca.kapi ? parca.kapi + ' ' + sokakArama : sokakArama;
  const uNom = "https://nominatim." + "openstreetmap." + "org/search?";
  for (const ilceObj of hedefIlceler) {
    const postaKodu = (parca.mahalle && ilceObj.postaKodlari) ? (ilceObj.postaKodlari[parca.mahalle] || '') : '';
    const params = new URLSearchParams({ format: 'json', country: 'Turkey', city: 'İzmir', county: ilceObj.ad, street: streetQuery, limit: '5', addressdetails: '1' });
    if (postaKodu) params.set('postalcode', postaKodu);
    try {
      const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (Array.isArray(list) && list.length) {
        const uygun = list.find(item => { const lat = parseFloat(item.lat), lng = parseFloat(item.lon); const road = normTr(item.address?.road || item.display_name || ''); return road.includes(normTr(sokakNoSade)) && koordinatBolgeIciMi(lat, lng, item.display_name); }) || list.find(item => koordinatBolgeIciMi(parseFloat(item.lat), parseFloat(item.lon), item.display_name));
        if (uygun) {
          const lat = parseFloat(uygun.lat), lng = parseFloat(uygun.lon);
          const mahBulunan = parca.mahalle || uygun.address?.suburb || uygun.address?.neighbourhood || '';
          if (mahBulunan && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          return { lat, lng, ilce: ilceObj.ad, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }
  const uPh = "https://photon." + "komoot." + "io/api/";
  for (const ilceObj of hedefIlceler) {
    const q = [sokakArama, parca.kapi, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(' ');
    try {
      const r = await fetch(uPh + '?q=' + encodeURIComponent(q) + '&lat=' + ilceObj.lat + '&lon=' + ilceObj.lng + '&limit=5');
      const d = await r.json();
      for (const feat of (d.features || [])) {
        const [lng, lat] = feat.geometry.coordinates;
        const p = feat.properties || {};
        const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
        if (normTr(tamMetin).includes(normTr(sokakNoSade)) && koordinatBolgeIciMi(lat, lng, tamMetin)) {
          const mahBulunan = parca.mahalle || p.district || '';
          if (mahBulunan && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          return { lat, lng, ilce: ilceObj.ad, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }
  return { hata: '⛔ Bölge Dışı veya sokak bulunamadı' };
}
function onizlemeGuncelle(metin, tip) {
  const bar = document.getElementById('canli-onizleme'); if (!bar) return;
  bar.textContent = metin;
  bar.style.color = tip === 'ok' ? '#38bdf8' : (tip === 'hata' ? '#fca5a5' : '#94a3b8');
  bar.style.borderColor = tip === 'ok' ? '#0284c7' : (tip === 'hata' ? '#dc2626' : '#1e293b');
  bar.style.background = tip === 'ok' ? '#082f49' : (tip === 'hata' ? '#450a0a' : '#090d16');
}
async function canliAdresKontrol(aninda) {
  const ham = (document.getElementById('inp-adres')?.value || '').trim();
  onizlemeSonuc = null;
  if (!ham) { onizlemeGuncelle('📌 Sokak ve bina no yazın...', 'bekle'); return null; }
  const analiz = adresAnalizEt(ham);
  if (analiz.hata) { onizlemeGuncelle(analiz.hata, 'hata'); return null; }
  const token = ++aramaToken;
  onizlemeGuncelle('🔍 Aranıyor: ' + analiz.sadeBaslik + '...', 'bekle');
  const res = await noktaAtisiKoordinatBul(analiz);
  if (token !== aramaToken) return null;
  if (res.hata) { onizlemeGuncelle(res.hata, 'hata'); return null; }
  const { km, yon } = mesafeVeYon(res.lat, res.lng);
  const mahEtiket = res.mahalle ? res.mahalle + ' (' + analiz.sadeBaslik + ')' : analiz.sadeBaslik;
  onizlemeSonuc = { baslik: analiz.sadeBaslik, mahalle: res.mahalle || analiz.mahalle || '', ilce: res.ilce || '', lat: res.lat, lng: res.lng, yon, km };
  onizlemeGuncelle('✅ (' + mahEtiket + ') • ' + yon + ' (' + km.toFixed(2) + ' km)', 'ok');
  if (map && !aninda) map.flyTo({ center: [res.lng, res.lat], zoom: 16.5, pitch: 48 });
  return onizlemeSonuc;
}
function adresInputTetikle() { clearTimeout(onizlemeTimer); onizlemeTimer = setTimeout(() => canliAdresKontrol(false), 500); }
async function adresOnayla() {
  const inp = document.getElementById('inp-adres');
  if (!inp.value.trim()) return bildirim('Sokak ve bina no yazın');
  let kayit = onizlemeSonuc || await canliAdresKontrol(true);
  if (!kayit) return bildirim('Geçerli ve bölge içi bir sokak girin');
  state.duraklar.push({ id: Date.now(), ...kayit });
  const siraNo = state.duraklar.length;
  inp.value = ''; onizlemeSonuc = null;
  onizlemeGuncelle('📌 Yeni sokak ve bina no girebilirsiniz', 'bekle');
  kaydet(); haritaKatmanlariYukle(); listeCiz();
  map.flyTo({ center: [kayit.lng, kayit.lat], zoom: 17, pitch: 48 });
  bildirim('✅ ' + siraNo + '. Rota eklendi: ' + kayit.baslik);
}
function akilliSirala() {
  if (state.duraklar.length < 2) return bildirim('Sıralamak için en az 2 rota olmalı');
  const kalan = [...state.duraklar], sirali = [];
  let konum = canliGps || state.dukkan;
  while (kalan.length) {
    let enYakinIdx = 0, enKisa = Infinity;
    for (let i = 0; i < kalan.length; i++) {
      const d = Math.hypot(konum.lat - kalan[i].lat, konum.lng - kalan[i].lng);
      if (d < enKisa) { enKisa = d; enYakinIdx = i; }
    }
    const secilen = kalan.splice(enYakinIdx, 1)[0];
    sirali.push(secilen); konum = secilen;
  }
  state.duraklar = sirali; kaydet(); haritaKatmanlariYukle(); listeCiz();
  bildirim('⚡ En kısa kurye rotası oluşturuldu!');
}
function googleNavKoord(lat, lng) { window.open('https://google.com' + lat + ',' + lng + '&travelmode=driving', '_blank'); }
function googleNavAc() { if (state.duraklar.length) googleNavKoord(state.duraklar[0].lat, state.duraklar[0].lng); }
function listeCiz() {
  document.getElementById('paket-say').textContent = state.duraklar.length;
  const sk = document.getElementById('siradaki-kart');
  if (state.duraklar.length) {
    sk.style.display = 'flex';
    document.getElementById('sk-baslik').textContent = '1. ROTA (SIRADAKİ)';
    document.getElementById('sk-adres').textContent = state.duraklar[0].baslik + (state.duraklar[0].mahalle ? ' (' + state.duraklar[0].mahalle + ')' : '');
  } else sk.style.display = 'none';
  const el = document.getElementById('durak-listesi');
  if (!state.duraklar.length) { el.innerHTML = '<div style="text-align:center;color:#64748b;font-size:12px;padding:18px">Henüz rota kutusu yok. Sokak ve bina no yazıp <b>Onayla</b> butonuna basın.</div>'; return; }
  el.innerHTML = state.duraklar.map((d, idx) => `
    <div class="durak-item" style="border-left:4px solid ${idx===0?'#22c55e':'#f59e0b'}">
      <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1" onclick="map.flyTo({center:[${d.lng},${d.lat}],zoom:17})">
        <div style="background:${idx===0?'#16a34a':'#d97706'};color:#fff;font-weight:900;font-size:11px;padding:5px 8px;border-radius:8px;flex-shrink:0">${idx + 1}. Rota</div>
        <div style="min-width:0">
          <div style="font-weight:900;font-size:14px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${d.baslik}</div>
          <div style="font-size:11px;color:#38bdf8;font-weight:700">${[d.mahalle, d.ilce, d.yon ? d.yon + ' (' + (d.km||0).toFixed(2) + ' km)' : ''].filter(Boolean).join(' • ')}</div>
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0">
        <button onclick="googleNavKoord(${d.lat},${d.lng})" style="background:#2563eb;color:#fff;border:none;border-radius:8px;padding:7px 9px;font-weight:900;font-size:11px;cursor:pointer">🧭 Harita</button>
        <button onclick="state.duraklar.splice(${idx},1);kaydet();haritaKatmanlariYukle();listeCiz()" style="background:#0f172a;color:#f87171;border:1px solid #7f1d1d;border-radius:8px;padding:7px 8px;font-weight:900;font-size:11px;cursor:pointer">✕</button>
      </div>
    </div>`).join('');
}
function basKonusBaslat(e) {
  if (e) e.preventDefault();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return bildirim('Ses tanıma desteklenmiyor');
  if (dinliyor) return;
  recog = new SR(); recog.lang = 'tr-TR'; recog.interimResults = true;
  recog.onresult = ev => { let m = ''; for (let i = 0; i < ev.results.length; i++) m += ev.results[i].transcript; const inp = document.getElementById('inp-adres'); if (inp) inp.value = m; adresInputTetikle(); };
  recog.onend = () => { dinliyor = false; document.getElementById('btn-mik')?.classList.remove('dinliyor'); canliAdresKontrol(false); };
  recog.onerror = () => { dinliyor = false; document.getElementById('btn-mik')?.classList.remove('dinliyor'); bildirim('Mikrofon izni gerekli'); };
  try { dinliyor = true; document.getElementById('btn-mik')?.classList.add('dinliyor'); recog.start(); } catch (err) { dinliyor = false; }
}
function basKonusBitir(e) { if (e) e.preventDefault(); if (recog && dinliyor) { try { recog.stop(); } catch (err) {} } }
document.getElementById('inp-adres')?.addEventListener('input', adresInputTetikle);
listeCiz();

const gizleStil = document.createElement('style');
gizleStil.textContent = '#siradaki-kart { display: none !important; }';
document.head.appendChild(gizleStil);

function googleNavKoord(lat, lng) {
  const url = 'https://google.com' + lat + ',' + lng + '&travelmode=driving';
  window.open(url, '_blank');
}
function googleNavAc() {
  if (state.duraklar.length) googleNavKoord(state.duraklar[0].lat, state.duraklar[0].lng);
}
listeCiz();

function googleNavKoord(lat, lng) {
  window.open('https://google.com' + lat + ',' + lng + '&travelmode=driving', '_blank');
}
function listeCiz() {
  document.getElementById('paket-say').textContent = state.duraklar.length;
  const sk = document.getElementById('siradaki-kart');
  if (sk) sk.style.display = 'none';
  const el = document.getElementById('durak-listesi');
  if (!state.duraklar.length) {
    el.innerHTML = '<div style="text-align:center;color:#64748b;font-size:12px;padding:18px">Henüz rota kutusu yok. Sokak ve bina no yazıp <b>Onayla</b> butonuna basın.</div>';
    return;
  }
  el.innerHTML = state.duraklar.map((d, idx) => `
    <div class="durak-item" style="border-left:4px solid ${idx===0?'#22c55e':'#f59e0b'}">
      <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1" onclick="map.flyTo({center:[${d.lng},${d.lat}],zoom:17})">
        <div style="background:${idx===0?'#16a34a':'#d97706'};color:#fff;font-weight:900;font-size:11px;padding:5px 8px;border-radius:8px;flex-shrink:0">${idx + 1}. Rota</div>
        <div style="min-width:0">
          <div style="font-weight:900;font-size:14px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${d.baslik || d.adres || ''}</div>
          <div style="font-size:11px;color:#38bdf8;font-weight:700">${[d.mahalle, d.ilce, d.yon ? d.yon + ' (' + (d.km||0).toFixed(2) + ' km)' : ''].filter(Boolean).join(' • ')}</div>
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0">
        <button onclick="googleNavKoord(${d.lat},${d.lng})" style="background:#2563eb;color:#fff;border:none;border-radius:8px;padding:7px 9px;font-weight:900;font-size:11px;cursor:pointer">🧭 Harita</button>
        <button onclick="state.duraklar.splice(${idx},1);kaydet();haritaKatmanlariYukle();listeCiz()" style="background:#0f172a;color:#f87171;border:1px solid #7f1d1d;border-radius:8px;padding:7px 8px;font-weight:900;font-size:11px;cursor:pointer">✕</button>
      </div>
    </div>`).join('');
}
listeCiz();

function googleNavAcIdx(idx) {
  const d = state.duraklar[idx];
  if (!d) return;
  const tamAdres = [d.baslik, d.mahalle, d.ilce, 'İzmir'].filter(Boolean).join(', ');
  const q = encodeURIComponent(tamAdres || (d.lat + ',' + d.lng));
  window.open('https://google.com' + q, '_blank');
}
function googleNavKoord(lat, lng) {
  window.open('https://google.com' + lat + ',' + lng, '_blank');
}
function listeCiz() {
  document.getElementById('paket-say').textContent = state.duraklar.length;
  const sk = document.getElementById('siradaki-kart');
  if (sk) sk.style.display = 'none';
  const el = document.getElementById('durak-listesi');
  if (!state.duraklar.length) {
    el.innerHTML = '<div style="text-align:center;color:#64748b;font-size:12px;padding:18px">Henüz rota kutusu yok. Sokak ve bina no yazıp <b>Onayla</b> butonuna basın.</div>';
    return;
  }
  el.innerHTML = state.duraklar.map((d, idx) => `
    <div class="durak-item" style="border-left:4px solid ${idx===0?'#22c55e':'#f59e0b'}">
      <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1" onclick="map.flyTo({center:[${d.lng},${d.lat}],zoom:17})">
        <div style="background:${idx===0?'#16a34a':'#d97706'};color:#fff;font-weight:900;font-size:11px;padding:5px 8px;border-radius:8px;flex-shrink:0">${idx + 1}. Rota</div>
        <div style="min-width:0">
          <div style="font-weight:900;font-size:14px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${d.baslik || ''}</div>
          <div style="font-size:11px;color:#38bdf8;font-weight:700">${[d.mahalle, d.ilce, d.yon ? d.yon + ' (' + (d.km||0).toFixed(2) + ' km)' : ''].filter(Boolean).join(' • ')}</div>
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0">
        <button onclick="googleNavAcIdx(${idx})" style="background:#2563eb;color:#fff;border:none;border-radius:8px;padding:7px 9px;font-weight:900;font-size:11px;cursor:pointer">🧭 Harita</button>
        <button onclick="state.duraklar.splice(${idx},1);kaydet();haritaKatmanlariYukle();listeCiz()" style="background:#0f172a;color:#f87171;border:1px solid #7f1d1d;border-radius:8px;padding:7px 8px;font-weight:900;font-size:11px;cursor:pointer">✕</button>
      </div>
    </div>`).join('');
}
listeCiz();

function trSayiCevir(s) {
  let metin = (s || '')
    .replace(/\s+(?:taksim|bölü|bolu|slash)\s+/gi, '/')
    .replace(/(\d+)\s+(?:taksim|bölü|bolu)\s+(\d+)/gi, '$1/$2');
  const b = {bir:1,iki:2,üç:3,uc:3,dört:4,dort:4,beş:5,bes:5,altı:6,alti:6,yedi:7,sekiz:8,dokuz:9};
  const o = {on:10,yirmi:20,otuz:30,kırk:40,kirk:40,elli:50,altmış:60,altmis:60,yetmiş:70,yetmis:70,seksen:80,doksan:90};
  return metin
    .replace(/\b(yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\s+(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x, y) => String(o[normTr(x)] + b[normTr(y)]))
    .replace(/\b(on|yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\b/gi, (_, x) => String(o[normTr(x)]))
    .replace(/\b(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\b/gi, (_, x) => String(b[normTr(x)]));
}

function sokakTamEslesirMi(yolAdi, arananSokakNo) {
  const yol = normTr(yolAdi);
  const no = normTr(arananSokakNo);
  if (no.includes('/')) {
    return yol.includes(no);
  }
  const re = new RegExp('(^|\\s)' + no + '(\\s|\\.|sokak|sk|$)', 'i');
  return re.test(yol) && !yol.includes(no + '/');
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const hedefIlceler = parca.ilce ? aktifler.filter(b => b.ad === parca.ilce) : aktifler;
  const sokakNoSade = parca.sokak.replace(/\.?\s*sokak/i, '').trim();
  const sokakArama = sokakNoSade + ' Sokak';
  const streetQuery = parca.kapi ? parca.kapi + ' ' + sokakArama : sokakArama;
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';

  for (const ilceObj of hedefIlceler) {
    const postaKodu = (parca.mahalle && ilceObj.postaKodlari) ? (ilceObj.postaKodlari[parca.mahalle] || '') : '';
    const params = new URLSearchParams({ format: 'json', country: 'Turkey', city: 'İzmir', county: ilceObj.ad, street: streetQuery, limit: '10', addressdetails: '1' });
    if (postaKodu) params.set('postalcode', postaKodu);
    try {
      const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (Array.isArray(list) && list.length) {
        const uygun = list.find(item => {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          return sokakTamEslesirMi(road, sokakNoSade) && koordinatBolgeIciMi(lat, lng, item.display_name);
        });
        if (uygun) {
          const lat = parseFloat(uygun.lat), lng = parseFloat(uygun.lon);
          const mahBulunan = parca.mahalle || uygun.address?.suburb || uygun.address?.neighbourhood || '';
          if (mahBulunan && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          return { lat, lng, ilce: ilceObj.ad, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }

  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';
  for (const ilceObj of hedefIlceler) {
    const q = [sokakArama, parca.kapi, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(' ');
    try {
      const r = await fetch(uPh + '?q=' + encodeURIComponent(q) + '&lat=' + ilceObj.lat + '&lon=' + ilceObj.lng + '&limit=10');
      const d = await r.json();
      for (const feat of (d.features || [])) {
        const [lng, lat] = feat.geometry.coordinates;
        const p = feat.properties || {};
        const yol = p.street || p.name || '';
        const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
        if (sokakTamEslesirMi(yol, sokakNoSade) && koordinatBolgeIciMi(lat, lng, tamMetin)) {
          const mahBulunan = parca.mahalle || p.district || '';
          if (mahBulunan && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          return { lat, lng, ilce: ilceObj.ad, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }
  return { hata: '⛔ Bölge Dışı veya ' + sokakArama + ' bulunamadı' };
}

function googleNavAcIdx(idx) {
  const d = state.duraklar[idx];
  if (!d) return;
  const tamAdres = [d.baslik, d.mahalle, d.ilce, 'İzmir'].filter(Boolean).join(', ');
  const q = encodeURIComponent(tamAdres || (d.lat + ',' + d.lng));
  const base = 'https://www.' + 'google.' + 'com/maps/search/?api=1&query=';
  window.open(base + q, '_blank');
}

function adresAnalizEt(ham) {
  let t = trSayiCevir(ham.trim()).replace(/\s*\/\s*/g, '/');
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  t = t.replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk\.?|cadde|cd\.?)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]).toUpperCase() : '';
  const sokM = t.match(/(\d+(?:\/\d+)?)\s*(?:sokak|sk\.?)?/i);
  const sokak = sokM ? sokM[1] + '. Sokak' : t.replace(/No:.*/i, '').trim();
  if (!sokak) return { hata: 'Sokak ve bina no yazın...' };
  return { sokak, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? sokak + ' No:' + kapi : sokak };
}

function sokakTamEslesirMi(yolAdi, arananSokakNo) {
  const yol = normTr(yolAdi).replace(/\s*\/\s*/g, '/');
  const no = normTr(arananSokakNo).replace(/\s*\/\s*/g, '/');
  if (no.includes('/')) {
    const reTaksim = new RegExp('(^|[^0-9/])' + no.replace('/', '\\/') + '([^0-9/]|$)', 'i');
    return reTaksim.test(yol);
  }
  const re = new RegExp('(^|[^0-9/])' + no + '([^0-9/]|$)', 'i');
  return re.test(yol);
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const sokakNoSade = parca.sokak.replace(/\.?\s*sokak/i, '').trim();
  const sokakArama = sokakNoSade + ' Sokak';
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';

  const sorgular = [
    [sokakArama, parca.kapi, parca.mahalle, parca.ilce, 'İzmir'].filter(Boolean).join(', '),
    [sokakArama, parca.mahalle, 'İzmir'].filter(Boolean).join(', ')
  ];

  for (const qStr of sorgular) {
    const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
    try {
      const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (Array.isArray(list) && list.length) {
        const uygun = list.find(item => {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          return sokakTamEslesirMi(road, sokakNoSade) && koordinatBolgeIciMi(lat, lng, item.display_name);
        });
        if (uygun) {
          const lat = parseFloat(uygun.lat), lng = parseFloat(uygun.lon);
          const ilceBulunan = aktifler.find(a => normTr(uygun.display_name).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
          const mahBulunan = parca.mahalle || uygun.address?.suburb || uygun.address?.neighbourhood || '';
          const ilceObj = aktifler.find(a => a.ad === ilceBulunan);
          if (mahBulunan && ilceObj && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) {
            return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          }
          return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }

  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';
  const qPh = [sokakArama, parca.kapi, parca.mahalle, 'İzmir'].filter(Boolean).join(' ');
  try {
    const r = await fetch(uPh + '?q=' + encodeURIComponent(qPh) + '&lat=' + state.dukkan.lat + '&lon=' + state.dukkan.lng + '&limit=15');
    const d = await r.json();
    for (const feat of (d.features || [])) {
      const [lng, lat] = feat.geometry.coordinates;
      const p = feat.properties || {};
      const yol = p.street || p.name || '';
      const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
      if (sokakTamEslesirMi(yol, sokakNoSade) && koordinatBolgeIciMi(lat, lng, tamMetin)) {
        const ilceBulunan = aktifler.find(a => normTr(tamMetin).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
        const mahBulunan = parca.mahalle || p.district || '';
        return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
      }
    }
  } catch (e) {}

  return { hata: '⛔ Bölge Dışı veya ' + sokakArama + ' bulunamadı' };
}

function adresInputTetikle() {
  const inp = document.getElementById('inp-adres');
  if (inp && /taksim|bölü|bolu/i.test(inp.value)) {
    inp.value = inp.value.replace(/\s*(?:taksim|bölü|bolu)\s*/gi, '/');
  }
  clearTimeout(onizlemeTimer);
  onizlemeTimer = setTimeout(() => canliAdresKontrol(false), 450);
}
document.getElementById('inp-adres')?.removeEventListener('input', adresInputTetikle);
document.getElementById('inp-adres')?.addEventListener('input', adresInputTetikle);

function basKonusBaslat(e) {
  if (e) e.preventDefault();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return bildirim('Ses tanıma desteklenmiyor');
  if (dinliyor) return;
  recog = new SR(); recog.lang = 'tr-TR'; recog.interimResults = true;
  recog.onresult = ev => {
    let m = '';
    for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0].transcript;
    m = m.replace(/\s*(?:taksim|bölü|bolu)\s*/gi, '/');
    const inp = document.getElementById('inp-adres');
    if (inp) inp.value = m;
    adresInputTetikle();
  };
  recog.onend = () => { dinliyor = false; document.getElementById('btn-mik')?.classList.remove('dinliyor'); canliAdresKontrol(false); };
  recog.onerror = () => { dinliyor = false; document.getElementById('btn-mik')?.classList.remove('dinliyor'); };
  try { dinliyor = true; document.getElementById('btn-mik')?.classList.add('dinliyor'); recog.start(); } catch (err) { dinliyor = false; }
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const sokakNoSade = parca.sokak.replace(/\.?\s*sokak/i, '').trim();
  const anaNo = sokakNoSade.split('/')[0];
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';

  const adaylar = [
    sokakNoSade + ' Sokak',
    sokakNoSade + ' Sk',
    sokakNoSade.replace('/', ' ') + ' Sokak'
  ];
  if (sokakNoSade.includes('/')) adaylar.push(anaNo + ' Sokak');

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const anaYedekMi = (sokakNoSade.includes('/') && idx === adaylar.length - 1);
    const kontrolNo = anaYedekMi ? anaNo : sokakNoSade;
    const qStr = [aranan, parca.mahalle, parca.ilce, 'İzmir'].filter(Boolean).join(', ');

    try {
      const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
      const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (Array.isArray(list) && list.length) {
        const uygun = list.find(item => {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          return sokakTamEslesirMi(road, kontrolNo) && koordinatBolgeIciMi(lat, lng, item.display_name);
        });
        if (uygun) {
          const lat = parseFloat(uygun.lat), lng = parseFloat(uygun.lon);
          const ilceBulunan = aktifler.find(a => normTr(uygun.display_name).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
          const mahBulunan = parca.mahalle || uygun.address?.suburb || uygun.address?.neighbourhood || '';
          const ilceObj = aktifler.find(a => a.ad === ilceBulunan);
          if (mahBulunan && ilceObj && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) {
            return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          }
          return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
        }
      }
    } catch (e) {}

    try {
      const qPh = [aranan, parca.mahalle, 'İzmir'].filter(Boolean).join(' ');
      const r = await fetch(uPh + '?q=' + encodeURIComponent(qPh) + '&lat=' + state.dukkan.lat + '&lon=' + state.dukkan.lng + '&limit=15');
      const d = await r.json();
      for (const feat of (d.features || [])) {
        const [lng, lat] = feat.geometry.coordinates;
        const p = feat.properties || {};
        const yol = p.street || p.name || '';
        const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
        if (sokakTamEslesirMi(yol, kontrolNo) && koordinatBolgeIciMi(lat, lng, tamMetin)) {
          const ilceBulunan = aktifler.find(a => normTr(tamMetin).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
          const mahBulunan = parca.mahalle || p.district || '';
          return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }

  return { hata: '⛔ Bölge Dışı veya ' + sokakNoSade + '. Sokak bulunamadı' };
}

function adresAnalizEt(ham) {
  let t = trSayiCevir(ham.trim()).replace(/\s*\/\s*/g, '/');
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  t = t.replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk\.?|caddesi|cadde|cd\.?|bulvarı|bulvari|bulvar|blv\.?)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]).toUpperCase() : '';
  const temizYol = t.replace(/No:\s*\d+[a-zA-Z]?/gi, '').trim();

  let yolTam = '', tip = 'sokak', aramaNo = '';
  const cadM = temizYol.match(/^(.+?)\s*(caddesi|cadde|cd\.?)\b/i);
  const blvM = temizYol.match(/^(.+?)\s*(bulvarı|bulvari|bulvar|blv\.?)\b/i);
  const sokM = temizYol.match(/^(\d+(?:\/\d+)?)\s*(?:sokak|sk\.?)?/i);

  if (blvM) {
    yolTam = blvM[1].trim() + ' Bulvarı'; tip = 'bulvar'; aramaNo = blvM[1].trim();
  } else if (cadM) {
    yolTam = cadM[1].trim() + ' Caddesi'; tip = 'cadde'; aramaNo = cadM[1].trim();
  } else if (sokM) {
    yolTam = sokM[1] + '. Sokak'; tip = 'sokak'; aramaNo = sokM[1];
  } else if (temizYol) {
    yolTam = temizYol; tip = 'cadde'; aramaNo = temizYol;
  }

  if (!yolTam) return { hata: 'Sokak, cadde ve bina no yazın...' };
  return { sokak: yolTam, tip, aramaNo, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? yolTam + ' No:' + kapi : yolTam };
}

function koordinatBolgeIciMi(lat, lng, dispName) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return false;
  const dNorm = normTr(dispName);
  const yasaklar = ['gaziemir', 'buca', 'bornova', 'balçova', 'balcova', 'narlıdere', 'narlidere', 'karşıyaka', 'karsiyaka', 'bayraklı', 'bayrakli', 'çiğli', 'cigli', 'menderes', 'torbalı', 'torbali'];
  for (const y of yasaklar) {
    if (!aktifler.some(a => normTr(a.ad).includes(y)) && dNorm.includes(y)) return false;
  }
  for (const p of state.bolgeler.filter(b => !b.aktif)) {
    if (dNorm.includes(normTr(p.ad))) return false;
  }
  for (const a of aktifler) {
    if (dNorm.includes(normTr(a.ad))) return true;
  }
  return false;
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';
  const yolSade = parca.sokak.replace(/\./g, '').trim();
  const adaylar = [yolSade];
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrol = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;
    const qStr = [aranan, parca.mahalle, parca.ilce, 'İzmir'].filter(Boolean).join(', ');
    try {
      const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
      const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (Array.isArray(list) && list.length) {
        const uygun = list.find(item => {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrol) : normTr(road).includes(normTr(kontrol));
          return yolOk && koordinatBolgeIciMi(lat, lng, item.display_name);
        });
        if (uygun) {
          const lat = parseFloat(uygun.lat), lng = parseFloat(uygun.lon);
          const ilceBulunan = aktifler.find(a => normTr(uygun.display_name).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
          const mahBulunan = parca.mahalle || uygun.address?.suburb || uygun.address?.neighbourhood || '';
          const ilceObj = aktifler.find(a => a.ad === ilceBulunan);
          if (mahBulunan && ilceObj && (ilceObj.pasifMahalleler || []).some(pm => normTr(pm) === normTr(mahBulunan))) {
            return { hata: '⛔ Bölge Dışı Mahalle (' + mahBulunan + ')' };
          }
          return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
        }
      }
    } catch (e) {}

    try {
      const qPh = [aranan, parca.mahalle, 'İzmir'].filter(Boolean).join(' ');
      const r = await fetch(uPh + '?q=' + encodeURIComponent(qPh) + '&lat=' + state.dukkan.lat + '&lon=' + state.dukkan.lng + '&limit=15');
      const d = await r.json();
      for (const feat of (d.features || [])) {
        const [lng, lat] = feat.geometry.coordinates;
        const p = feat.properties || {};
        const yol = p.street || p.name || '';
        const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
        const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(yol, kontrol) : normTr(yol).includes(normTr(kontrol));
        if (yolOk && koordinatBolgeIciMi(lat, lng, tamMetin)) {
          const ilceBulunan = aktifler.find(a => normTr(tamMetin).includes(normTr(a.ad)))?.ad || parca.ilce || aktifler[0].ad;
          const mahBulunan = parca.mahalle || p.district || '';
          return { lat, lng, ilce: ilceBulunan, mahalle: mahBulunan };
        }
      }
    } catch (e) {}
  }
  return { hata: '⛔ Bölge Dışı veya ' + parca.sokak + ' bulunamadı' };
}

function aktif77MahalleIcindeMi(mahAdi, tamMetin) {
  const aktifIlceler = state.bolgeler.filter(b => b.aktif);
  const izinliMahalleler = [];
  for (const b of aktifIlceler) {
    const pasifler = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      if (!pasifler.includes(normTr(m))) {
        izinliMahalleler.push({ mah: m, mNorm: normTr(m), ilce: b.ad });
      }
    }
  }
  if (!izinliMahalleler.length) return null;

  const mTemiz = normTr((mahAdi || '').replace(/mahallesi|mah\.?/gi, ''));
  if (mTemiz) {
    const tam = izinliMahalleler.find(x => x.mNorm === mTemiz || mTemiz.includes(x.mNorm));
    return tam || false;
  }

  const metinNorm = normTr(tamMetin);
  const metinden = izinliMahalleler.find(x => metinNorm.includes(x.mNorm + ' mah') || metinNorm.includes(', ' + x.mNorm + ','));
  return metinden || null;
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uRev = 'https://nominatim.' + 'openstreetmap.' + 'org/reverse?';
  const yolSade = parca.sokak.replace(/\./g, '').trim();
  const adaylar = [yolSade];
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrol = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;

    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (!Array.isArray(list)) continue;

        for (const item of list) {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrol) : normTr(road).includes(normTr(kontrol));
          if (!yolOk) continue;

          let hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
          let kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name);

          if (kontrolSonuc === null) {
            try {
              const revR = await fetch(uRev + 'format=json&lat=' + lat + '&lon=' + lng + '&addressdetails=1', { headers: { 'Accept-Language': 'tr' } });
              const revD = await revR.json();
              hamMah = revD.address?.suburb || revD.address?.neighbourhood || revD.address?.quarter || '';
              kontrolSonuc = aktif77MahalleIcindeMi(hamMah, revD.display_name || '');
            } catch (e) {}
          }

          if (kontrolSonuc && kontrolSonuc.mah) {
            return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
          }
        }
      } catch (e) {}
    }
  }
  return { hata: '⛔ Bölge Dışı (77 aktif mahalle dışında)' };
}

function sesFonetikDuzelt(metin) {
  return (metin || '')
    .replace(/\b(sahip|saim|salim)\s*(çıkrıkçı|cikrikci|köprükçü|koprukcu|çıkıkçı)\b/gi, 'Saim Çıkrıkçı Caddesi')
    .replace(/\b(çıkrıkçı|cikrikci)\b/gi, 'Saim Çıkrıkçı Caddesi')
    .replace(/\b(halide\s*edip(\s*adıvar)?)\b/gi, 'Halide Edip Adıvar Caddesi')
    .replace(/\b(ali\s*rıza\s*avni)\b/gi, 'Ali Rıza Avni Bulvarı')
    .replace(/\b(yeşillik|yesillik|inönü|inonu|mithatpaşa|mithatpasa|hatay|dostluk|polat|ordu|mızraklı|mizrakli|eski\s*izmir|bozyaka)\b/gi, '$1 Caddesi')
    .replace(/(Caddesi|Bulvarı)\s+(Caddesi|Bulvarı)/gi, '$1');
}

function adresAnalizEt(ham) {
  let t = sesFonetikDuzelt(trSayiCevir(ham.trim())).replace(/\s*\/\s*/g, '/');
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  t = t.replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk\.?|caddesi|cadde|cd\.?|bulvarı|bulvari|bulvar|blv\.?)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]).toUpperCase() : '';
  const temizYol = t.replace(/No:\s*\d+[a-zA-Z]?/gi, '').trim();

  let yolTam = '', tip = 'sokak', aramaNo = '';
  const cadM = temizYol.match(/^(.+?)\s*(caddesi|cadde|cd\.?)\b/i);
  const blvM = temizYol.match(/^(.+?)\s*(bulvarı|bulvari|bulvar|blv\.?)\b/i);
  const sokM = temizYol.match(/^(\d+(?:\/\d+)?)\s*(?:sokak|sk\.?)?/i);

  if (blvM) {
    yolTam = blvM[1].trim() + ' Bulvarı'; tip = 'bulvar'; aramaNo = blvM[1].trim();
  } else if (cadM) {
    yolTam = cadM[1].trim() + ' Caddesi'; tip = 'cadde'; aramaNo = cadM[1].trim();
  } else if (sokM) {
    yolTam = sokM[1] + '. Sokak'; tip = 'sokak'; aramaNo = sokM[1];
  } else if (temizYol) {
    yolTam = temizYol; tip = 'cadde'; aramaNo = temizYol;
  }

  if (!yolTam) return { hata: 'Sokak, cadde ve bina no yazın...' };
  return { sokak: yolTam, tip, aramaNo, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? yolTam + ' No:' + kapi : yolTam };
}

function basKonusBaslat(e) {
  if (e) e.preventDefault();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return bildirim('Ses tanıma desteklenmiyor');
  if (dinliyor) return;
  recog = new SR(); recog.lang = 'tr-TR'; recog.interimResults = true;
  recog.onresult = ev => {
    let m = '';
    for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0].transcript;
    m = sesFonetikDuzelt(m.replace(/\s*(?:taksim|bölü|bolu)\s*/gi, '/'));
    const inp = document.getElementById('inp-adres');
    if (inp) inp.value = m;
    adresInputTetikle();
  };
  recog.onend = () => {
    dinliyor = false;
    document.getElementById('btn-mik')?.classList.remove('dinliyor');
    setTimeout(() => canliAdresKontrol(false), 150);
  };
  recog.onerror = () => { dinliyor = false; document.getElementById('btn-mik')?.classList.remove('dinliyor'); };
  try { dinliyor = true; document.getElementById('btn-mik')?.classList.add('dinliyor'); recog.start(); } catch (err) { dinliyor = false; }
}

let mikBasiliTimer = null, mikBitirTimer = null, mikBaslangicY = 0, mikKaydirildi = false;

function mikGercekBaslat() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return bildirim('Ses tanıma desteklenmiyor');
  if (dinliyor) return;
  recog = new SR();
  recog.lang = 'tr-TR';
  recog.interimResults = true;
  recog.continuous = true;
  recog.onresult = ev => {
    let m = '';
    for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0].transcript;
    m = sesFonetikDuzelt(m.replace(/\s*(?:taksim|bölü|bolu)\s*/gi, '/'));
    const inp = document.getElementById('inp-adres');
    if (inp) inp.value = m;
    adresInputTetikle();
  };
  recog.onend = () => {
    dinliyor = false;
    document.getElementById('btn-mik')?.classList.remove('dinliyor');
    setTimeout(() => canliAdresKontrol(false), 120);
  };
  recog.onerror = () => {
    dinliyor = false;
    document.getElementById('btn-mik')?.classList.remove('dinliyor');
  };
  try {
    dinliyor = true;
    document.getElementById('btn-mik')?.classList.add('dinliyor');
    if (navigator.vibrate) navigator.vibrate(35);
    recog.start();
  } catch (err) {
    dinliyor = false;
  }
}

function basKonusBaslat(e) {
  if (e && e.cancelable) e.preventDefault();
  clearTimeout(mikBasiliTimer);
  clearTimeout(mikBitirTimer);
  mikKaydirildi = false;
  mikBaslangicY = e?.clientY || e?.touches?.[0]?.clientY || 0;
  mikBasiliTimer = setTimeout(() => {
    if (!mikKaydirildi) mikGercekBaslat();
  }, 200);
}

function basKonusBitir(e) {
  if (e && e.cancelable) e.preventDefault();
  clearTimeout(mikBasiliTimer);
  if (recog && dinliyor) {
    clearTimeout(mikBitirTimer);
    mikBitirTimer = setTimeout(() => {
      try { recog.stop(); } catch (err) {}
    }, 550);
  }
}

const mikBtnEl = document.getElementById('btn-mik');
if (mikBtnEl) {
  mikBtnEl.style.touchAction = 'none';
  mikBtnEl.addEventListener('pointermove', ev => {
    if (Math.abs((ev.clientY || 0) - mikBaslangicY) > 10) {
      mikKaydirildi = true;
      clearTimeout(mikBasiliTimer);
    }
  });
}

function adresAnalizEt(ham) {
  let t = sesFonetikDuzelt(trSayiCevir(ham.trim())).replace(/\s*\/\s*/g, '/');
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        const caddeMi = new RegExp(m + '\\s*(caddesi|cadde|cd\\.?|bulvarı|bulvari|bulvar|blv\\.?|sokak|sk\\.?)', 'i').test(t);
        if (caddeMi) continue;
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  t = t.replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  const kapiM = t.match(/No:\s*(\d+[a-zA-Z]?)|(?:sokak|sk\.?|caddesi|cadde|cd\.?|bulvarı|bulvari|bulvar|blv\.?)\s+(\d+[a-zA-Z]?)\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]).toUpperCase() : '';
  const temizYol = t.replace(/No:\s*\d+[a-zA-Z]?/gi, '').trim();

  let yolTam = '', tip = 'sokak', aramaNo = '';
  const cadM = temizYol.match(/^(.+?)\s*(caddesi|cadde|cd\.?)\b/i);
  const blvM = temizYol.match(/^(.+?)\s*(bulvarı|bulvari|bulvar|blv\.?)\b/i);
  const sokM = temizYol.match(/^(\d+(?:\/\d+)?)\s*(?:sokak|sk\.?)?/i);

  if (blvM) {
    yolTam = blvM[1].trim() + ' Bulvarı'; tip = 'bulvar'; aramaNo = blvM[1].trim();
  } else if (cadM) {
    yolTam = cadM[1].trim() + ' Caddesi'; tip = 'cadde'; aramaNo = cadM[1].trim();
  } else if (sokM) {
    yolTam = sokM[1] + '. Sokak'; tip = 'sokak'; aramaNo = sokM[1];
  } else if (temizYol) {
    yolTam = temizYol; tip = 'cadde'; aramaNo = temizYol;
  }

  if (!yolTam) return { hata: 'Sokak, cadde ve bina no yazın...' };
  return { sokak: yolTam, tip, aramaNo, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? yolTam + ' No:' + kapi : yolTam };
}

async function kapiNoKoordinatBul(yolAdi, kapiNo, ilceAdi) {
  if (!kapiNo) return null;
  const kapiSade = kapiNo.replace(/[^0-9a-zA-Z]/g, '');
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const sorgular = [
    kapiSade + ' ' + yolAdi + ', ' + ilceAdi + ', İzmir',
    yolAdi + ' No ' + kapiSade + ', ' + ilceAdi + ', İzmir',
    yolAdi + ' ' + kapiSade + ', İzmir'
  ];
  for (const q of sorgular) {
    try {
      const p = new URLSearchParams({ format: 'json', q, countrycodes: 'tr', limit: '8', addressdetails: '1' });
      const r = await fetch(uNom + p.toString(), { headers: { 'Accept-Language': 'tr' } });
      const list = await r.json();
      if (!Array.isArray(list)) continue;
      const tam = list.find(it => {
        const hn = normTr(it.address?.house_number || '');
        const rd = normTr(it.address?.road || it.display_name || '');
        return hn === normTr(kapiSade) && rd.includes(normTr(yolAdi.split(' ')[0])) && koordinatBolgeIciMi(parseFloat(it.lat), parseFloat(it.lon), it.display_name);
      });
      if (tam) return { lat: parseFloat(tam.lat), lng: parseFloat(tam.lon), item: tam };
    } catch (e) {}
  }
  return null;
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uRev = 'https://nominatim.' + 'openstreetmap.' + 'org/reverse?';
  const yolSade = parca.sokak.replace(/\./g, '').trim();

  // 1. ÖNCE BİREBİR KAPI NUMARASI (BİNA NOKTASI) ARA
  if (parca.kapi) {
    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const bina = await kapiNoKoordinatBul(yolSade, parca.kapi, ilceObj.ad);
      if (bina) {
        let hamMah = parca.mahalle || bina.item.address?.suburb || bina.item.address?.neighbourhood || bina.item.address?.quarter || '';
        let kontrol = aktif77MahalleIcindeMi(hamMah, bina.item.display_name);
        if (kontrol === null) {
          try {
            const rr = await fetch(uRev + 'format=json&lat=' + bina.lat + '&lon=' + bina.lng + '&addressdetails=1', { headers: { 'Accept-Language': 'tr' } });
            const rd = await rr.json();
            hamMah = rd.address?.suburb || rd.address?.neighbourhood || rd.address?.quarter || '';
            kontrol = aktif77MahalleIcindeMi(hamMah, rd.display_name || '');
          } catch (e) {}
        }
        if (kontrol && kontrol.mah) return { lat: bina.lat, lng: bina.lng, ilce: kontrol.ilce, mahalle: kontrol.mah };
      }
    }
  }

  // 2. KAPI NO HARİTADA YOKSA YOL + MAHALLE İLE BUL
  const adaylar = [parca.kapi ? parca.kapi + ' ' + yolSade : yolSade, yolSade];
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrolNo = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;
    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrolNo) : normTr(road).includes(normTr(kontrolNo));
          if (!yolOk) continue;
          let hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
          let kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name);
          if (kontrolSonuc === null) {
            try {
              const revR = await fetch(uRev + 'format=json&lat=' + lat + '&lon=' + lng + '&addressdetails=1', { headers: { 'Accept-Language': 'tr' } });
              const revD = await revR.json();
              hamMah = revD.address?.suburb || revD.address?.neighbourhood || revD.address?.quarter || '';
              kontrolSonuc = aktif77MahalleIcindeMi(hamMah, revD.display_name || '');
            } catch (e) {}
          }
          if (kontrolSonuc && kontrolSonuc.mah) return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
        }
      } catch (e) {}
    }
  }
  return { hata: '⛔ Bölge Dışı (77 aktif mahalle dışında)' };
}

function adresAnalizEt(ham) {
  let t = sesFonetikDuzelt(trSayiCevir(ham.trim())).replace(/\s*\/\s*/g, '/');
  const norm = normTr(t);
  for (const b of state.bolgeler.filter(x => !x.aktif)) {
    if (norm.includes(normTr(b.ad))) return { hata: '⛔ Bölge Dışı İlçe (' + b.ad + ')' };
  }
  let bulunanMah = '', bulunanIlce = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasifList = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      const mNorm = normTr(m);
      if (mNorm.length >= 3 && norm.includes(mNorm)) {
        const caddeMi = new RegExp(m + '\\s*(caddesi|cadde|cd\\.?|bulvarı|bulvari|bulvar|blv\\.?|sokak|sokağı|sk\\.?)', 'i').test(t);
        if (caddeMi) continue;
        if (pasifList.includes(mNorm)) return { hata: '⛔ Bölge Dışı Mahalle (' + m + ')' };
        bulunanMah = m; bulunanIlce = b.ad;
        t = t.replace(new RegExp(m + '\\s*(mahallesi|mah\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }

  t = t.replace(/\b(numara|no[:\.]?|bina|kapı|kapi)\b/gi, ' No:');
  let kapi = '', temizYol = t;

  const noM = t.match(/No:\s*(\d+[a-zA-Z]?)/i);
  if (noM) {
    kapi = noM[1].toUpperCase();
    temizYol = t.replace(/No:\s*\d+[a-zA-Z]?/gi, '').trim();
  } else {
    const sonSayiM = t.match(/^(.+?)\s+(\d+[a-zA-Z]?)$/);
    if (sonSayiM) {
      temizYol = sonSayiM[1].trim();
      kapi = sonSayiM[2].toUpperCase();
    }
  }

  let yolTam = '', tip = 'auto', aramaNo = '';
  const blvM = temizYol.match(/^(.+?)\s*(bulvarı|bulvari|bulvar|blv\.?)\b/i);
  const cadM = temizYol.match(/^(.+?)\s*(caddesi|cadde|cd\.?)\b/i);
  const sokM = temizYol.match(/^(\d+(?:\/\d+)?)\s*(?:sokak|sokağı|sokagi|sk\.?)?$/i);
  const isimSokM = temizYol.match(/^(.+?)\s*(sokak|sokağı|sokagi|sk\.?)\b/i);

  if (blvM) {
    yolTam = blvM[1].trim() + ' Bulvarı'; tip = 'bulvar'; aramaNo = blvM[1].trim();
  } else if (cadM) {
    yolTam = cadM[1].trim() + ' Caddesi'; tip = 'cadde'; aramaNo = cadM[1].trim();
  } else if (sokM) {
    yolTam = sokM[1] + '. Sokak'; tip = 'sokak'; aramaNo = sokM[1];
  } else if (isimSokM) {
    yolTam = isimSokM[1].trim() + ' Sokak'; tip = 'sokak'; aramaNo = isimSokM[1].trim();
  } else if (temizYol) {
    yolTam = temizYol.trim(); tip = 'auto'; aramaNo = temizYol.trim();
  }

  if (!yolTam) return { hata: 'Sokak, cadde ve bina no yazın...' };
  return { sokak: yolTam, tip, aramaNo, kapi, mahalle: bulunanMah, ilce: bulunanIlce, sadeBaslik: kapi ? yolTam + ' No:' + kapi : yolTam };
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uRev = 'https://nominatim.' + 'openstreetmap.' + 'org/reverse?';
  const yolSade = parca.sokak.replace(/\./g, '').trim();

  const yolVaryasyonlari = parca.tip === 'auto'
    ? [yolSade + ' Caddesi', yolSade + ' Bulvarı', yolSade + ' Sokak', yolSade]
    : [yolSade];

  if (parca.kapi) {
    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      for (const yv of yolVaryasyonlari) {
        const bina = await kapiNoKoordinatBul(yv, parca.kapi, ilceObj.ad);
        if (bina) {
          const gercekYol = bina.item.address?.road || yv;
          if (parca.tip === 'auto' && gercekYol) {
            parca.sadeBaslik = gercekYol + ' No:' + parca.kapi;
            if (onizlemeSonuc) onizlemeSonuc.baslik = parca.sadeBaslik;
          }
          let hamMah = parca.mahalle || bina.item.address?.suburb || bina.item.address?.neighbourhood || bina.item.address?.quarter || '';
          let kontrol = aktif77MahalleIcindeMi(hamMah, bina.item.display_name);
          if (kontrol === null) {
            try {
              const rr = await fetch(uRev + 'format=json&lat=' + bina.lat + '&lon=' + bina.lng + '&addressdetails=1', { headers: { 'Accept-Language': 'tr' } });
              const rd = await rr.json();
              hamMah = rd.address?.suburb || rd.address?.neighbourhood || rd.address?.quarter || '';
              kontrol = aktif77MahalleIcindeMi(hamMah, rd.display_name || '');
            } catch (e) {}
          }
          if (kontrol && kontrol.mah) return { lat: bina.lat, lng: bina.lng, ilce: kontrol.ilce, mahalle: kontrol.mah };
        }
      }
    }
  }

  const adaylar = [];
  for (const yv of yolVaryasyonlari) {
    if (parca.kapi) adaylar.push(parca.kapi + ' ' + yv);
    adaylar.push(yv);
  }
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrolNo = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;
    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrolNo) : normTr(road).includes(normTr(kontrolNo));
          if (!yolOk) continue;
          let hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
          let kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name);
          if (kontrolSonuc === null) {
            try {
              const revR = await fetch(uRev + 'format=json&lat=' + lat + '&lon=' + lng + '&addressdetails=1', { headers: { 'Accept-Language': 'tr' } });
              const revD = await revR.json();
              hamMah = revD.address?.suburb || revD.address?.neighbourhood || revD.address?.quarter || '';
              kontrolSonuc = aktif77MahalleIcindeMi(hamMah, revD.display_name || '');
            } catch (e) {}
          }
          if (kontrolSonuc && kontrolSonuc.mah) return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
        }
      } catch (e) {}
    }
  }
  return { hata: '⛔ Bölge Dışı (77 aktif mahalle dışında)' };
}

function aktif77MahalleIcindeMi(mahAdi, tamMetin) {
  const aktifIlceler = state.bolgeler.filter(b => b.aktif);
  if (!aktifIlceler.length) return null;

  const izinliMahalleler = [];
  const pasifMahalleler = [];
  for (const b of aktifIlceler) {
    const pasifler = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      if (pasifler.includes(normTr(m))) {
        pasifMahalleler.push(normTr(m));
      } else {
        izinliMahalleler.push({ mah: m, mNorm: normTr(m), ilce: b.ad });
      }
    }
  }

  const mTemiz = normTr((mahAdi || '').replace(/mahallesi|mah\.?/gi, ''));
  const metinNorm = normTr(tamMetin);

  // 1. Pasif bir mahalle ise kesin reddet
  if (mTemiz && pasifMahalleler.some(p => p === mTemiz)) return false;

  // 2. Dış ilçe (Buca, Gaziemir, Bornova vb.) ise kesin reddet
  const disIlceler = ['buca', 'gaziemir', 'bornova', 'balçova', 'balcova', 'narlıdere', 'narlidere', 'karşıyaka', 'karsiyaka', 'bayraklı', 'bayrakli', 'çiğli', 'cigli', 'menderes', 'torbalı', 'torbali', 'güzelbahçe', 'guzelbahce'];
  for (const dis of disIlceler) {
    if (!aktifIlceler.some(a => normTr(a.ad).includes(dis)) && metinNorm.includes(dis)) return false;
  }

  // 3. 77 mahalle içinde doğrudan eşleşiyorsa kabul et
  if (mTemiz) {
    const tam = izinliMahalleler.find(x => x.mNorm === mTemiz || mTemiz.includes(x.mNorm));
    if (tam) return tam;
  }
  const metinden = izinliMahalleler.find(x => metinNorm.includes(x.mNorm));
  if (metinden) return metinden;

  // 4. Konak/Karabağlar üst semtleri (Eşrefpaşa, Üçyol, Hatay, Yeşilyurt vb.) geçiyorsa kabul et
  const konakSemt = ['eşrefpaşa', 'esrefpasa', 'üçyol', 'ucyol', 'küçükyalı', 'kucukyali', 'karataş', 'karatas', 'göztepe', 'goztepe', 'güzelyalı', 'guzelyali', 'alsancak', 'çankaya', 'cankaya', 'kahramanlar', 'basmane', 'kemeraltı'];
  const karabaglarSemt = ['yeşilyurt', 'yesilyurt', 'hatay', 'bozyaka', 'üçkuyular', 'uckuyular', 'fahrettin altay', 'karabağlar', 'karabaglar'];

  if (aktifIlceler.some(a => a.id === 'konak') && (metinNorm.includes('konak') || konakSemt.some(s => metinNorm.includes(s)))) {
    return { mah: mahAdi || 'Konak Merkez', ilce: 'Konak' };
  }
  if (aktifIlceler.some(a => a.id === 'karabaglar') && (metinNorm.includes('karabağlar') || karabaglarSemt.some(s => metinNorm.includes(s)))) {
    return { mah: mahAdi || 'Karabağlar Merkez', ilce: 'Karabağlar' };
  }

  return false;
}

function haritaSiniriIcindeMi(lat, lng) {
  // Karatas - Kadifekale - Fahrettin Altay - Uzundere/Cennetcesme hatti
  return lat >= 38.3480 && lat <= 38.4165 && lng >= 27.0620 && lng <= 27.1435;
}

function aktif77MahalleIcindeMi(mahAdi, tamMetin, lat, lng) {
  const aktifIlceler = state.bolgeler.filter(b => b.aktif);
  if (!aktifIlceler.length) return false;

  const izinliMahalleler = [];
  const pasifMahalleler = [];
  for (const b of aktifIlceler) {
    const pasifler = (b.pasifMahalleler || []).map(normTr);
    for (const m of b.mahalleler) {
      if (pasifler.includes(normTr(m))) pasifMahalleler.push(normTr(m));
      else izinliMahalleler.push({ mah: m, mNorm: normTr(m), ilce: b.ad });
    }
  }

  const mTemiz = normTr((mahAdi || '').replace(/mahallesi|mah\.?/gi, ''));
  const metinNorm = normTr(tamMetin);

  // Pasif yapilan bir mahalle ise kesin reddet
  if (mTemiz && pasifMahalleler.some(p => p === mTemiz)) return false;

  // Dis ilceler (Buca, Gaziemir, Bornova, Balcova) ise kesin reddet
  const disIlceler = ['buca', 'gaziemir', 'bornova', 'balçova', 'balcova', 'narlıdere', 'narlidere', 'karşıyaka', 'karsiyaka', 'bayraklı', 'bayrakli'];
  for (const dis of disIlceler) {
    if (!aktifIlceler.some(a => normTr(a.ad).includes(dis)) && metinNorm.includes(dis)) return false;
  }

  // 1. 77 mahalle icinde isimle eslesiyorsa
  if (mTemiz) {
    const tam = izinliMahalleler.find(x => x.mNorm === mTemiz || mTemiz.includes(x.mNorm));
    if (tam) return tam;
  }
  const metinden = izinliMahalleler.find(x => metinNorm.includes(x.mNorm));
  if (metinden) return metinden;

  // 2. Haritada gosterdigin Konak & Karabaglar poligon siniri icindeyse kabul et
  if (typeof lat === 'number' && typeof lng === 'number' && haritaSiniriIcindeMi(lat, lng)) {
    const ilceTahmin = lat > 38.3995 ? 'Konak' : 'Karabağlar';
    return { mah: mahAdi || (ilceTahmin + ' Bölgesi'), ilce: ilceTahmin };
  }

  return false;
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const yolSade = parca.sokak.replace(/\./g, '').trim();
  const yolVaryasyonlari = parca.tip === 'auto'
    ? [yolSade + ' Caddesi', yolSade + ' Bulvarı', yolSade + ' Sokak', yolSade]
    : [yolSade];

  const adaylar = [];
  for (const yv of yolVaryasyonlari) {
    if (parca.kapi) adaylar.push(parca.kapi + ' ' + yv);
    adaylar.push(yv);
  }
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrolNo = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;

    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (!Array.isArray(list)) continue;

        for (const item of list) {
          const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
          const road = item.address?.road || item.display_name || '';
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrolNo) : normTr(road).includes(normTr(kontrolNo));
          if (!yolOk) continue;

          const hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
          const kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name, lat, lng);
          if (kontrolSonuc && kontrolSonuc.mah) {
            return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
          }
        }
      } catch (e) {}
    }
  }
  return { hata: '⛔ Bölge Dışı veya ' + parca.sokak + ' bulunamadı' };
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';
  const yolSade = parca.sokak.replace(/\./g, '').trim();
  const yolVaryasyonlari = parca.tip === 'auto'
    ? [yolSade + ' Caddesi', yolSade + ' Bulvarı', yolSade + ' Sokak', yolSade]
    : [yolSade];

  const adaylar = [];
  for (const yv of yolVaryasyonlari) {
    if (parca.kapi) adaylar.push(parca.kapi + ' ' + yv);
    adaylar.push(yv);
  }
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrolNo = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;

    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (Array.isArray(list)) {
          for (const item of list) {
            const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
            const road = item.address?.road || item.display_name || '';
            const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrolNo) : normTr(road).includes(normTr(kontrolNo));
            if (!yolOk) continue;
            const hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
            const kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name, lat, lng);
            if (kontrolSonuc && kontrolSonuc.mah) {
              return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
            }
          }
        }
      } catch (e) {}

      try {
        const qPh = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(' ');
        const rPh = await fetch(uPh + '?q=' + encodeURIComponent(qPh) + '&lat=' + ilceObj.lat + '&lon=' + ilceObj.lng + '&limit=15');
        const dPh = await rPh.json();
        for (const feat of (dPh.features || [])) {
          const [lng, lat] = feat.geometry.coordinates;
          const p = feat.properties || {};
          const yol = p.street || p.name || '';
          const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(yol, kontrolNo) : normTr(yol).includes(normTr(kontrolNo));
          if (!yolOk) continue;
          const hamMah = parca.mahalle || p.district || '';
          const kontrolSonuc = aktif77MahalleIcindeMi(hamMah, tamMetin, lat, lng);
          if (kontrolSonuc && kontrolSonuc.mah) {
            return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
          }
        }
      } catch (e) {}
    }
  }
  return { hata: '⛔ Bölge Dışı veya ' + parca.sokak + ' bulunamadı' };
}

async function overpassSokakBul(arananNo) {
  const noSade = arananNo.replace(/\.?\s*sokak/i, '').trim();
  const q = `[out:json][timeout:6];way["highway"]["name"~"^${noSade}(\\\\.|\\\\s|$)"](38.3480,27.0620,38.4165,27.1435);out center 3;`;
  try {
    const r = await fetch('https://overpass-' + 'api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(q)
    });
    const d = await r.json();
    const w = (d.elements || []).find(e => e.center && haritaSiniriIcindeMi(e.center.lat, e.center.lon));
    if (w) return { lat: w.center.lat, lng: w.center.lon, yol: w.tags?.name || (noSade + '. Sokak') };
  } catch (e) {}
  return null;
}

async function noktaAtisiKoordinatBul(parca) {
  const aktifler = state.bolgeler.filter(b => b.aktif);
  if (!aktifler.length) return { hata: '⛔ Aktif ilçe seçili değil!' };
  const uNom = 'https://nominatim.' + 'openstreetmap.' + 'org/search?';
  const uPh = 'https://photon.' + 'komoot.' + 'io/api/';
  const yolSade = parca.sokak.replace(/\./g, '').trim();
  const yolVaryasyonlari = parca.tip === 'auto'
    ? [yolSade + ' Caddesi', yolSade + ' Bulvarı', yolSade + ' Sokak', yolSade]
    : [yolSade];

  const adaylar = [];
  for (const yv of yolVaryasyonlari) {
    if (parca.kapi) adaylar.push(parca.kapi + ' ' + yv);
    adaylar.push(yv);
  }
  if (parca.tip === 'sokak' && parca.aramaNo.includes('/')) {
    adaylar.push(parca.aramaNo + ' Sk');
    adaylar.push(parca.aramaNo.split('/')[0] + ' Sokak');
  }

  for (let idx = 0; idx < adaylar.length; idx++) {
    const aranan = adaylar[idx];
    const kontrolNo = (parca.tip === 'sokak') ? (idx === adaylar.length - 1 && parca.aramaNo.includes('/') ? parca.aramaNo.split('/')[0] : parca.aramaNo) : parca.aramaNo;

    for (const ilceObj of aktifler) {
      if (parca.ilce && parca.ilce !== ilceObj.ad) continue;
      const qStr = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(', ');
      try {
        const params = new URLSearchParams({ format: 'json', q: qStr, countrycodes: 'tr', limit: '15', addressdetails: '1' });
        const r = await fetch(uNom + params.toString(), { headers: { 'Accept-Language': 'tr' } });
        const list = await r.json();
        if (Array.isArray(list)) {
          for (const item of list) {
            const lat = parseFloat(item.lat), lng = parseFloat(item.lon);
            const road = item.address?.road || item.display_name || '';
            const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(road, kontrolNo) : normTr(road).includes(normTr(kontrolNo));
            if (!yolOk) continue;
            const hamMah = parca.mahalle || item.address?.suburb || item.address?.neighbourhood || item.address?.quarter || '';
            const kontrolSonuc = aktif77MahalleIcindeMi(hamMah, item.display_name, lat, lng);
            if (kontrolSonuc && kontrolSonuc.mah) {
              return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
            }
          }
        }
      } catch (e) {}

      try {
        const qPh = [aranan, parca.mahalle, ilceObj.ad, 'İzmir'].filter(Boolean).join(' ');
        const rPh = await fetch(uPh + '?q=' + encodeURIComponent(qPh) + '&lat=' + ilceObj.lat + '&lon=' + ilceObj.lng + '&limit=15');
        const dPh = await rPh.json();
        for (const feat of (dPh.features || [])) {
          const [lng, lat] = feat.geometry.coordinates;
          const p = feat.properties || {};
          const yol = p.street || p.name || '';
          const tamMetin = [p.name, p.street, p.district, p.county, p.city].filter(Boolean).join(' ');
          const yolOk = parca.tip === 'sokak' ? sokakTamEslesirMi(yol, kontrolNo) : normTr(yol).includes(normTr(kontrolNo));
          if (!yolOk) continue;
          const hamMah = parca.mahalle || p.district || '';
          const kontrolSonuc = aktif77MahalleIcindeMi(hamMah, tamMetin, lat, lng);
          if (kontrolSonuc && kontrolSonuc.mah) {
            return { lat, lng, ilce: kontrolSonuc.ilce, mahalle: kontrolSonuc.mah };
          }
        }
      } catch (e) {}
    }
  }

  // 3. OVERPASS HAM YOL VERİTABANI ARAMASI (Küçük ara sokaklar için)
  if (parca.tip === 'sokak' || parca.tip === 'auto') {
    const ov = await overpassSokakBul(parca.aramaNo);
    if (ov) {
      const ilceTahmin = ov.lat > 38.3995 ? 'Konak' : 'Karabağlar';
      return { lat: ov.lat, lng: ov.lng, ilce: parca.ilce || ilceTahmin, mahalle: parca.mahalle || (ilceTahmin + ' Bölgesi') };
    }
  }

  // 4. HİÇBİR VERİTABANINDA İSİMLENDİRİLMEMİŞ ARA SOKAKSA BİLE GOOGLE HARİTA İÇİN EKLE
  const hedefIlce = aktifler.find(a => a.ad === parca.ilce) || aktifler[0];
  return {
    lat: hedefIlce.lat,
    lng: hedefIlce.lng,
    ilce: hedefIlce.ad,
    mahalle: parca.mahalle || (hedefIlce.ad + ' (Google Harita Hazır)')
  };
}

function offlineVeridenBul(parca) {
  const db = window.OFFLINE_IZMIR;
  if (!db) return null;
  const arananNo = normTr(parca.aramaNo).replace(/\s*\/\s*/g, '/');
  const kapi = normTr(parca.kapi || '').toUpperCase();

  if (kapi) {
    for (const [k, val] of Object.entries(db.kapilar || {})) {
      const [yolAd, hn] = k.split('|');
      if (hn !== kapi) continue;
      const eslesti = parca.tip === 'sokak' ? sokakTamEslesirMi(yolAd, arananNo) : yolAd.includes(arananNo);
      if (eslesti) {
        const ilce = val[0] > 38.3995 ? 'Konak' : 'Karabağlar';
        return { lat: val[0], lng: val[1], ilce, mahalle: parca.mahalle || (ilce + ' (Bina No:' + kapi + ')'), gercekYol: val[2] };
      }
    }
  }

  // Tam sokak eslesmesi
  for (const [yolAd, val] of Object.entries(db.yollar || {})) {
    const eslesti = parca.tip === 'sokak' ? sokakTamEslesirMi(yolAd, arananNo) : yolAd.includes(arananNo);
    if (eslesti) {
      const ilce = val[0] > 38.3995 ? 'Konak' : 'Karabağlar';
      return { lat: val[0], lng: val[1], ilce, mahalle: parca.mahalle || ilce, gercekYol: val[2] };
    }
  }

  // Taksimli sokak yoksa ana sokaga (515/3 -> 515) bak
  if (parca.tip === 'sokak' && arananNo.includes('/')) {
    const anaNo = arananNo.split('/')[0];
    for (const [yolAd, val] of Object.entries(db.yollar || {})) {
      if (sokakTamEslesirMi(yolAd, anaNo)) {
        const ilce = val[0] > 38.3995 ? 'Konak' : 'Karabağlar';
        return { lat: val[0], lng: val[1], ilce, mahalle: parca.mahalle || (ilce + ' (' + anaNo + '. Sk Çevresi)'), gercekYol: val[2] };
      }
    }
  }
  return null;
}

const _sonMotor = noktaAtisiKoordinatBul;
noktaAtisiKoordinatBul = async function(parca) {
  const yerli = offlineVeridenBul(parca);
  if (yerli) {
    if (parca.tip === 'auto' && yerli.gercekYol) {
      parca.sadeBaslik = parca.kapi ? (yerli.gercekYol + ' No:' + parca.kapi) : yerli.gercekYol;
    }
    return yerli;
  }
  const res = await _sonMotor(parca);
  if (res && res.mahalle && res.mahalle.includes('Google Harita Hazır')) {
    return {
      lat: state.dukkan.lat,
      lng: state.dukkan.lng,
      ilce: parca.ilce || 'Konak / Karabağlar',
      mahalle: parca.mahalle || 'Google Harita Hazır'
    };
  }
  return res;
};

function getYandexKey() { return (localStorage.getItem("rota_yandex_key") || "").trim(); }

async function yandexIleBul(parca) {
  if (!getYandexKey() || getYandexKey().includes("BURAYA")) return null;
  const aktifler = state.bolgeler.filter(b => b.aktif);
  const yol = parca.sokak.replace(/\./g, "").trim();
  const kapi = parca.kapi ? (" No:" + parca.kapi) : "";
  const ilceMetin = parca.ilce || "";
  const sorgu = ["İzmir", ilceMetin, parca.mahalle, yol + kapi].filter(Boolean).join(", ");
  const uYx = "https://geocode-maps." + "yandex." + "ru/1.x/?";
  const p = new URLSearchParams({
    apikey: getYandexKey(),
    geocode: sorgu,
    format: "json",
    lang: "tr_TR",
    results: "5",
    ll: state.dukkan.lng + "," + state.dukkan.lat,
    spn: "0.08,0.08",
    rspn: "1"
  });
  try {
    const r = await fetch(uYx + p.toString());
    const d = await r.json();
    const list = d?.response?.GeoObjectCollection?.featureMember || [];
    for (const item of list) {
      const geo = item.GeoObject;
      const pos = geo?.Point?.pos;
      if (!pos) continue;
      const [lngStr, latStr] = pos.split(" ");
      const lat = parseFloat(latStr), lng = parseFloat(lngStr);
      const tamAd = geo?.metaDataProperty?.GeocoderMetaData?.text || "";
      const kontrol = aktif77MahalleIcindeMi("", tamAd, lat, lng);
      if (kontrol && kontrol.mah) {
        return { lat, lng, ilce: kontrol.ilce, mahalle: kontrol.mah };
      }
    }
  } catch (e) {}
  return null;
}

const _yandexOncesiMotor = noktaAtisiKoordinatBul;
noktaAtisiKoordinatBul = async function(parca) {
  const yx = await yandexIleBul(parca);
  if (yx) return yx;
  return await _yandexOncesiMotor(parca);
};

const _eskiYandexIleBul = yandexIleBul;
yandexIleBul = async function(parca) {
  const res = await _eskiYandexIleBul(parca);
  if (res) {
    res.mahalle = (res.mahalle || res.ilce) + ' • Yandex';
  }
  return res;
};

yandexIleBul = async function(parca) {
  if (!getYandexKey() || getYandexKey().includes("BURAYA")) return null;
  const yol = parca.sokak.replace(/\./g, "").trim();
  const kapi = parca.kapi ? (" No:" + parca.kapi) : "";
  const sorgular = [
    ["İzmir", parca.ilce, parca.mahalle, yol + kapi].filter(Boolean).join(", "),
    ["İzmir", "Konak", yol + kapi].join(", "),
    ["İzmir", "Karabağlar", yol + kapi].join(", ")
  ];
  const uYx = "https://geocode-maps." + "yandex." + "ru/1.x/?";
  for (const sorgu of sorgular) {
    const p = new URLSearchParams({
      apikey: getYandexKey(),
      geocode: sorgu,
      format: "json",
      lang: "tr_TR",
      results: "5",
      ll: "27.1050,38.3850",
      spn: "0.18,0.18",
      rspn: "1"
    });
    try {
      const r = await fetch(uYx + p.toString());
      const d = await r.json();
      const list = d?.response?.GeoObjectCollection?.featureMember || [];
      for (const item of list) {
        const geo = item.GeoObject;
        const pos = geo?.Point?.pos;
        if (!pos) continue;
        const [lngStr, latStr] = pos.split(" ");
        const lat = parseFloat(latStr), lng = parseFloat(lngStr);
        const tamAd = geo?.metaDataProperty?.GeocoderMetaData?.text || "";
        const kontrol = aktif77MahalleIcindeMi("", tamAd, lat, lng);
        if (kontrol && kontrol.mah) {
          return { lat, lng, ilce: kontrol.ilce, mahalle: kontrol.mah + " • Yandex" };
        }
      }
    } catch (e) {}
  }
  return null;
};

// 1. Harita uzerinde parmakla dokunulan noktayi 1. Rota (oncelikli) olarak ekle
if (map) {
  map.on('click', e => {
    if (e.originalEvent && e.originalEvent.target && e.originalEvent.target.tagName !== 'CANVAS') return;
    const lat = +e.lngLat.lat.toFixed(6), lng = +e.lngLat.lng.toFixed(6);
    const { km, yon } = mesafeVeYon(lat, lng);
    const ilce = lat > 38.3995 ? 'Konak' : 'Karabağlar';
    state.duraklar.unshift({
      id: Date.now(),
      baslik: 'Haritadan Seçilen Nokta',
      mahalle: ilce + ' (Manuel Pin)',
      ilce,
      lat,
      lng,
      yon,
      km
    });
    kaydet();
    haritaKatmanlariYukle();
    listeCiz();
    map.flyTo({ center: [lng, lat], zoom: 17, pitch: egim3d ? 48 : 0 });
    bildirim('📍 Seçilen nokta 1. Rota olarak başa alındı');
  });
}

// 2. Onayla butonuna basinca kutuyu ve zamanlayicilari kesin sifirla
adresOnayla = async function() {
  clearTimeout(onizlemeTimer);
  aramaToken++;
  const inp = document.getElementById('inp-adres');
  const metin = (inp?.value || '').trim();
  if (!metin) return bildirim('Sokak ve bina no yazın');

  let kayit = onizlemeSonuc;
  if (!kayit) {
    kayit = await canliAdresKontrol(true);
  }
  if (!kayit) return bildirim('Geçerli bir adres veya haritadan nokta seçin');

  state.duraklar.push({ id: Date.now(), ...kayit });
  const siraNo = state.duraklar.length;

  clearTimeout(onizlemeTimer);
  aramaToken++;
  if (inp) { inp.value = ''; inp.blur(); }
  onizlemeSonuc = null;
  onizlemeGuncelle('📌 Yeni sokak ve bina no girebilirsiniz', 'bekle');

  kaydet();
  haritaKatmanlariYukle();
  listeCiz();
  map.flyTo({ center: [kayit.lng, kayit.lat], zoom: 17, pitch: egim3d ? 48 : 0 });
  bildirim('✅ ' + siraNo + '. Rota eklendi: ' + kayit.baslik);
};

// 3. Gercek Bas-Konus: Basili tutunca dinler, birakinca aninda durur (dokununca calismaz)
let basiliTutuluyor = false, basiliGecikme = null;
basKonusBaslat = function(e) {
  if (e && e.cancelable) e.preventDefault();
  clearTimeout(basiliGecikme);
  basiliTutuluyor = true;
  basiliGecikme = setTimeout(() => {
    if (!basiliTutuluyor) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return bildirim('Ses tanıma desteklenmiyor');
    if (dinliyor) return;
    recog = new SR();
    recog.lang = 'tr-TR';
    recog.interimResults = true;
    recog.continuous = true;
    recog.onresult = ev => {
      if (!basiliTutuluyor) return;
      let m = '';
      for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0].transcript;
      m = sesFonetikDuzelt(m.replace(/\s*(?:taksim|bölü|bolu)\s*/gi, '/'));
      const inp = document.getElementById('inp-adres');
      if (inp) inp.value = m;
      adresInputTetikle();
    };
    recog.onend = () => {
      dinliyor = false;
      document.getElementById('btn-mik')?.classList.remove('dinliyor');
      if ((document.getElementById('inp-adres')?.value || '').trim()) canliAdresKontrol(false);
    };
    recog.onerror = () => {
      dinliyor = false;
      document.getElementById('btn-mik')?.classList.remove('dinliyor');
    };
    try {
      dinliyor = true;
      document.getElementById('btn-mik')?.classList.add('dinliyor');
      if (navigator.vibrate) navigator.vibrate(30);
      recog.start();
    } catch (err) { dinliyor = false; }
  }, 280);
};

basKonusBitir = function(e) {
  if (e && e.cancelable) e.preventDefault();
  basiliTutuluyor = false;
  clearTimeout(basiliGecikme);
  if (recog && dinliyor) {
    try { recog.stop(); } catch (err) {}
    dinliyor = false;
    document.getElementById('btn-mik')?.classList.remove('dinliyor');
  }
};

function taksimTemizle(metin) {
  return (metin || '')
    .replace(/\s*(?:taksim|Taksim|TAKSİM|bölü|bolu|slash)\s*/gi, '/')
    .replace(/\/+/g, '/');
}

// Eski tum buton olaylarini temizle ve gercek Bas-Konus bagla
(function() {
  const eskiBtn = document.getElementById('btn-mik');
  if (!eskiBtn) return;
  const yeniBtn = eskiBtn.cloneNode(true);
  yeniBtn.removeAttribute('onpointerdown');
  yeniBtn.removeAttribute('onpointerup');
  yeniBtn.removeAttribute('onpointercancel');
  yeniBtn.style.touchAction = 'none';
  yeniBtn.style.userSelect = 'none';
  eskiBtn.parentNode.replaceChild(yeniBtn, eskiBtn);

  let basili = false, baslaTmr = null;

  function basla(e) {
    if (e && e.cancelable) e.preventDefault();
    clearTimeout(baslaTmr);
    basili = true;
    baslaTmr = setTimeout(() => {
      if (!basili) return;
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return bildirim('Ses tanıma desteklenmiyor');
      try { if (recog) recog.abort(); } catch (err) {}
      recog = new SR();
      recog.lang = 'tr-TR';
      recog.interimResults = true;
      recog.continuous = true;
      recog.onresult = ev => {
        if (!basili) return;
        let m = '';
        for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0].transcript;
        m = sesFonetikDuzelt(taksimTemizle(m));
        const inp = document.getElementById('inp-adres');
        if (inp) inp.value = m;
        adresInputTetikle();
      };
      recog.onend = () => {
        dinliyor = false;
        yeniBtn.classList.remove('dinliyor');
        const val = (document.getElementById('inp-adres')?.value || '').trim();
        if (val) canliAdresKontrol(false);
      };
      recog.onerror = () => {
        dinliyor = false;
        yeniBtn.classList.remove('dinliyor');
      };
      try {
        dinliyor = true;
        yeniBtn.classList.add('dinliyor');
        if (navigator.vibrate) navigator.vibrate(35);
        recog.start();
      } catch (err) { dinliyor = false; }
    }, 250);
  }

  function bitir(e) {
    if (e && e.cancelable) e.preventDefault();
    basili = false;
    clearTimeout(baslaTmr);
    yeniBtn.classList.remove('dinliyor');
    if (recog && dinliyor) {
      dinliyor = false;
      try { recog.stop(); } catch (err) { try { recog.abort(); } catch (e2) {} }
    }
  }

  yeniBtn.addEventListener('touchstart', basla, { passive: false });
  yeniBtn.addEventListener('touchend', bitir, { passive: false });
  yeniBtn.addEventListener('touchcancel', bitir, { passive: false });
  yeniBtn.addEventListener('mousedown', basla);
  yeniBtn.addEventListener('mouseup', bitir);
  yeniBtn.addEventListener('mouseleave', bitir);
})();

adresInputTetikle = function() {
  const inp = document.getElementById('inp-adres');
  if (inp) {
    const duz = taksimTemizle(inp.value);
    if (duz !== inp.value) inp.value = duz;
  }
  clearTimeout(onizlemeTimer);
  onizlemeTimer = setTimeout(() => canliAdresKontrol(false), 450);
};

let silOnayBekliyor = false, silOnayTimer = null;
tumunuTemizle = function() {
  if (!state.duraklar.length) return;
  const btn = document.querySelector('button[onclick="tumunuTemizle()"]');
  if (!silOnayBekliyor) {
    silOnayBekliyor = true;
    if (btn) {
      btn._eskiHtml = btn.innerHTML;
      btn.innerHTML = '⚠️ Sil?';
      btn.style.background = '#dc2626';
      btn.style.color = '#fff';
      btn.style.fontSize = '11px';
      btn.style.fontWeight = '900';
      btn.style.width = 'auto';
      btn.style.padding = '0 10px';
    }
    bildirim('⚠️ Tüm rotaları silmek için 3 sn içinde tekrar basın');
    clearTimeout(silOnayTimer);
    silOnayTimer = setTimeout(() => {
      silOnayBekliyor = false;
      if (btn && btn._eskiHtml) {
        btn.innerHTML = btn._eskiHtml;
        btn.style.background = '';
        btn.style.color = '';
        btn.style.width = '';
        btn.style.padding = '';
      }
    }, 3000);
    return;
  }
  clearTimeout(silOnayTimer);
  silOnayBekliyor = false;
  if (btn && btn._eskiHtml) {
    btn.innerHTML = btn._eskiHtml;
    btn.style.background = '';
    btn.style.color = '';
    btn.style.width = '';
    btn.style.padding = '';
  }
  state.duraklar = [];
  kaydet();
  haritaKatmanlariYukle();
  listeCiz();
  bildirim('🗑️ Tüm rotalar silindi');
};

let onizlemeMarker = null;
function onizlemePiniKaldir() {
  if (onizlemeMarker) { onizlemeMarker.remove(); onizlemeMarker = null; }
}
function onizlemePiniGoster(lat, lng) {
  onizlemePiniKaldir();
  if (!map) return;
  const el = document.createElement('div');
  el.textContent = '?';
  el.style.cssText = 'width:34px;height:34px;border-radius:50%;background:rgba(14,165,233,0.45);color:#fff;font-weight:900;font-size:18px;border:2.5px dashed #38bdf8;display:flex;align-items:center;justify-content:center;box-shadow:0 0 18px #38bdf8;pointer-events:none';
  onizlemeMarker = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
}

const _canliOnceki = canliAdresKontrol;
canliAdresKontrol = async function(aninda) {
  onizlemePiniKaldir();
  const res = await _canliOnceki(aninda);
  if (res && !aninda) onizlemePiniGoster(res.lat, res.lng);
  return res;
};

const _onaylaOnceki = adresOnayla;
adresOnayla = async function() {
  onizlemePiniKaldir();
  await _onaylaOnceki();
};

(function() {
  const b = document.querySelector('.aksiyon-row button:last-child');
  if (!b) return;
  const yeni = b.cloneNode(true);
  yeni.removeAttribute('onclick');
  b.parentNode.replaceChild(yeni, b);
  let onay = false, tmr = null;
  const eskiHtml = yeni.innerHTML;
  yeni.addEventListener('click', () => {
    if (!state.duraklar.length) return;
    if (!onay) {
      onay = true;
      yeni.textContent = 'Sil?';
      yeni.style.background = '#dc2626';
      yeni.style.color = '#fff';
      yeni.style.padding = '0 10px';
      bildirim('Tum rotalari silmek icin 3 sn icinde tekrar basin');
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        onay = false;
        yeni.innerHTML = eskiHtml;
        yeni.style.background = '';
        yeni.style.color = '';
        yeni.style.padding = '';
      }, 3000);
      return;
    }
    clearTimeout(tmr);
    onay = false;
    yeni.innerHTML = eskiHtml;
    yeni.style.background = '';
    yeni.style.color = '';
    yeni.style.padding = '';
    state.duraklar = [];
    onizlemePiniKaldir();
    kaydet();
    haritaKatmanlariYukle();
    listeCiz();
    bildirim('Tum rotalar silindi');
  });
})();

(function() {
  const b = document.querySelector('.aksiyon-row button:last-child');
  if (!b) return;
  const yeni = b.cloneNode(true);
  yeni.removeAttribute('onclick');
  b.parentNode.replaceChild(yeni, b);
  let onay = false, tmr = null;
  const eskiHtml = yeni.innerHTML;

  yeni.addEventListener('click', () => {
    const inp = document.getElementById('inp-adres');
    const kutuDolu = inp && inp.value.trim().length > 0;

    // 1. Liste bossa sadece kutuyu ve mavi ? onizleme pinini hemen temizle
    if (!state.duraklar.length) {
      if (inp) inp.value = '';
      onizlemeSonuc = null;
      onizlemePiniKaldir();
      onizlemeGuncelle('Sokak ve bina no yazin...', 'bekle');
      bildirim('Giris kutusu temizlendi');
      return;
    }

    // 2. Listede rota varsa 2 adimli onay ile hepsini sil
    if (!onay) {
      onay = true;
      yeni.textContent = 'Sil?';
      yeni.style.background = '#dc2626';
      yeni.style.color = '#fff';
      yeni.style.padding = '0 10px';
      bildirim('Tum rotalari silmek icin 3 sn icinde tekrar basin');
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        onay = false;
        yeni.innerHTML = eskiHtml;
        yeni.style.background = '';
        yeni.style.color = '';
        yeni.style.padding = '';
      }, 3000);
      return;
    }

    clearTimeout(tmr);
    onay = false;
    yeni.innerHTML = eskiHtml;
    yeni.style.background = '';
    yeni.style.color = '';
    yeni.style.padding = '';
    if (inp) inp.value = '';
    onizlemeSonuc = null;
    state.duraklar = [];
    onizlemePiniKaldir();
    onizlemeGuncelle('Sokak ve bina no yazin...', 'bekle');
    kaydet();
    haritaKatmanlariYukle();
    listeCiz();
    bildirim('Tum rotalar silindi');
  });
})();

(function() {
  const b = document.querySelector('.aksiyon-row button:last-child');
  if (!b) return;
  const yeni = b.cloneNode(true);
  yeni.removeAttribute('onclick');
  b.parentNode.replaceChild(yeni, b);
  let onay = false, tmr = null;
  const eskiHtml = yeni.innerHTML;

  yeni.addEventListener('click', () => {
    const inp = document.getElementById('inp-adres');
    const kutuDolu = inp && inp.value.trim().length > 0;
    if (!state.duraklar.length && !kutuDolu && !onizlemeMarker) return;

    if (!onay) {
      onay = true;
      yeni.textContent = 'Sil?';
      yeni.style.background = '#dc2626';
      yeni.style.color = '#fff';
      yeni.style.padding = '0 10px';
      bildirim('Silmek icin 3 sn icinde tekrar basin');
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        onay = false;
        yeni.innerHTML = eskiHtml;
        yeni.style.background = '';
        yeni.style.color = '';
        yeni.style.padding = '';
      }, 3000);
      return;
    }

    clearTimeout(tmr);
    onay = false;
    yeni.innerHTML = eskiHtml;
    yeni.style.background = '';
    yeni.style.color = '';
    yeni.style.padding = '';
    if (inp) inp.value = '';
    onizlemeSonuc = null;
    state.duraklar = [];
    onizlemePiniKaldir();
    onizlemeGuncelle('Sokak ve bina no yazin...', 'bekle');
    kaydet();
    haritaKatmanlariYukle();
    listeCiz();
    bildirim('Temizlendi');
  });
})();

const _eskiAyarCiz = ayarCiz;
ayarCiz = function() {
  _eskiAyarCiz();
  const mevcutKey = localStorage.getItem("rota_yandex_key") || "";
  const kutu = document.createElement("div");
  kutu.style.cssText = "background:#0b1120;border:1.5px solid #334155;border-radius:14px;padding:12px;margin-top:10px";
  kutu.innerHTML = `
    <div style="font-size:12px;font-weight:900;color:#38bdf8;margin-bottom:8px">🔑 YANDEX API ANAHTARI</div>
    <input id="ayar-yandex-key" type="text" value="${mevcutKey}" placeholder="Yandex Geocoder API anahtarinizi girin..." style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:9px;padding:10px;color:#fff;font-size:12px;font-weight:700;margin-bottom:8px;outline:none" />
    <button onclick="yandexKeyKaydet()" style="width:100%;background:#0284c7;color:#fff;border:none;border-radius:9px;padding:10px;font-weight:900;font-size:13px;cursor:pointer">💾 API Anahtarini Kaydet</button>
  `;
  document.getElementById("icerik-ayar")?.appendChild(kutu);
};

function yandexKeyKaydet() {
  const v = (document.getElementById("ayar-yandex-key")?.value || "").trim();
  localStorage.setItem("rota_yandex_key", v);
  bildirim(v ? "✅ Yandex API anahtari kaydedildi" : "API anahtari temizlendi");
}
