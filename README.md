# Logical LAN-PLAN

**Logical LAN-PLAN** is een interactieve, muisgestuurde casual microlearning-minigame voor netwerkplanning en -diagnose, ontworpen als los speelbare webapplicatie én als in-game overlay-module.

> **Alle rechten voorbehouden (geen open source).**
> Deze repository is openbaar deelbaar om in te zien, maar de broncode mag niet zonder uitdrukkelijke toestemming van de eigenaar worden gekopieerd, verspreid of commercieel hergebruikt.

## Inhoud & Spelopbouw
- **24 campagnelevels** verspreid over **4 werelden** (6 levels per wereld, opgebouwd volgens zaagtandcurve & *Kishōtenketsu* met *worked examples* en bruglevels):
  1. **Wereld 1 — Fysieke Laag & Basis-LAN** (*Werkposten*): Straight-Through, Cross-Over, Fiber, Console, Catalyst-poortstatus en Switch Beheer-IP (SVI).
  2. **Wereld 2 — Router, Gateway & Diagnose** (*Commandopost*): Inter-LAN routing, subnet-uitlijning, Default Gateways, Switch op afstand en 3-lagen storingsdiagnose.
  3. **Wereld 3 — IPv4 Subnetting & VLSM** (*Veldnetwerk*): Bit-grensschema (N/S/H), `/25`–`/30` blokken, VLSM op maat en point-to-point `/30`-links.
  4. **Wereld 4 — VLAN's & 802.1Q Trunks** (*Staf-backbone*): Access VLAN-scheiding, IEEE 802.1Q Frame Tagging, Native VLAN-beveiliging en Allowed VLAN-filters.
- **4 eindeloze ticket-modi** + **Herhaal-oproep** (*spaced retrieval*), **CIS-rang**, **Compact Velddossier** (naslagkaart zonder hint-straf), **dynamische hints**, **IOS-inspecteur (`IOS {}`)**, **Undo (`Ctrl+Z`)** en **3-fouten herstartregel**.

## Projectstructuur
- `lan-plan.html` — Hoofd-instappagina voor lokale server / hosting
- `lan-plan-standalone.html` — Zelfstandig enkel HTML-bestand (offline speelbaar)
- `server.js` — Zero-dependency Node.js statische server (geschikt voor Cloud Run)
- `css/lan.css` — Volledige styling en thema
- `data/lan/` — Werelden (`worlds.json`), 24 levels (`levels.json`), apparaat-/kabelcatalogus (`devices.json`) en IOS-templates (`ios_templates.json`)
- `js/engine/lan/` — Pure DOM-vrije spelmotor (simulator, IPv4/VLSM, state, progress, scoring, dynamische hints, IOS-generator en procedurele generator)
- `js/ui/lan/` — UI-componenten (wereldkaart, werktafel, bedieningspanelen, Velddossier, IOS-inspecteur, Web Audio en hoofdgame-overlay API)
- `tests/lan/` — Geautomatiseerde unit tests (`node --test`)
- `tools/` — Content-validator (`validate_lan_content.py`) en standalone HTML-builder (`build_standalone_html.py`)

## Lokaal starten & testen
Vereist **Node.js 22+** (geen `npm install` nodig, nul externe runtime-dependencies):

```bash
# Start lokale ontwikkelserver (standaard op poort 8080)
npm start

# Draai alle geautomatiseerde unit tests
npm test

# Valideer alle JSON-data (werelden, 24 levels, schema's)
python3 tools/validate_lan_content.py

# Bouw opnieuw het losse standalone HTML-bestand
python3 tools/build_standalone_html.py
```

## Koppelen aan een hoofdgame (Overlay API)
Importeer `openLanPlan` of `mountLanPlan` uit `js/ui/lan/lanOverlay.js`:

```js
import { openLanPlan } from './js/ui/lan/lanOverlay.js';

const overlay = await openLanPlan({
  storageKey: 'lan_plan_v1',
  onStatsChange: (progress) => {
    // Synchroniseer voortgang / verbindingsstatus met de hoofdgame
  },
});
```

## Licentie
**Alle rechten voorbehouden (UNLICENSED).** Deze code is geen open-sourcesoftware.
