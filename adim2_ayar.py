p = "/data/data/com.termux/files/home/rotaizmir/app.js"
t = open(p, encoding="utf-8").read()

i1 = t.find("function ayarCiz()")
i2 = t.find("function sekmeAc(")

yeni_ayar = '''function ayarCiz() {
  document.getElementById('icerik-ayar').innerHTML = `
    <div style="background:#0b1120;border:1.5px solid #334155;border-radius:14px;padding:12px">
      <div style="font-size:12px;font-weight:900;color:#f87171;margin-bottom:10px;letter-spacing:.4px">📍 DÜKKAN KONUM</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
        <input id="ayar-lat" type="number" step="any" value="${state.dukkan.lat}" placeholder="Enlem" style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:9px;padding:10px;color:#fff;font-size:13px;font-weight:800;outline:none" />
        <input id="ayar-lng" type="number" step="any" value="${state.dukkan.lng}" placeholder="Boylam" style="width:100%;background:#1e293b;border:1px solid #334155;border-radius:9px;padding:10px;color:#fff;font-size:13px;font-weight:800;outline:none" />
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button onclick="ayarGpsAl()" style="background:#1d4ed8;color:#fff;border:none;border-radius:9px;padding:11px;font-weight:900;font-size:13px;cursor:pointer">📡 GPS Al</button>
        <button onclick="ayarKonumKaydet()" style="background:#16a34a;color:#fff;border:none;border-radius:9px;padding:11px;font-weight:900;font-size:13px;cursor:pointer">💾 Kaydet</button>
      </div>
    </div>
  `;
}

function ayarGpsAl() {
  if (!navigator.geolocation) return bildirim('GPS desteklenmiyor');
  bildirim('📡 GPS konumu alınıyor...');
  navigator.geolocation.getCurrentPosition(p => {
    document.getElementById('ayar-lat').value = p.coords.latitude.toFixed(6);
    document.getElementById('ayar-lng').value = p.coords.longitude.toFixed(6);
    bildirim('📍 GPS alındı, Kaydet butonuna basın');
  }, () => bildirim('GPS izni alınamadı'), { enableHighAccuracy: true });
}

function ayarKonumKaydet() {
  const lat = parseFloat(document.getElementById('ayar-lat').value);
  const lng = parseFloat(document.getElementById('ayar-lng').value);
  if (isNaN(lat) || isNaN(lng)) return bildirim('Geçerli koordinat girin');
  state.dukkan = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), ad: 'Dükkan Merkezi' };
  kaydet();
  if (typeof haritaKatmanlariYukle === 'function') haritaKatmanlariYukle();
  if (typeof haritaOdakla === 'function') haritaOdakla();
  bildirim('✅ Dükkan konumu kaydedildi');
}

'''

if i1 != -1 and i2 != -1:
    open(p, "w", encoding="utf-8").write(t[:i1] + yeni_ayar + t[i2:])
    print("✅ AYAR SEKMESİ GÜNCELLENDİ!")
else:
    print("HATA:", i1, i2)
