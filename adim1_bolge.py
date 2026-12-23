p = "/data/data/com.termux/files/home/rotaizmir/app.js"
t = open(p, encoding="utf-8").read()

i1 = t.find("let acikIlceIdx")
if i1 == -1:
    i1 = t.find("function bolgeCiz()")
i2 = t.find("function ayarCiz()")

yeni_bolge = '''let seciliIlceIdx = 0;
function bolgeCiz() {
  if (!state.bolgeler[seciliIlceIdx]) seciliIlceIdx = 0;
  const secili = state.bolgeler[seciliIlceIdx];
  if (!secili.pasifMahalleler) secili.pasifMahalleler = [];
  const ara = (document.getElementById('mah-ara')?.value || '').toLocaleLowerCase('tr-TR').trim();
  const mahList = secili.mahalleler.filter(m => !ara || m.toLocaleLowerCase('tr-TR').includes(ara));

  document.getElementById('icerik-bolge').innerHTML = `
    <div style="background:#0b1120;border:1px solid #1e293b;border-radius:12px;padding:10px;margin-bottom:10px">
      <div style="font-size:11px;font-weight:900;color:#38bdf8;margin-bottom:8px">🗺️ İLÇELER</div>
      <div style="display:flex;gap:6px;margin-bottom:8px">
        <input id="yeni-ilce-ad" placeholder="Yeni İlçe" style="flex:1;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px 10px;color:#fff;font-size:12px;outline:none" />
        <button onclick="yeniBolgeEkle()" style="background:#16a34a;color:#fff;border:none;border-radius:8px;padding:0 14px;font-weight:900;font-size:12px;cursor:pointer">+ Ekle</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${state.bolgeler.map((b, idx) => `
          <button onclick="bolgeToggle(${idx})" style="background:${b.aktif ? '#064e3b' : '#1e293b'};color:${b.aktif ? '#6ee7b7' : '#64748b'};border:1.5px solid ${b.aktif ? '#22c55e' : '#334155'};border-radius:8px;padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;text-decoration:${b.aktif ? 'none' : 'line-through'}">
            ${b.aktif ? '✅' : '⛔'} ${b.ad}
          </button>
        `).join('')}
      </div>
    </div>

    <div style="background:#0b1120;border:1px solid #1e293b;border-radius:12px;padding:10px">
      <div style="font-size:11px;font-weight:900;color:#fbbf24;margin-bottom:8px">🏘️ MAHALLELER (${secili.mahalleler.length - secili.pasifMahalleler.length}/${secili.mahalleler.length} Aktif)</div>
      <div style="display:flex;gap:6px;margin-bottom:8px">
        <select onchange="seciliIlceIdx=Number(this.value);bolgeCiz()" style="background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:8px;font-size:12px;font-weight:800;outline:none">
          ${state.bolgeler.map((b, idx) => `<option value="${idx}" ${idx===seciliIlceIdx?'selected':''}>${b.ad}</option>`).join('')}
        </select>
        <input id="yeni-mah-ad" placeholder="Yeni Mahalle" style="flex:1;min-width:0;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px 10px;color:#fff;font-size:12px;outline:none" />
        <button onclick="mahalleEkle(${seciliIlceIdx})" style="background:#f59e0b;color:#000;border:none;border-radius:8px;padding:0 12px;font-weight:900;font-size:12px;cursor:pointer">+ Ekle</button>
      </div>
      <input id="mah-ara" value="${document.getElementById('mah-ara')?.value || ''}" oninput="bolgeCiz()" placeholder="🔍 Mahalle ara..." style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:8px 10px;color:#fff;font-size:12px;margin-bottom:8px;outline:none" />
      <div style="display:flex;flex-direction:column;gap:5px;max-height:230px;overflow-y:auto">
        ${mahList.map(m => {
          const pasif = secili.pasifMahalleler.includes(m);
          return `
            <div onclick="mahalleToggle(${seciliIlceIdx}, '${m.replace(/'/g, "\\'")}')" style="display:flex;justify-content:space-between;align-items:center;background:#111827;border:1px solid ${pasif ? '#1f2937' : '#065f46'};border-radius:8px;padding:8px 10px;cursor:pointer">
              <div style="font-size:12px;font-weight:800;color:${pasif ? '#64748b' : '#f8fafc'};text-decoration:${pasif ? 'line-through' : 'none'}">${m} <span style="color:#64748b;font-weight:600">(${secili.ad})</span></div>
              <span style="background:${pasif ? '#334155' : '#16a34a'};color:#fff;border-radius:6px;padding:4px 10px;font-size:10px;font-weight:900">${pasif ? 'PASİF' : 'AKTİF'}</span>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function bolgeToggle(idx) {
  state.bolgeler[idx].aktif = !state.bolgeler[idx].aktif;
  kaydet(); haritaKatmanlariYukle(); bolgeCiz();
}
function mahalleToggle(idx, mah) {
  const b = state.bolgeler[idx];
  if (!b.pasifMahalleler) b.pasifMahalleler = [];
  if (b.pasifMahalleler.includes(mah)) b.pasifMahalleler = b.pasifMahalleler.filter(x => x !== mah);
  else b.pasifMahalleler.push(mah);
  kaydet(); bolgeCiz();
}
function mahalleEkle(idx) {
  const inp = document.getElementById('yeni-mah-ad');
  const v = inp.value.trim(); if (!v) return;
  if (!state.bolgeler[idx].mahalleler.includes(v)) state.bolgeler[idx].mahalleler.unshift(v);
  inp.value = ''; kaydet(); bolgeCiz(); bildirim(v + ' eklendi');
}
function yeniBolgeEkle() {
  const inp = document.getElementById('yeni-ilce-ad');
  const ad = inp.value.trim(); if (!ad) return;
  state.bolgeler.push({ id: 'b_' + Date.now(), ad, aktif: true, lat: state.dukkan.lat, lng: state.dukkan.lng, yaricapKm: 6, mahalleler: [], pasifMahalleler: [] });
  seciliIlceIdx = state.bolgeler.length - 1;
  inp.value = ''; kaydet(); haritaKatmanlariYukle(); bolgeCiz(); bildirim(ad + ' eklendi');
}

'''

if i1 != -1 and i2 != -1:
    open(p, "w", encoding="utf-8").write(t[:i1] + yeni_bolge + t[i2:])
    print("✅ ADIM 1 TAMAM: İlçe & Mahalle arayüzü ve + Ekle butonları eklendi!")
else:
    print("HATA:", i1, i2)
