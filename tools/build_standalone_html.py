#!/usr/bin/env python3
"""
Bouwt een volledig zelfstandig (single-file) HTML-bestand van LAN-PLAN
zonder externe CDNs of fetch()-calls, zodat het direct in elke browser of
artifact-preview draait.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

JS_FILES = [
    "js/engine/rng.js",
    "js/engine/lan/ipv4.js",
    "js/engine/lan/state.js",
    "js/engine/lan/progress.js",
    "js/engine/lan/simulator.js",
    "js/engine/lan/hints.js",
    "js/engine/lan/scoring.js",
    "js/engine/lan/iosGenerator.js",
    "js/engine/lan/generator.js",
    "js/engine/lan/storage.js",
    "js/ui/lan/lanAudio.js",
    "js/ui/lan/ccnaIcons.js",
    "js/ui/lan/iosInspectorView.js",
    "js/ui/lan/velddossierView.js",
    "js/ui/lan/controlsView.js",
    "js/ui/lan/worldMapView.js",
    "js/ui/lan/workbenchView.js",
    "js/ui/lan/lanOverlay.js",
]


def strip_esm(code: str) -> str:
    code = re.sub(
        r'^\s*import\s+[\s\S]*?from\s+[\'"][^\'"]+[\'"];?\s*$',
        "",
        code,
        flags=re.MULTILINE,
    )
    code = re.sub(
        r"^\s*export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)",
        "",
        code,
        flags=re.MULTILINE,
    )
    return code.strip()


def build_html() -> str:
    css = (ROOT / "css/lan.css").read_text(encoding="utf-8")
    worlds = json.loads((ROOT / "data/lan/worlds.json").read_text(encoding="utf-8"))
    levels = json.loads((ROOT / "data/lan/levels.json").read_text(encoding="utf-8"))
    for lvl in levels:
        lvl.pop("referenceSolution", None)
    devices = json.loads((ROOT / "data/lan/devices.json").read_text(encoding="utf-8"))

    parts = [
        f"const INLINE_WORLDS = {json.dumps(worlds, ensure_ascii=False, separators=(',', ':'))};",
        f"const INLINE_LEVELS = {json.dumps(levels, ensure_ascii=False, separators=(',', ':'))};",
        f"const INLINE_DEVICES = {json.dumps(devices, ensure_ascii=False, separators=(',', ':'))};",
    ]

    for rel in JS_FILES:
        cleaned = strip_esm((ROOT / rel).read_text(encoding="utf-8"))
        if rel == "js/ui/lan/lanOverlay.js":
            cleaned = re.sub(r"async function loadJson[\s\S]*?\n\}\n", "", cleaned)
            cleaned = cleaned.replace(
                """  const [worlds, levels, devicesCatalog] = await Promise.all([
    loadJson('../../../data/lan/worlds.json'),
    loadJson('../../../data/lan/levels.json'),
    loadJson('../../../data/lan/devices.json'),
  ]);""",
                "  const worlds = INLINE_WORLDS;\n  const levels = INLINE_LEVELS;\n  const devicesCatalog = INLINE_DEVICES;",
            )
        parts.append(f"// ===== {rel} =====\n{cleaned}")

    parts.append(
        """
(function bootLanPlanStandalone() {
  const rootEl = document.getElementById('lan-plan-root');
  mountLanPlan(rootEl).catch((err) => {
    rootEl.innerHTML =
      '<div style="padding:24px;font-family:sans-serif;color:#b91c1c"><h2>Kon Logical LAN-PLAN niet starten</h2><pre>' +
      String(err && err.stack ? err.stack : err) +
      '</pre></div>';
  });
})();
"""
    )

    bundle_js = "\n\n".join(parts)
    # Voorkom vroegtijdige script-sluiting
    bundle_js = bundle_js.replace("</script>", "<\\/script>")

    return f"""<!-- Logical LAN-PLAN Standalone Build -->
<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Logical LAN-PLAN</title>
  <link
    rel="icon"
    type="image/svg+xml"
    href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%231d2118' stroke='%23c9a24b' stroke-width='2'/%3E%3Ctext x='16' y='20' text-anchor='middle' font-family='Georgia,serif' font-weight='700' font-size='11' fill='%23e2c26f'%3ELAN%3C/text%3E%3C/svg%3E"
  />
  <style>
{css}
  </style>
</head>
<body>
  <div id="lan-plan-root"></div>
  <script>
{bundle_js}
  </script>
</body>
</html>
"""


def main() -> None:
    html = build_html()
    out_path = ROOT / "lan-plan-standalone.html"
    out_path.write_text(html, encoding="utf-8")
    print(f"OK: {out_path} gegenereerd ({len(html)} tekens).")


if __name__ == "__main__":
    main()
