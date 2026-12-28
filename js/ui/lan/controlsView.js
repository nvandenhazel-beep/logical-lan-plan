/**
 * Authentieke CCNA-onderdeelvisuals in het afstempaneel (controlsView.js):
 * - Wereld 1: Packet Tracer Kabel-lade (zwart/dashed/oranje/cyan) + Cisco Catalyst Front-Panel poortstrip
 * - Wereld 2: Officiële CCNA Addressing Table (Device | Interface | IP | Subnet Mask | Default Gateway)
 * - Wereld 3: CCNA Module 11 4e-Octet Bit-grens (N / S / H met 128..1) + VLSM-balk + live Subnet-tabel
 * - Wereld 4: CCNA Module 3 IEEE 802.1Q Ethernet Frame Tagging diagram + VLAN Access & Trunk-slot
 */

import {
  blockSizeForPrefix,
  evaluateVlsm,
  intToIp,
  parseCidr,
  portKey,
  prefixToMask,
  resolveDeviceIp,
  resolvePortIp,
  usableHostsForPrefix,
} from '../../engine/lan/index.js';
import { getCableSymbolSvg } from './ccnaIcons.js';

export function renderCableTray({
  level,
  devicesCatalog,
  selectedCableType,
  pendingPortKey,
  restartCount = 0,
  onSelectCable,
}) {
  const bar = document.createElement('div');
  bar.className = 'lan-workspace-toolbar';
  bar.id = 'lan-cable-toolbar';

  const left = document.createElement('div');
  left.className = 'lan-cable-toolbar-left';

  const label = document.createElement('span');
  label.className = 'lan-section-label';
  label.textContent = 'Kabels:';
  left.appendChild(label);

  const chips = document.createElement('div');
  chips.className = 'lan-control-row lan-cable-chips-row';

  const availCables = level.availableCables || [];
  availCables.forEach((cType, idx) => {
    const meta = devicesCatalog.cableTypes[cType];
    if (!meta) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `lan-cable-btn-${cType}`;
    btn.className = `lan-cable-chip${selectedCableType === cType ? ' selected' : ''}`;
    btn.title = `${meta.hint} (Sneltoets ${idx + 1})`;
    btn.innerHTML = `
      <kbd class="lan-kbd">${idx + 1}</kbd>
      ${getCableSymbolSvg(cType)}
      <span>${meta.label}</span>
    `;
    btn.addEventListener('click', () => onSelectCable(cType));
    chips.appendChild(btn);
  });
  left.appendChild(chips);

  const right = document.createElement('div');
  right.className = 'lan-cable-toolbar-right';
  const cableMeta = devicesCatalog.cableTypes[selectedCableType];
  right.innerHTML = `
    <span class="lan-mode-pill">${
      pendingPortKey
        ? `Doelpoort vanaf ${pendingPortKey} · Esc = annuleren`
        : 'Klik/sleep poort · 1–4'
    }</span>
    ${restartCount > 0 ? `<span class="lan-mode-pill">Poging #${restartCount + 1}</span>` : ''}
  `;

  bar.append(left, right);
  return bar;
}

/**
 * Wereld 1 & 2: Realistische Cisco Catalyst / ISR Physical Front-Panel strip
 * met klikbare RJ45- & SFP-poorten en groene/rode status-LED's (no shutdown / shutdown).
 */
function renderCiscoFrontPanel(state, dev, onUpdatePort) {
  const card = document.createElement('div');
  card.className = 'lan-chassis-strip';
  card.id = `lan-frontpanel-${dev.id}`;

  const modelTag = dev.type === 'router' ? 'Cisco ISR 4321' : 'Cisco Catalyst 2960';
  card.innerHTML = `
    <div class="lan-chassis-strip-head">
      <span class="lan-chassis-brand">CISCO · ${modelTag}</span>
      <span class="lan-chassis-hostname">${dev.label} — klik een poort voor shutdown / no shutdown</span>
    </div>
  `;

  const portsTray = document.createElement('div');
  portsTray.className = 'lan-chassis-ports';

  // SYST LED blokje links (typisch Catalyst)
  const syst = document.createElement('div');
  syst.className = 'lan-chassis-syst';
  syst.innerHTML = `
    <span class="lan-chassis-led on"></span><span>SYST</span>
    <span class="lan-chassis-led on"></span><span>STAT</span>
  `;
  portsTray.appendChild(syst);

  for (const p of dev.ports || []) {
    const key = portKey(dev.id, p.name);
    const cfg = state.portConfigs[key] || { adminUp: true };
    const isConsole = p.media === 'console';
    const isFiber = p.media === 'fiber';
    const disabled = isConsole || p.locked;

    const jack = document.createElement('button');
    jack.type = 'button';
    jack.id = `lan-power-${dev.id}-${p.name.replace(/[^a-zA-Z0-9]/g, '-')}`;
    jack.disabled = disabled;
    jack.className = `lan-rj45-jack ${isFiber ? 'sfp' : isConsole ? 'console' : 'rj45'} ${
      cfg.adminUp ? 'is-up' : 'is-down'
    }`;
    jack.title = disabled
      ? `${p.name} (${p.media})`
      : `Klik om ${p.name} op ${cfg.adminUp ? 'shutdown (DOWN)' : 'no shutdown (UP)'} te zetten`;

    jack.innerHTML = `
      <span class="lan-jack-tri ${cfg.adminUp ? 'up' : 'down'}">${cfg.adminUp ? '▲' : '▼'}</span>
      <span class="lan-jack-cavity"></span>
      <span class="lan-jack-label">${p.name}</span>
      <span class="lan-jack-state">${isConsole ? 'CON' : cfg.adminUp ? 'UP' : 'SHUT'}</span>
    `;

    if (!disabled) {
      jack.addEventListener('click', () => onUpdatePort(key, { adminUp: !cfg.adminUp }));
    }
    portsTray.appendChild(jack);
  }

  card.appendChild(portsTray);
  return card;
}

/**
 * Wereld 1 & 2: Officiële CCNA Addressing Table met directe muis-presets (geen typen nodig).
 */
function renderCcnaAddressingTable(state, onUpdateDevice) {
  const wrap = document.createElement('div');
  wrap.className = 'lan-panel-section';
  wrap.id = 'lan-addressing-table';
  wrap.innerHTML = `<div class="lan-section-label">Addressing Table — klik een IPv4-adres of Default Gateway om uit te lijnen</div>`;

  const tableWrap = document.createElement('div');
  tableWrap.className = 'lan-ccna-table-wrap';

  const table = document.createElement('table');
  table.className = 'lan-ccna-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>Device</th>
        <th>Interface</th>
        <th>IP Address</th>
        <th>Subnet Mask</th>
        <th>Default Gateway</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tbody = table.querySelector('tbody');

  for (const dev of state.level.devices) {
    if (dev.type === 'router') {
      for (const p of dev.ports || []) {
        if (p.media === 'console') continue;
        const parsed = resolvePortIp(state, portKey(dev.id, p.name));
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${dev.label}</strong></td>
          <td class="mono">${p.name}</td>
          <td class="mono">${parsed ? parsed.ip : '—'}</td>
          <td class="mono">${parsed ? `${parsed.mask} (/${parsed.prefix})` : '—'}</td>
          <td class="mono muted">N/A</td>
        `;
        tbody.appendChild(tr);
      }
      continue;
    }

    const info = resolveDeviceIp(state, dev.id);
    const devCfg = state.deviceConfigs[dev.id] || {};
    const hasEditableIp = !dev.ipLocked && Array.isArray(dev.ipPresets);
    const hasEditableGw = !dev.gatewayLocked && Array.isArray(dev.gatewayPresets);
    if (!info?.parsed && !hasEditableIp && !hasEditableGw) continue;

    const tr = document.createElement('tr');
    const ifaceName = dev.type === 'switch' ? `VLAN ${devCfg.sviVlan ?? 1}` : 'NIC';

    const tdDev = document.createElement('td');
    tdDev.innerHTML = `<strong>${dev.label}</strong>`;
    const tdIf = document.createElement('td');
    tdIf.className = 'mono';
    tdIf.textContent = ifaceName;

    const tdIp = document.createElement('td');
    if (hasEditableIp) {
      const grp = document.createElement('div');
      grp.className = 'lan-chip-group';
      for (const preset of dev.ipPresets) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `lan-tuner-chip${devCfg.ip === preset ? ' active' : ''}`;
        b.textContent = preset;
        b.addEventListener('click', () => onUpdateDevice(dev.id, { ip: preset }));
        grp.appendChild(b);
      }
      tdIp.appendChild(grp);
    } else {
      tdIp.className = 'mono';
      tdIp.textContent = info?.parsed ? info.parsed.ip : '—';
    }

    const tdMask = document.createElement('td');
    tdMask.className = 'mono';
    tdMask.textContent = info?.parsed ? `${info.parsed.mask} (/${info.parsed.prefix})` : '—';

    const tdGw = document.createElement('td');
    if (hasEditableGw) {
      const grp = document.createElement('div');
      grp.className = 'lan-chip-group';
      for (const gw of dev.gatewayPresets) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `lan-tuner-chip${devCfg.gateway === gw ? ' active' : ''}`;
        b.textContent = gw;
        b.addEventListener('click', () => onUpdateDevice(dev.id, { gateway: gw }));
        grp.appendChild(b);
      }
      tdGw.appendChild(grp);
    } else {
      tdGw.className = 'mono';
      tdGw.textContent = info?.gateway || 'N/A';
    }

    tr.append(tdDev, tdIf, tdIp, tdMask, tdGw);
    tbody.appendChild(tr);
  }

  tableWrap.appendChild(table);
  wrap.appendChild(tableWrap);
  return wrap;
}

