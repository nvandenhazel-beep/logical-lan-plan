/**
 * Compact Velddossier (CCNA 1 & 2 spiekkaart zonder hint-straf).
 * Toont per wereld één heldere naslagkaart:
 * - Wereld 1: Kabelmatrix (Copper Straight-Through, Copper Cross-Over, Fiber, Console) & poortstatus
 * - Wereld 2: OSI-diagnosestappen (Laag 1 -> 2 -> 3) & Default Gateway-regels
 * - Wereld 3: Subnet- & VLSM-spiekrijtje (/24 t/m /30)
 * - Wereld 4: VLAN-isolatie & IEEE 802.1Q Trunk-regels
 */

const DOSSIER_SECTIONS = [
  {
    id: 'world-1',
    tab: '1 · Kabels',
    title: 'Kabelmatrix & Fysieke Poorten',
    html: `
      <table class="lan-dossier-table">
        <thead>
          <tr><th>Kabeltype</th><th>Wanneer gebruiken?</th><th>Effect</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Copper Straight-Through</strong></td>
            <td>Ongelijke apparaten: PC/Server ↔ Switch, Switch ↔ Router</td>
            <td>Verbindt TX rechtstreeks op RX tussen MDI en MDI-X.</td>
          </tr>
          <tr>
            <td><strong>Copper Cross-Over</strong></td>
            <td>Gelijke apparaten (zonder Auto-MDIX): Switch ↔ Switch, Router ↔ Router, PC ↔ PC</td>
            <td>Kruist de TX/RX-aders zodat gelijke poorten elkaar verstaan.</td>
          </tr>
          <tr>
            <td><strong>Fiber</strong></td>
            <td>Optische SFP-poorten onderling (Switch ↔ Switch/Server/Router)</td>
            <td>Storingsvrije optische uplink over grotere afstand.</td>
          </tr>
          <tr>
            <td><strong>Console</strong></td>
            <td>Beheer-PC (RS232) ↔ Switch/Router (Console)</td>
            <td>Out-of-band beheertoegang (geen dataverkeer).</td>
          </tr>
        </tbody>
      </table>
      <ul class="lan-dossier-list">
        <li><strong>Poortbeheer:</strong> actieve datapoorten staan op <code>no shutdown</code> (groene ▲); ongebruikte poorten blijven uit (<code>shutdown</code>).</li>
        <li><strong>Switch beheer-IP (SVI VLAN 1):</strong> moet in hetzelfde subnet zitten als de beheer-PC, zonder dubbel IP-adres.</li>
      </ul>
    `,
  },
  {
    id: 'world-2',
    tab: '2 · OSI & Gateway',
    title: 'OSI-diagnosestappen & Routing',
    html: `
      <ol class="lan-dossier-steps">
        <li><strong>Laag 1 — Fysiek:</strong> controleer of elke kabel van het juiste type is en alle router-/switchpoorten op <code>no shutdown</code> (groene ▲) staan.</li>
        <li><strong>Laag 2 — Switching / ARP:</strong> controleer of hosts via een actieve switchlink hun lokale router-interface kunnen bereiken.</li>
        <li><strong>Laag 3 — IPv4 &amp; Default Gateway:</strong>
          elk apparaat heeft een uniek IP in zijn eigen LAN-subnet én als <strong>Default Gateway</strong> het exacte IP van de router-interface in datzelfde subnet.</li>
      </ol>
      <div class="lan-dossier-callout">
        <strong>Let op bij retourverkeer:</strong> een ping werkt pas als zowel de verzender als de ontvanger (inclusief een beheerswitch met <code>ip default-gateway</code>) de juiste gateway in hun eigen subnet hebben.
      </div>
    `,
  },
  {
    id: 'world-3',
    tab: '3 · Subnet / VLSM',
    title: 'IPv4 Subnet- & VLSM-spiekrijtje (/24 – /30)',
    html: `
      <table class="lan-dossier-table mono-cells">
        <thead>
          <tr><th>Prefix</th><th>Subnetmasker</th><th>Blokgrootte</th><th>Bruikbare hosts (2<sup>h</sup>−2)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>/24</strong></td><td>255.255.255.0</td><td>256</td><td>254</td></tr>
          <tr><td><strong>/25</strong></td><td>255.255.255.128</td><td>128</td><td>126</td></tr>
          <tr><td><strong>/26</strong></td><td>255.255.255.192</td><td>64</td><td>62</td></tr>
          <tr><td><strong>/27</strong></td><td>255.255.255.224</td><td>32</td><td>30</td></tr>
          <tr><td><strong>/28</strong></td><td>255.255.255.240</td><td>16</td><td>14</td></tr>
          <tr><td><strong>/29</strong></td><td>255.255.255.248</td><td>8</td><td>6</td></tr>
          <tr><td><strong>/30</strong></td><td>255.255.255.252</td><td>4</td><td>2 (Router ↔ Router)</td></tr>
        </tbody>
      </table>
      <ul class="lan-dossier-list">
        <li><strong>VLSM-regel:</strong> deel altijd van <strong>groot naar klein</strong> op geldige macht-van-2 grenzen (<code>.0</code>, <code>.64</code>, <code>.128</code>, <code>.192</code>, …) zonder overlap.</li>
      </ul>
    `,
  },
  {
    id: 'world-4',
    tab: '4 · VLAN & 802.1Q',
    title: 'VLAN-isolatie & IEEE 802.1Q Trunks',
    html: `
      <ul class="lan-dossier-list">
        <li><strong>Access-poort (PC / Server):</strong> hoort bij exact <strong>één VLAN</strong>. Apparaten in verschillende VLAN's kunnen elkaar op Laag 2 niet bereiken.</li>
        <li><strong>802.1Q Trunk (Switch ↔ Switch):</strong> zet <strong>beide</strong> uplink-zijden op <code>Trunk</code> zodat frames met een 802.1Q VLAN-tag over dezelfde kabel reizen.</li>
        <li><strong>Native VLAN (untagged):</strong> moet aan <strong>beide</strong> trunk-zijden gelijk zijn (best practice: weg van default VLAN 1, bijvoorbeeld <strong>VLAN 99</strong>).</li>
        <li><strong>Allowed VLANs:</strong> beperk de trunk-filter aan beide kanten tot exact de toegestane bedrijfs-VLAN's + de Native VLAN.</li>
      </ul>
      <div class="lan-dossier-callout">
        <strong>Tip:</strong> gebruik het tabblad <em>Access VLANs</em> per switch (klik op SW1 of SW2 in het veld) en stel de uplink apart in onder <em>802.1Q Trunk</em>.
      </div>
    `,
  },
];

