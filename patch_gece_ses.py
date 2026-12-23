p = "/data/data/com.termux/files/home/rotaizmir/app.js"
t = open(p, encoding="utf-8").read()

# 1. Gece 3D haritasini sifir API key isteyen OSM koyu kontrast katmanina bagla
u_osm = "https://tile." + "openstreetmap." + "org/{z}/{x}/{y}.png"
t = t.replace("https://cartocdn.com{z}/{x}/{y}.png", u_osm)
t = t.replace(
    '{ id: "dl", type: "raster", source: "d" }',
    '{ id: "dl", type: "raster", source: "d", paint: { "raster-brightness-max": 0.45, "raster-saturation": -0.6, "raster-contrast": 0.35 } }'
)

# 2. Akilli Turkce Sesli Sokak & Kapi No Ayristirici + Mahalle Eslestirme
i1 = t.index("function sokakKapiAyir(ham)")
i2 = t.index("async function adresOnayla()")

yeni_ses_geo = '''function trSayiCevir(s) {
  const b = {bir:1,iki:2,üç:3,uc:3,dört:4,dort:4,beş:5,bes:5,altı:6,alti:6,yedi:7,sekiz:8,dokuz:9};
  const o = {on:10,yirmi:20,otuz:30,kırk:40,kirk:40,elli:50,altmış:60,altmis:60,yetmiş:70,yetmis:70,seksen:80,doksan:90};
  return s.replace(/\\b(yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\\s+(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\\b/gi, (_, x, y) => String(o[x.toLowerCase()] + b[y.toLowerCase()]))
          .replace(/\\b(on|yirmi|otuz|kırk|kirk|elli|altmış|altmis|yetmiş|yetmis|seksen|doksan)\\b/gi, (_, x) => String(o[x.toLowerCase()]))
          .replace(/\\b(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz)\\b/gi, (_, x) => String(b[x.toLowerCase()]));
}

function sokakKapiAyir(ham) {
  let t = trSayiCevir(ham.trim()).replace(/numara|no[:\\.]?|bina|kapı|kapi/gi, ' No:');
  let bulunanMah = '';
  for (const b of state.bolgeler.filter(x => x.aktif)) {
    const pasif = b.pasifMahalleler || [];
    for (const m of b.mahalleler) {
      if (!pasif.includes(m) && t.toLowerCase().includes(m.toLowerCase())) {
        bulunanMah = m;
        t = t.replace(new RegExp(m + '\\\\s*(mahallesi|mah\\\\.?)?', 'gi'), '').trim();
        break;
      }
    }
    if (bulunanMah) break;
  }
  const kapiM = t.match(/No:\\s*(\\d+[a-zA-Z]?)|(?:sokak|sk|cadde|cd)\\s+(\\d+[a-zA-Z]?)\\b/i);
  const kapi = kapiM ? (kapiM[1] || kapiM[2]) : '';
  const sokM = t.match(/(\\d+(?:\\/\\d+)?)\\s*(?:sokak|sk)?/i);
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

'''

open(p, "w", encoding="utf-8").write(t[:i1] + yeni_ses_geo + t[i2:])
print("GECE HARITASI & AKILLI SES MOTORU OK")