/**
 * Wereld 3: CCNA Module 11 Bit-Boundary Diagram (4e octet 128..1) + VLSM-schaal + Live Subnet Table
 */
function renderSubnetCylinder({
  state,
  activeSlotId,
  onSelectSlot,
  onSetBlock,
  onRemoveBlock,
}) {
  const vlsm = state.level.vlsmSpec;
  const base = parseCidr(vlsm.baseCidr);
  const evalRes = evaluateVlsm(state);

  const activeId =
    activeSlotId && vlsm.slots.some((s) => s.id === activeSlotId)
      ? activeSlotId
      : vlsm.slots[0].id;
  const activeSlot = vlsm.slots.find((s) => s.id === activeId);
  const activePlaced = state.subnetBlocks[activeId];
  const previewPrefix = activePlaced?.prefix ?? 26;

  const wrap = document.createElement('div');
  wrap.className = 'lan-vlsm-panel';
  wrap.id = 'lan-subnet-cylinder';

  const header = document.createElement('div');
  header.className = 'lan-section-label';
  header.textContent = `VLSM Bit-grens & Subnet-verdeling (${vlsm.baseCidr})`;
  wrap.appendChild(header);

  // 1. Officiële CCNA 4e-Octet Bit-Boundary Bar (128 | 64 | 32 | 16 | 8 | 4 | 2 | 1)
  const borrowedBits = Math.max(0, previewPrefix - 24);
  const hostBits = Math.max(0, 32 - previewPrefix);
  const weights = [128, 64, 32, 16, 8, 4, 2, 1];

  const bitBar = document.createElement('div');
  bitBar.className = 'lan-bit-boundary-box';
  bitBar.id = 'lan-ccna-bit-boundary';

  const bitHead = document.createElement('div');
  bitHead.className = 'lan-bit-head';
  bitHead.innerHTML = `
    <span><strong>${activeSlot.label}</strong> (nodig: ${activeSlot.neededHosts} hosts)</span>
    <span class="mono">Masker: <strong>/${previewPrefix}</strong> (${prefixToMask(previewPrefix)}) · Geleende bits: <strong>${borrowedBits}</strong> · Host-bits: <strong>${hostBits}</strong> → 2<sup>${hostBits}</sup> − 2 = <strong>${usableHostsForPrefix(previewPrefix)} hosts</strong></span>
  `;
  bitBar.appendChild(bitHead);

  const bitGrid = document.createElement('div');
  bitGrid.className = 'lan-bit-grid';

  // Netwerk-octetten (eerste 24 bits)
  const netOctets = document.createElement('div');
  netOctets.className = 'lan-bit-prefix24';
  netOctets.innerHTML = `<span>${base.network.split('.').slice(0, 3).join('.')}.</span><small>24 Network bits (N)</small>`;
  bitGrid.appendChild(netOctets);

  // 4e octet 8 bits met verschuivende subnet-grenslijn
  const octetBits = document.createElement('div');
  octetBits.className = 'lan-bit-octet4';
  weights.forEach((w, idx) => {
    const isSubnetBit = idx < borrowedBits;
    const isBoundary = idx === borrowedBits;
    const cell = document.createElement('div');
    cell.className = `lan-bit-cell ${isSubnetBit ? 'sub' : 'host'}${isBoundary ? ' boundary-left' : ''}`;
    cell.innerHTML = `
      <span class="lan-bit-weight">${w}</span>
      <span class="lan-bit-val">${isSubnetBit ? 'S' : 'H'}</span>
    `;
    octetBits.appendChild(cell);
  });
  bitGrid.appendChild(octetBits);
  bitBar.appendChild(bitGrid);
  wrap.appendChild(bitBar);

  // 2. Afdelings-cartridges
  const slotsRow = document.createElement('div');
  slotsRow.className = 'lan-vlsm-slots';

  for (const slot of vlsm.slots) {
    const placed = state.subnetBlocks[slot.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `lan-vlsm-slot-${slot.id}`;
    btn.className = `lan-vlsm-slot-btn${slot.id === activeId ? ' active' : ''}${placed ? ' placed' : ''}`;
    btn.style.setProperty('--slot-color', slot.color);

    let subText = `nodig: ${slot.neededHosts} hosts`;
    if (placed) {
      const net = intToIp((base.networkInt + placed.offset) >>> 0);
      subText = `${net}/${placed.prefix} (${usableHostsForPrefix(placed.prefix)}h)`;
    }

    btn.innerHTML = `
      <span class="lan-vlan-dot" style="background:${slot.color}"></span>
      <span>${slot.label}</span>
      <span class="mono" style="font-size:11px;color:var(--lan-ink-muted)">${subText}</span>
    `;
    btn.addEventListener('click', () => onSelectSlot(slot.id));
    slotsRow.appendChild(btn);
  }
  wrap.appendChild(slotsRow);

  // 3. Visuele 256-adressen VLSM Allocation Bar
  const ruler = document.createElement('div');
  ruler.className = 'lan-cylinder-ruler';
  ruler.id = 'lan-cylinder-track';

  for (let tick = 0; tick <= base.size; tick += 32) {
    if (tick === base.size) continue;
    const t = document.createElement('div');
    t.className = 'lan-cylinder-tick';
    t.style.left = `${(tick / base.size) * 100}%`;
    t.innerHTML = `<span>.${tick}</span>`;
    ruler.appendChild(t);
  }

  const conflictIds = new Set();
  for (const iss of evalRes.issues) {
    if (iss.slotId) conflictIds.add(iss.slotId);
    if (iss.otherSlotId) conflictIds.add(iss.otherSlotId);
  }

  for (const slot of vlsm.slots) {
    const placed = state.subnetBlocks[slot.id];
    if (!placed) continue;
    const size = blockSizeForPrefix(placed.prefix);
    const widthPct = (size / base.size) * 100;
    const netIp = intToIp((base.networkInt + placed.offset) >>> 0);
    const blkEl = document.createElement('div');
    blkEl.className = `lan-cylinder-block${conflictIds.has(slot.id) ? ' conflict' : ''}`;
    blkEl.style.left = `${(placed.offset / base.size) * 100}%`;
    blkEl.style.width = `${Math.max(4, widthPct)}%`;
    blkEl.style.background = slot.color;
    blkEl.title = `${slot.label}: ${netIp}/${placed.prefix} (${usableHostsForPrefix(placed.prefix)} hosts)`;
    blkEl.textContent =
      widthPct <= 4
        ? `/${placed.prefix}`
        : widthPct <= 14
          ? `.${placed.offset}/${placed.prefix}`
          : `${slot.label} .${placed.offset}/${placed.prefix}`;
    blkEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onSelectSlot(slot.id);
    });
    ruler.appendChild(blkEl);
  }

  ruler.addEventListener('click', (ev) => {
    const rect = ruler.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (ev.clientX - rect.left) / rect.width));
    const clickedOffset = Math.floor(ratio * base.size);
    const prefix = activePlaced?.prefix ?? 26;
    onSetBlock(activeSlot.id, { offset: clickedOffset, prefix });
  });

  wrap.appendChild(ruler);

  // 4. Prefix-kiezer & offset-steppers
  const stepper = document.createElement('div');
  stepper.className = 'lan-vlsm-stepper';

  const prefixChips = document.createElement('div');
  prefixChips.className = 'lan-chip-group';
  const currentPrefix = activePlaced?.prefix ?? null;

  for (const p of [25, 26, 27, 28, 29, 30]) {
    if (p < base.prefix) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `lan-vlsm-prefix-${p}`;
    btn.className = `lan-tuner-chip${currentPrefix === p ? ' active' : ''}`;
    btn.textContent = `/${p} (${usableHostsForPrefix(p)}h)`;
    btn.addEventListener('click', () => {
      onSetBlock(activeSlot.id, { offset: activePlaced?.offset ?? 0, prefix: p });
    });
    prefixChips.appendChild(btn);
  }
  stepper.appendChild(prefixChips);

  const navBtns = document.createElement('div');
  navBtns.className = 'lan-chip-group';
  if (activePlaced) {
    const step = blockSizeForPrefix(activePlaced.prefix);
    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'lan-tuner-chip';
    leftBtn.textContent = `← .${Math.max(0, activePlaced.offset - step)}`;
    leftBtn.addEventListener('click', () =>
      onSetBlock(activeSlot.id, { offset: Math.max(0, activePlaced.offset - step), prefix: activePlaced.prefix })
    );

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'lan-tuner-chip';
    rightBtn.textContent = `.${Math.min(base.size - step, activePlaced.offset + step)} →`;
    rightBtn.addEventListener('click', () =>
      onSetBlock(activeSlot.id, { offset: activePlaced.offset + step, prefix: activePlaced.prefix })
    );

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'lan-tuner-chip';
    delBtn.textContent = 'Wis blok';
    delBtn.addEventListener('click', () => onRemoveBlock(activeSlot.id));

    navBtns.append(leftBtn, rightBtn, delBtn);
  }
  stepper.appendChild(navBtns);
  wrap.appendChild(stepper);

  // 5. Compacte CCNA VLSM-tabel (Network / 1e Host / Laatste Host / Broadcast)
  const tblWrap = document.createElement('div');
  tblWrap.className = 'lan-ccna-table-wrap';
  const tbl = document.createElement('table');
  tbl.className = 'lan-ccna-table';
  tbl.innerHTML = `
    <thead>
      <tr>
        <th>Subnet</th>
        <th>Network ID</th>
        <th>1e Host (GW)</th>
        <th>Laatste Host</th>
        <th>Broadcast</th>
        <th>Nodig / Beschikbaar</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;
  const tb = tbl.querySelector('tbody');
  for (const slot of vlsm.slots) {
    const blk = evalRes.blocks[slot.id];
    const hasErr = conflictIds.has(slot.id);
    const tr = document.createElement('tr');
    if (hasErr) tr.className = 'row-error';
    tr.innerHTML = `
      <td><span class="lan-vlan-dot" style="display:inline-block;background:${slot.color};margin-right:6px;vertical-align:middle"></span><strong>${slot.label}</strong></td>
      <td class="mono">${blk ? blk.networkCidr : '—'}</td>
      <td class="mono">${blk ? blk.firstHost : '—'}</td>
      <td class="mono">${blk ? blk.lastHost : '—'}</td>
      <td class="mono">${blk ? blk.broadcast : '—'}</td>
      <td class="mono">${slot.neededHosts} / ${blk ? blk.usableHosts : '0'}</td>
    `;
    tb.appendChild(tr);
  }
  tblWrap.appendChild(tbl);
  wrap.appendChild(tblWrap);

  return wrap;
}

/**
 * Wereld 4: CCNA Module 3 IEEE 802.1Q Ethernet Frame Tagging Visual + Twee-helften Trunk-slot
 */
function renderTrunkLock({ state, onUpdatePort }) {
  const swIds = new Set(state.level.devices.filter((d) => d.type === 'switch').map((d) => d.id));
  const trunkLinks = state.cables.filter((c) => {
    const a = c.from.split(':')[0];
    const b = c.to.split(':')[0];
    return swIds.has(a) && swIds.has(b) && c.type !== 'console';
  });

  if (trunkLinks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lan-config-card';
    empty.textContent = 'Sluit eerst een uplink-kabel aan tussen twee switches om het IEEE 802.1Q Trunk-frame te configureren.';
    return empty;
  }

  const container = document.createElement('div');
  container.className = 'lan-panel-section';
  container.innerHTML = `<div class="lan-section-label">IEEE 802.1Q Trunk &amp; Frame Tagging</div>`;

  const vlanOptions = [1, ...(state.level.vlans || []).map((v) => v.id)];
  const uniqueVlans = [...new Set(vlanOptions)].sort((a, b) => a - b);

  for (const link of trunkLinks) {
    const cfgA = state.portConfigs[link.from] || { mode: 'access', nativeVlan: 1, allowedVlans: [1] };
    const cfgB = state.portConfigs[link.to] || { mode: 'access', nativeVlan: 1, allowedVlans: [1] };

    const bothTrunk = cfgA.mode === 'trunk' && cfgB.mode === 'trunk';
    const nativeMatch = cfgA.nativeVlan === cfgB.nativeVlan;
    const allowedMatch =
      [...(cfgA.allowedVlans || [])].sort((a, b) => a - b).join(',') ===
      [...(cfgB.allowedVlans || [])].sort((a, b) => a - b).join(',');
    const isLocked = bothTrunk && nativeMatch && allowedMatch;

    // Authentiek CCNA IEEE 802.1Q Tagged Ethernet Frame diagram
    const taggedList = (cfgA.allowedVlans || []).filter((v) => v !== cfgA.nativeVlan);
    const frameDiagram = document.createElement('div');
    frameDiagram.className = `lan-dot1q-frame${isLocked ? ' locked' : ''}`;
    frameDiagram.id = 'lan-dot1q-frame-visual';
    frameDiagram.innerHTML = `
      <div class="lan-dot1q-bar">
        <div class="lan-frame-field mac"><span>Dest MAC</span><small>6 B</small></div>
        <div class="lan-frame-field mac"><span>Src MAC</span><small>6 B</small></div>
        <div class="lan-frame-field tag ${bothTrunk ? (nativeMatch ? 'ok' : 'mismatch') : 'off'}">
          <span>802.1Q Tag (0x8100)</span>
          <small>${
            !bothTrunk
              ? 'Geen trunk actief'
              : `Tagged VID: ${taggedList.length ? taggedList.join(', ') : '—'} · Untagged Native: ${cfgA.nativeVlan}${nativeMatch ? '' : ` ≠ ${cfgB.nativeVlan}`}`
          }</small>
        </div>
        <div class="lan-frame-field type"><span>Type</span><small>2 B</small></div>
        <div class="lan-frame-field data"><span>Data (Payload)</span><small>46–1500 B</small></div>
        <div class="lan-frame-field fcs"><span>FCS</span><small>4 B</small></div>
      </div>
    `;
    container.appendChild(frameDiagram);

    const box = document.createElement('div');
    box.className = 'lan-trunk-lock-box';

    const buildSide = (key, cfg) => {
      const card = document.createElement('div');
      card.className = 'lan-config-card';
      card.innerHTML = `<div class="lan-config-card-title"><span>${key}</span><span class="mono" style="font-size:11px">${cfg.mode.toUpperCase()}</span></div>`;

      const modeRow = document.createElement('div');
      modeRow.className = 'lan-chip-group';
      for (const m of ['access', 'trunk']) {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = `lan-trunk-mode-${key.replace(/[^a-zA-Z0-9]/g, '-')}-${m}`;
        b.className = `lan-tuner-chip${cfg.mode === m ? ' active' : ''}`;
        b.textContent = m === 'trunk' ? 'Trunk (802.1Q)' : 'Access';
        b.addEventListener('click', () => {
          const patch = { mode: m };
          if (m === 'trunk' && (!cfg.allowedVlans || cfg.allowedVlans.length <= 1)) {
            patch.allowedVlans = [...uniqueVlans];
          }
          onUpdatePort(key, patch);
        });
        modeRow.appendChild(b);
      }
      card.appendChild(modeRow);

      if (cfg.mode === 'trunk') {
        const natLabel = document.createElement('div');
        natLabel.style.fontSize = '11px';
        natLabel.style.color = 'var(--lan-ink-muted)';
        natLabel.textContent = 'Native VLAN (untagged):';
        card.appendChild(natLabel);

        const natRow = document.createElement('div');
        natRow.className = 'lan-chip-group';
        for (const vid of uniqueVlans) {
          const b = document.createElement('button');
          b.type = 'button';
          b.id = `lan-native-${key.replace(/[^a-zA-Z0-9]/g, '-')}-${vid}`;
          b.className = `lan-tuner-chip${cfg.nativeVlan === vid ? ' active' : ''}`;
          b.textContent = `VLAN ${vid}`;
          b.addEventListener('click', () => onUpdatePort(key, { nativeVlan: vid }));
          natRow.appendChild(b);
        }
        card.appendChild(natRow);

        const allLabel = document.createElement('div');
        allLabel.style.fontSize = '11px';
        allLabel.style.color = 'var(--lan-ink-muted)';
        allLabel.textContent = 'Allowed VLANs:';
        card.appendChild(allLabel);

        const allRow = document.createElement('div');
        allRow.className = 'lan-chip-group';
        for (const vid of uniqueVlans) {
          const isOn = (cfg.allowedVlans || []).includes(vid);
          const b = document.createElement('button');
          b.type = 'button';
          b.id = `lan-allowed-${key.replace(/[^a-zA-Z0-9]/g, '-')}-${vid}`;
          b.className = `lan-tuner-chip${isOn ? ' active' : ''}`;
          b.textContent = `${isOn ? '✓ ' : ''}${vid}`;
          b.addEventListener('click', () => {
            const next = isOn
              ? (cfg.allowedVlans || []).filter((v) => v !== vid)
              : [...(cfg.allowedVlans || []), vid];
            onUpdatePort(key, { allowedVlans: next });
          });
          allRow.appendChild(b);
        }
        card.appendChild(allRow);
      }

      return card;
    };

    const center = document.createElement('div');
    center.className = `lan-trunk-center${isLocked ? ' locked' : ''}`;
    if (!isLocked && bothTrunk && nativeMatch && !allowedMatch) {
      center.title = 'Trek Allowed VLANs aan beide zijden gelijk voor een 3-sterrenscore.';
    }
    center.innerHTML = isLocked
      ? `<div style="font-size:18px">🔒</div><div>802.1Q<br>in slot</div>`
      : `<div style="font-size:18px">🔓</div><div>${
          !bothTrunk
            ? 'Zet op Trunk'
            : !nativeMatch
              ? 'Native<br>mismatch'
              : 'Filter ongelijk<br><small style="font-weight:600;opacity:0.9">(nodig voor 3★)</small>'
        }</div>`;

    box.append(buildSide(link.from, cfgA), center, buildSide(link.to, cfgB));
    container.appendChild(box);
  }

  return container;
}

export function renderControlsDock({
  state,
  selectedDeviceId,
  activeSlotId,
  activeControlTab,
  onSelectControlTab,
  onSelectSlot,
  onSetBlock,
  onRemoveBlock,
  onUpdatePort,
  onUpdateDevice,
}) {
  const unlocked = new Set(state.level.unlockedControls || []);
  const panels = [];

  // 1. CCNA Module 11 Subnet Bit-Boundary & VLSM-verdeler
  if (unlocked.has('subnet') && state.level.vlsmSpec) {
    panels.push({
      id: 'subnet',
      label: 'VLSM-verdeling',
      render: () =>
        renderSubnetCylinder({
          state,
          activeSlotId,
          onSelectSlot,
          onSetBlock,
          onRemoveBlock,
        }),
    });
  }

  // 2. CCNA Module 3 IEEE 802.1Q Frame & Trunk-slot
  if (unlocked.has('trunk')) {
    panels.push({
      id: 'trunk',
      label: '802.1Q Trunk',
      render: () => renderTrunkLock({ state, onUpdatePort }),
    });
  }

  // 3. CCNA Addressing Table (als IP/Gateway bewerkbaar is)
  if (unlocked.has('ip')) {
    panels.push({
      id: 'ip',
      label: 'Addressing Table',
      render: () => renderCcnaAddressingTable(state, onUpdateDevice),
    });
  }

  // 4. Catalyst / ISR Front-Panel (portPower) & Access VLAN-toewijzing (vlan)
  const findDeviceFor = (mode) =>
    state.level.devices.find(
      (d) =>
        d.id === selectedDeviceId &&
        ((mode === 'portPower' && (d.type === 'switch' || d.type === 'router')) ||
          (mode === 'vlan' && d.type === 'switch'))
    ) ||
    state.level.devices.find(
      (d) =>
        (mode === 'portPower' && (d.type === 'switch' || d.type === 'router')) ||
        (mode === 'vlan' && d.type === 'switch')
    );

  if (unlocked.has('portPower')) {
    const dev = findDeviceFor('portPower');
    if (dev) {
      panels.push({
        id: 'portPower',
        label: `Poortstatus (${dev.label})`,
        render: () => renderCiscoFrontPanel(state, dev, onUpdatePort),
      });
    }
  }

  if (unlocked.has('vlan') && Array.isArray(state.level.vlans)) {
    const dev = findDeviceFor('vlan');
    if (dev) {
      const accessPorts = (dev.ports || []).filter((p) => {
        if (p.media === 'console' || p.locked) return false;
        const cfg = state.portConfigs[portKey(dev.id, p.name)];
        return cfg?.mode === 'access';
      });
      if (accessPorts.length > 0) {
        panels.push({
          id: 'vlan',
          label: `Access VLANs (${dev.label})`,
          render: () => {
            const card = document.createElement('div');
            card.className = 'lan-config-card';
            card.innerHTML = `<div class="lan-config-card-title"><span>Switchport Access VLAN-indeling — ${dev.label}</span><span style="font-size:11px;color:var(--lan-ink-muted)">Klik op een andere switch om te wisselen</span></div>`;

            for (const p of accessPorts) {
              const key = portKey(dev.id, p.name);
              const cfg = state.portConfigs[key];
              const row = document.createElement('div');
              row.className = 'lan-control-row';
              row.innerHTML = `<span class="mono" style="font-size:11.5px;min-width:50px;font-weight:700">${p.name}</span>`;

              const chips = document.createElement('div');
              chips.className = 'lan-chip-group';
              const vlanList = [{ id: 1, name: 'Default', color: '#64748b' }, ...state.level.vlans];
              for (const v of vlanList) {
                const b = document.createElement('button');
                b.type = 'button';
                b.id = `lan-vlan-${dev.id}-${p.name.replace(/[^a-zA-Z0-9]/g, '-')}-${v.id}`;
                b.className = `lan-tuner-chip${cfg.accessVlan === v.id ? ' active' : ''}`;
                b.style.borderColor = cfg.accessVlan === v.id ? v.color : '';
                if (cfg.accessVlan === v.id) {
                  b.style.background = v.color;
                  b.style.color = '#ffffff';
                }
                b.textContent = `VLAN ${v.id} ${v.name}`;
                b.addEventListener('click', () => onUpdatePort(key, { accessVlan: v.id }));
                chips.appendChild(b);
              }
              row.appendChild(chips);
              card.appendChild(row);
            }
            return card;
          },
        });
      }
    }
  }

  if (panels.length === 0) {
    return null;
  }

  const dock = document.createElement('section');
  dock.className = 'lan-controls-dock';
  dock.id = 'lan-controls-dock';

  if (panels.length === 1) {
    dock.appendChild(panels[0].render());
    return dock;
  }

  const resolvedTab =
    activeControlTab && panels.some((p) => p.id === activeControlTab)
      ? activeControlTab
      : panels[0].id;

  const tabsBar = document.createElement('div');
  tabsBar.className = 'lan-dock-tabs';
  tabsBar.setAttribute('role', 'tablist');

  for (const panel of panels) {
    const tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.id = `lan-dock-tab-${panel.id}`;
    tabBtn.className = `lan-dock-tab${panel.id === resolvedTab ? ' active' : ''}`;
    tabBtn.setAttribute('role', 'tab');
    tabBtn.setAttribute('aria-selected', panel.id === resolvedTab ? 'true' : 'false');
    tabBtn.textContent = panel.label;
    if (onSelectControlTab) {
      tabBtn.addEventListener('click', () => onSelectControlTab(panel.id));
    }
    tabsBar.appendChild(tabBtn);
  }

  dock.appendChild(tabsBar);
  const currentPanel = panels.find((p) => p.id === resolvedTab) || panels[0];
  dock.appendChild(currentPanel.render());

  return dock;
}