export function renderVelddossierModal({ activeWorldId, onSelectTab, onClose }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'lan-modal-backdrop lan-dossier-backdrop';
  backdrop.id = 'lan-velddossier-modal';
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) onClose();
  });

  const current =
    DOSSIER_SECTIONS.find((s) => s.id === activeWorldId) || DOSSIER_SECTIONS[0];

  const card = document.createElement('div');
  card.className = 'lan-modal-card lan-dossier-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Netwerk Velddossier');

  const head = document.createElement('div');
  head.className = 'lan-dossier-head';
  head.innerHTML = `
    <div>
      <div class="lan-section-label">Netwerk Naslag · Geen hint-straf</div>
      <h2 class="lan-dossier-title">Velddossier</h2>
    </div>
  `;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'lan-dossier-close';
  closeBtn.className = 'lan-btn';
  closeBtn.textContent = 'Sluiten (Esc)';
  closeBtn.addEventListener('click', onClose);
  head.appendChild(closeBtn);
  card.appendChild(head);

  const tabs = document.createElement('div');
  tabs.className = 'lan-dock-tabs lan-dossier-tabs';
  tabs.setAttribute('role', 'tablist');
  for (const sec of DOSSIER_SECTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `lan-dossier-tab-${sec.id}`;
    b.className = `lan-dock-tab${sec.id === current.id ? ' active' : ''}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', sec.id === current.id ? 'true' : 'false');
    b.textContent = sec.tab;
    b.addEventListener('click', () => onSelectTab(sec.id));
    tabs.appendChild(b);
  }
  card.appendChild(tabs);

  const body = document.createElement('div');
  body.className = 'lan-dossier-body';
  body.innerHTML = `
    <h3 class="lan-dossier-sub">${current.title}</h3>
    ${current.html}
  `;
  card.appendChild(body);

  const foot = document.createElement('div');
  foot.className = 'lan-dossier-foot';
  foot.innerHTML = `
    <span>Sneltoetsen: <kbd class="lan-kbd">1</kbd>–<kbd class="lan-kbd">4</kbd> kabeltype · <kbd class="lan-kbd">Esc</kbd> selectie/paneel sluiten</span>
  `;
  card.appendChild(foot);

  backdrop.appendChild(card);
  return backdrop;
}
