p = "/data/data/com.termux/files/home/rotaizmir/app.js"
t = open(p, encoding="utf-8").read()

i1 = t.index("function bolgeCiz()")
i2 = t.index("function ayarCiz()")

yeni_bolge = '''let acikIlceIdx = 0;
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
              return `<button onclick="mahalleToggle(${idx}, '${m.replace(/'/g,"\\\\'")}')" style="background:${kapali?'#0f172a':'#064e3b'};color:${kapali?'#64748b':'#6ee7b7'};border:1px solid ${kapali?'#334155':'#10b981'};border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;text-decoration:${kapali?'line-through':'none'}">${kapali?'✕':'✓'} ${m}</button>`;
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

'''
open(p, "w", encoding="utf-8").write(t[:i1] + yeni_bolge + t[i2:])
print("BOLGE & MAHALLE YONETIMI OK")
