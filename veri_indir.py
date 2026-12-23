import urllib.request, urllib.parse, json

print("⏳ Karabağlar & Konak tüm sokak, cadde ve kapı numaraları indiriliyor...")
q = """
[out:json][timeout:45];
(
  way["highway"]["name"](38.3480,27.0620,38.4165,27.1435);
  node["addr:housenumber"]["addr:street"](38.3480,27.0620,38.4165,27.1435);
  way["addr:housenumber"]["addr:street"](38.3480,27.0620,38.4165,27.1435);
);
out center;
"""
req = urllib.request.Request(
    "https://overpass-api.de/api/interpreter",
    data=("data=" + urllib.parse.quote(q)).encode("utf-8"),
    headers={"User-Agent": "RotaIzmirOffline/1.0"}
)
with urllib.request.urlopen(req, timeout=60) as resp:
    data = json.loads(resp.read().decode("utf-8"))

yollar = {}
kapilar = {}

for el in data.get("elements", []):
    c = el.get("center") or ({"lat": el["lat"], "lon": el["lon"]} if "lat" in el else None)
    if not c:
        continue
    tags = el.get("tags", {})
    lat, lng = round(c["lat"], 6), round(c["lon"], 6)

    if "addr:housenumber" in tags and "addr:street" in tags:
        st = tags["addr:street"].strip()
        hn = tags["addr:housenumber"].strip().upper()
        kapilar[f"{st.lower()}|{hn}"] = [lat, lng, st]
    elif "name" in tags:
        nm = tags["name"].strip()
        key = nm.lower()
        if key not in yollar:
            yollar[key] = [lat, lng, nm]

cikti = {
    "yollar": yollar,
    "kapilar": kapilar
}
with open("/data/data/com.termux/files/home/rotaizmir/offline_sokaklar.js", "w", encoding="utf-8") as f:
    f.write("window.OFFLINE_IZMIR = " + json.dumps(cikti, ensure_ascii=False) + ";\n")

print(f"✅ İNDİRME TAMAM! {len(yollar)} sokak/cadde ve {len(kapilar)} kapı numarası telefonuna kaydedildi!")
