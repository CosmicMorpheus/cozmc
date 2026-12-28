"""Build one self-contained review page from a prepared output folder and the renderer kit.
Usage: make_offline_preview.py PREPARED_OUT KIT_DIR NEW_HTML   (writes only NEW_HTML, exclusive create)
The page carries its own images and scripts and loads nothing from anywhere else.
"""
import base64, json, sys, html
from pathlib import Path

out, kit, dest = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
public = out / "public"
catalog = json.loads((public / "catalog.json").read_text("utf-8"))
prep = json.loads((out / "PREPARATION.json").read_text("utf-8"))

def uri(path, kind):
    return "data:%s;base64,%s" % (kind, base64.b64encode(path.read_bytes()).decode("ascii"))

def variant(art, width):
    for v in art["variants"]:
        if v["width"] == width:
            return public / v["src"].lstrip("/")
    raise SystemExit("variant missing")

cards = []
for art in catalog["artworks"]:
    cards.append({
        "id": art["id"], "sign": art.get("sign", ""), "title": art["title"], "label": art.get("cardLabel") or art["title"],
        "alt": art["image"]["alt"], "version": art["approvedVersion"], "seed": int(art["masterSha256"][:8], 16),
        "art": uri(variant(art, 960), "image/webp"),
    })
data = {
    "collection": catalog["collection"]["name"], "series": catalog["collection"]["series"],
    "version": catalog["collection"]["version"], "artist": catalog["collection"]["artist"],
    "signature": uri(public / catalog["signature"]["src"].lstrip("/"), catalog["signature"]["mediaType"]),
    "effects": catalog["holo"]["effects"], "status": prep["status"], "cards": cards,
}
assets = {n: uri(kit / "assets" / n, "image/png") for n in ("cozmc-holographic-card.png", "cozmc-logo-seamed.png")}
safe = lambda obj: json.dumps(obj).replace("<", "\\u003c")
kit_js = "\n;".join((kit / n).read_text("utf-8") for n in ("galaxy.js", "nebula.js", "cozmc-card.js")).replace("</script", "<\\/script")
page = (Path(__file__).with_name("offline_preview_template.html")).read_text("utf-8")
page = page.replace("/*ASSETS*/", safe(assets)).replace("/*DATA*/", safe(data)).replace("/*KIT*/", kit_js)
page = page.replace("<!--TITLE-->", html.escape("%s · %s · review preview" % (data["collection"], data["artist"])))
with open(dest, "x", encoding="utf-8") as f:
    f.write(page)
print(dest, dest.stat().st_size)
