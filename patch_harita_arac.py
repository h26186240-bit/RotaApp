p = "/data/data/com.termux/files/home/rotaizmir/app.js"
t = open(p, encoding="utf-8").read()

i1 = t.index("function stilOlustur(mod)")
i2 = t.index("function dairePoligon")
u_osm = "https://tile." + "openstreetmap." + "org/{z}/{x}/{y}.png"
u_uydu = "https://server." + "arcgisonline." + "com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
u_etiket = "https://services." + "arcgisonline." + "com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
u_mb = "https://api." + "mapbox." + "com/styles/v1/mapbox/navigation-night-v1?access_token="

yeni_stil = f"""function stilOlustur(mod) {{
  if (mod === "uydu") return {{ version: 8, sources: {{ u: {{ type: "raster", tiles: ["{u_uydu}"], tileSize: 256, maxzoom: 18 }}, e: {{ type: "raster", tiles: ["{u_etiket}"], tileSize: 256, maxzoom: 18 }} }}, layers: [{{ id: "ul", type: "raster", source: "u" }}, {{ id: "el", type: "raster", source: "e" }}] }};
  if (mod === "mapbox") return state.mapboxToken ? "{u_mb}" + state.mapboxToken : {{ version: 8, sources: {{ g: {{ type: "raster", tiles: ["{u_osm}"], tileSize: 256, maxzoom: 19 }} }}, layers: [{{ id: "gl", type: "raster", source: "g", paint: {{ "raster-brightness-max": 0.42, "raster-saturation": -0.5, "raster-contrast": 0.35 }} }}] }};
  return {{ version: 8, sources: {{ v: {{ type: "raster", tiles: ["{u_osm}"], tileSize: 256, maxzoom: 19 }} }}, layers: [{{ id: "vl", type: "raster", source: "v" }}] }};
}}
"""
t = t[:i1] + yeni_stil + t[i2:]

arac_kod = '''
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
'''

if "function egimToggle" not in t:
    t = t.replace("function pinleriCiz()", arac_kod + "\nfunction pinleriCiz()", 1)

t = t.replace(
    "canliGps = { lat: p.coords.latitude, lng: p.coords.longitude };",
    "canliGps = { lat: p.coords.latitude, lng: p.coords.longitude, heading: p.coords.heading }; kuryeGpsCiz();"
)
open(p, "w", encoding="utf-8").write(t)
print("HARITA ARACLARI & CEKMECE TAMAM")
