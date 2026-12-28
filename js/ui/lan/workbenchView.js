/**
 * Packet Tracer Logical Workspace Werktafel (workbenchView.js):
 * - Authentieke Cisco SVG-topologiesymbolen (Router puck, Catalyst Switch, PC, Laptop, Server)
 * - Officiële Packet Tracer kabels (zwart solid, zwart dashed, oranje fiber, lichtblauw console)
 *   met groene/rode link-driehoekjes (▲) aan beide kabeluiteinden en oranje mismatch-indicator
 * - LAN-subnet clouds (Wereld 2 & 3) en kleurgecodeerde VLAN-badges (Wereld 4)
 * - Geanimeerde Packet Tracer PDU-envelop (✉) tijdens Ping testen
 * - 3-fouten zekeringen, OSI-diagnose en optionele IOS-inspecteur
 */

import {
  evaluateLink,
  portKey,
  resolveDeviceIp,
  resolvePortIp,
  splitPortKey,
} from '../../engine/lan/index.js';
import { getCiscoDeviceSvg } from './ccnaIcons.js';
import { renderCableTray, renderControlsDock } from './controlsView.js';
import { renderIosInspector } from './iosInspectorView.js';
import { renderVelddossierModal } from './velddossierView.js';

function renderStarsBig(stars) {
  let html = '';
  for (let i = 1; i <= 3; i++) {
    html += `<span class="${i <= stars ? 'lan-star-filled' : 'lan-star-empty'}">★</span>`;
  }
  return html;
}

function getVlanMeta(level, vlanId) {
  return (level.vlans || []).find((v) => v.id === vlanId) || null;
}

function getHostConnectedVlan(state, devId) {
  const cable = state.cables.find((c) => {
    const a = splitPortKey(c.from).deviceId;
    const b = splitPortKey(c.to).deviceId;
    return c.type !== 'console' && (a === devId || b === devId);
  });
  if (!cable) return null;
  const remoteKey = splitPortKey(cable.from).deviceId === devId ? cable.to : cable.from;
  const remoteDevId = splitPortKey(remoteKey).deviceId;
  const remoteDev = state.level.devices.find((d) => d.id === remoteDevId);
  if (!remoteDev || remoteDev.type !== 'switch') return null;
  const cfg = state.portConfigs[remoteKey];
  if (!cfg || cfg.mode !== 'access') return null;
  return cfg.accessVlan ?? 1;
}

function formatThreeStarSummary(level) {
  const rules = level?.starRules?.threeStars || {};
  const parts = ['0 fouten'];
  if (rules.optimalVlsm) parts.push('optimale VLSM');
  if (rules.strictAllowedVlans) parts.push('exacte Allowed VLANs');
  if (rules.noUnusedUpPorts) parts.push('vrije poorten uit');
  if (rules.noUnusedCables) parts.push('geen losse kabels');
  return parts.join(' · ');
}

function formatCanvasFailureTag(failure) {
  if (!failure) return null;
  const code = failure.code || '';
  if (code.includes('SHUTDOWN') || code.includes('PORT_DOWN')) return '✕ Poort DOWN';
  if (code === 'CABLE_TYPE_MISMATCH') return '✕ Verkeerde kabel';
  if (code === 'MEDIA_MISMATCH') return '✕ Verkeerd medium';
  if (code.includes('GATEWAY')) return '✕ Gateway fout';
  if (code.includes('CONFLICT')) return '✕ IP-conflict';
  if (code === 'NATIVE_VLAN_MISMATCH') return '✕ Native mismatch';
  if (code.includes('VLAN')) return '✕ VLAN geblokkeerd';
  if (code.includes('VLSM') || code.includes('SUBNET')) return '✕ Subnet / VLSM';
  if (code === 'NO_ROUTE' || code === 'NO_PATH') return '✕ Geen pad';
  return failure.layer ? `✕ Fout (L${failure.layer})` : '✕ Verbinding gestopt';
}

function getFtueHintTarget(state, pendingPortKey) {
  if (!state || state.level?.id !== 'w1-l1' || state.status !== 'playing') return null;
  const hasPc1 = state.cables.some(
    (c) => (c.from.startsWith('pc1:') || c.to.startsWith('pc1:')) && evaluateLink(state, c).up
  );
  const hasPc2 = state.cables.some(
    (c) => (c.from.startsWith('pc2:') || c.to.startsWith('pc2:')) && evaluateLink(state, c).up
  );

  if (!hasPc1) {
    if (!pendingPortKey) return { type: 'port', portKey: 'pc1:Fa0', label: '1. Klik poort' };
    if (pendingPortKey === 'pc1:Fa0') return { type: 'port', portKey: 'sw1:Fa0/1', label: '2. Sluit aan' };
  } else if (!hasPc2) {
    if (!pendingPortKey) return { type: 'port', portKey: 'pc2:Fa0', label: '3. Klik PC-2' };
    if (pendingPortKey === 'pc2:Fa0') {
      const sw1Free = state.cables.some((c) => c.from === 'sw1:Fa0/2' || c.to === 'sw1:Fa0/2')
        ? 'sw1:Fa0/1'
        : 'sw1:Fa0/2';
      return { type: 'port', portKey: sw1Free, label: '4. Sluit aan' };
    }
  } else {
    return { type: 'verify', label: 'Klaar — test!' };
  }
  return null;
}

export function renderWorkbenchView({
  state,
  world,
  devicesCatalog,
  selectedCableType,
  selectedDeviceId,
  activeSlotId,
  pendingPortKey,
  showIos,
  showDossier = false,
  dossierWorldId = null,
  checklistOpen = false,
  activeControlTab = null,
  audioMuted,
  canUndo = false,
  lastConnectedCableId = null,
  nextLevel,
  pingAnimation,
  onBackToMap,
  onToggleIos,
  onToggleDossier,
  onSelectDossierTab,
  onToggleChecklist,
  onSelectControlTab,
  onToggleAudio,
  onSelectDevice,
  onSelectCable,
  onPortClick,
  onConnectPorts,
  onDisconnectCable,
  onSelectSlot,
  onSetBlock,
  onRemoveBlock,
  onUpdatePort,
  onUpdateDevice,
  onUndo,
  onVerify,
  onRevealHint,
  onRestart,
  onNextLevel,
}) {
  const root = document.createElement('div');
  root.className = 'lan-app lan-app-workbench';

  const level = state.level;
  const ver = state.lastVerification;
  const ftueTarget = getFtueHintTarget(state, pendingPortKey);

  // 1. Topbar met 3-fouten zekeringen, Velddossier & IOS-knop
  const topbar = document.createElement('header');
  topbar.className = 'lan-topbar';

  const left = document.createElement('div');
  left.className = 'lan-brand';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.id = 'lan-back-to-map';
  backBtn.className = 'lan-btn';
  backBtn.textContent = '← Kaart';
  backBtn.addEventListener('click', onBackToMap);
  left.appendChild(backBtn);

  const titleWrap = document.createElement('div');
  titleWrap.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <strong style="font-size:15px">${world ? `Wereld ${world.order}` : 'Eindeloos'} · ${level.title}</strong>
    </div>
  `;
  left.appendChild(titleWrap);

  const right = document.createElement('div');
  right.className = 'lan-topbar-actions';

  const mistakeBox = document.createElement('div');
  mistakeBox.id = 'lan-mistakes-indicator';
  mistakeBox.className = `lan-mistakes-box${
    state.mistakes >= 2 ? ' danger' : state.mistakes === 1 ? ' warn' : ''
  }`;
  let dotsHtml = '';
  for (let i = 1; i <= state.maxMistakes; i++) {
    dotsHtml += `<span class="lan-fuse-dot${i <= state.mistakes ? ' blown' : ''}"></span>`;
  }
  mistakeBox.innerHTML = `
    <span>Fouten: ${state.mistakes}/${state.maxMistakes}</span>
    <span class="lan-fuse-dots">${dotsHtml}</span>
  `;
  right.appendChild(mistakeBox);

  const dossierBtn = document.createElement('button');
  dossierBtn.type = 'button';
  dossierBtn.id = 'lan-dossier-toggle';
  dossierBtn.className = `lan-btn${showDossier ? ' lan-btn-active' : ''}`;
  dossierBtn.textContent = 'Velddossier';
  dossierBtn.title = 'Open naslag-spiekkaart voor deze wereld (geen hint-straf)';
  if (onToggleDossier) {
    dossierBtn.addEventListener('click', onToggleDossier);
  }
  right.appendChild(dossierBtn);

  const iosBtn = document.createElement('button');
  iosBtn.type = 'button';
  iosBtn.id = 'lan-ios-toggle';
  iosBtn.className = `lan-btn${showIos ? ' lan-btn-active' : ''}`;
  iosBtn.textContent = 'IOS {}';
  iosBtn.title = 'Open de live Cisco IOS-inspecteur (Lemniscaat)';
  iosBtn.addEventListener('click', onToggleIos);
  right.appendChild(iosBtn);

  const audioBtn = document.createElement('button');
  audioBtn.type = 'button';
  audioBtn.id = 'lan-audio-toggle';
  audioBtn.className = 'lan-btn';
  audioBtn.textContent = audioMuted ? '🔇' : '🔊';
  audioBtn.title = audioMuted ? 'Geluid aanzetten' : 'Geluid uitzetten';
  audioBtn.addEventListener('click', onToggleAudio);
  right.appendChild(audioBtn);

  topbar.append(left, right);
  root.appendChild(topbar);

  // 2. Workbench Layout
  const layout = document.createElement('div');
  layout.className = `lan-workbench-layout${showIos ? ' with-ios' : ''}`;

  // LEFT SIDEBAR
  const sidebar = document.createElement('aside');
  sidebar.className = 'lan-sidebar';

  const missionGoal = level.missionGoal || '';
  const scenarioText = level.scenario || level.briefing || '';
  if (missionGoal || scenarioText) {
    const scenarioSec = document.createElement('div');
    scenarioSec.className = 'lan-panel-section';
    scenarioSec.innerHTML = `
      <div class="lan-section-head-row">
        <span class="lan-section-label">Opdracht</span>
        ${level.workedExample ? '<span class="lan-worked-badge" id="lan-worked-badge">Voorbeeld vooringevuld</span>' : ''}
      </div>
      <div class="lan-scenario-box" id="lan-scenario-box">
        ${missionGoal ? `<p class="lan-mission-goal" id="lan-mission-goal">${missionGoal}</p>` : ''}
        ${scenarioText ? `<p class="lan-mission-context">${scenarioText}</p>` : ''}
      </div>
    `;
    sidebar.appendChild(scenarioSec);
  }

  // Uitklapbare Verificatie-checklist (standaard ingeklapt bij start van level)
  const checkSec = document.createElement('div');
  checkSec.className = 'lan-panel-section lan-checklist-collapsible';

  const totalObjectives = (level.objectives || []).length;
  const passedObjectives = ver?.objectiveResults
    ? ver.objectiveResults.filter((r) => r.passed).length
    : null;
  const badgeClass =
    passedObjectives === null
      ? ''
      : passedObjectives === totalObjectives
        ? ' ok'
        : ' fail';
  const badgeText =
    passedObjectives === null
      ? `${totalObjectives} ${totalObjectives === 1 ? 'doel' : 'doelen'}`
      : `${passedObjectives}/${totalObjectives}`;

  const checkToggle = document.createElement('button');
  checkToggle.type = 'button';
  checkToggle.id = 'lan-checklist-toggle';
  checkToggle.className = `lan-checklist-toggle${checklistOpen ? ' open' : ''}`;
  checkToggle.setAttribute('aria-expanded', checklistOpen ? 'true' : 'false');
  checkToggle.setAttribute('aria-controls', 'lan-checklist');
  checkToggle.innerHTML = `
    <span class="lan-checklist-toggle-left">
      <span class="lan-checklist-chevron" aria-hidden="true">${checklistOpen ? '▾' : '▸'}</span>
      <span class="lan-section-label">Verificatie-checklist</span>
    </span>
    <span class="lan-checklist-badge${badgeClass}">${badgeText}</span>
  `;
  if (onToggleChecklist) {
    checkToggle.addEventListener('click', onToggleChecklist);
  }
  checkSec.appendChild(checkToggle);

  const ul = document.createElement('ul');
  ul.className = 'lan-checklist';
  ul.id = 'lan-checklist';
  ul.hidden = !checklistOpen;

  level.objectives.forEach((obj, idx) => {
    const objRes = ver?.objectiveResults?.[idx];
    const li = document.createElement('li');
    li.className = `lan-check-item${
      objRes ? (objRes.passed ? ' passed' : ' failed') : ''
    }`;
    const icon = objRes ? (objRes.passed ? '✓' : '!') : '·';
    li.innerHTML = `
      <span class="lan-check-icon">${icon}</span>
      <span>${obj.label}</span>
    `;
    ul.appendChild(li);
  });
  checkSec.appendChild(ul);
  sidebar.appendChild(checkSec);

  const ctaWrap = document.createElement('div');
  ctaWrap.className = 'lan-sidebar-cta';

  const pingBtn = document.createElement('button');
  pingBtn.type = 'button';
  pingBtn.id = 'lan-ping-test-btn';
  pingBtn.className = `lan-btn lan-btn-success lan-ping-btn${
    ftueTarget?.type === 'verify' ? ' lan-ftue-pulse' : ''
  }`;
  pingBtn.disabled = state.status !== 'playing';
  pingBtn.textContent = 'Test verbinding';
  pingBtn.addEventListener('click', onVerify);
  ctaWrap.appendChild(pingBtn);

  // Vooraf zichtbare 3-sterren eis zodat spelers nooit verrast worden
  const starReq = document.createElement('div');
  starReq.className = 'lan-star-req';
  starReq.id = 'lan-star-req';
  starReq.innerHTML = `<span class="lan-star-filled">★★★</span> <span>${formatThreeStarSummary(level)}</span>`;
  ctaWrap.appendChild(starReq);

  const secRow = document.createElement('div');
  secRow.className = 'lan-secondary-row lan-secondary-row-3';

  const hintBtn = document.createElement('button');
  hintBtn.type = 'button';
  hintBtn.id = 'lan-hint-btn';
  hintBtn.className = 'lan-btn';
  const maxHints = Math.max(3, (level.hints || []).length);
  const revealedCount = (state.dynamicHints || []).length;
  hintBtn.disabled = revealedCount >= maxHints || state.status !== 'playing';
  hintBtn.textContent = `? Hint (${revealedCount}/${maxHints})`;
  hintBtn.title = 'Vraag een slimme hint op basis van wat nu nog open staat';
  hintBtn.addEventListener('click', onRevealHint);

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.id = 'lan-undo-btn';
  undoBtn.className = 'lan-btn';
  undoBtn.disabled = !canUndo;
  undoBtn.textContent = '↩';
  undoBtn.title = 'Laatste stap ongedaan maken (Ctrl+Z)';
  if (onUndo) {
    undoBtn.addEventListener('click', onUndo);
  }

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.id = 'lan-manual-restart-btn';
  resetBtn.className = 'lan-btn';
  resetBtn.textContent = '↺ Herstart';
  resetBtn.addEventListener('click', onRestart);

  secRow.append(hintBtn, undoBtn, resetBtn);
  ctaWrap.appendChild(secRow);
  sidebar.appendChild(ctaWrap);

  // Packet Tracer Link Legend compact in sidebar
  const legend = document.createElement('div');
  legend.className = 'lan-pt-legend';
  legend.innerHTML = `
    <div class="lan-section-label">Link-indicatoren</div>
    <div class="lan-pt-legend-row">
      <span><b style="color:#22c55e">▲</b> Link UP</span>
      <span><b style="color:#ef4444">▲</b> Down / Fout</span>
      <span><b style="color:#f59e0b">●</b> L2 Mismatch</span>
    </div>
  `;
  sidebar.appendChild(legend);

  if (ver && !ver.passed && ver.firstFailure) {
    const diag = document.createElement('div');
    diag.className = 'lan-diagnosis-card error';
    diag.id = 'lan-diagnosis-card';
    const layerLabel =
      ver.firstFailure.layer === 1
        ? 'OSI Laag 1 · Fysiek'
        : ver.firstFailure.layer === 2
          ? 'OSI Laag 2 · Switching / VLAN'
          : 'OSI Laag 3 · Netwerk / IP';
    diag.innerHTML = `
      <div class="lan-osi-badge">${layerLabel}</div>
      <div>${ver.firstFailure.message}</div>
    `;
    sidebar.appendChild(diag);
  } else if (ver && ver.passed) {
    const diag = document.createElement('div');
    diag.className = 'lan-diagnosis-card success';
    diag.id = 'lan-diagnosis-card';
    diag.innerHTML = `
      <div class="lan-osi-badge">ICMP Echo Reply OK</div>
      <div>${level.completionEffect || 'Alle verbindingstests zijn succesvol afgerond!'}</div>
    `;
    sidebar.appendChild(diag);
  }

  const shownHints = state.dynamicHints || [];
  if (shownHints.length > 0) {
    const hintsBox = document.createElement('div');
    hintsBox.className = 'lan-hints-box';
    hintsBox.id = 'lan-hints-box';
    shownHints.forEach((hintEntry, idx) => {
      const h = document.createElement('div');
      h.className = 'lan-hint-item';
      const badge =
        hintEntry.layer === 1
          ? 'Laag 1'
          : hintEntry.layer === 2
            ? 'Laag 2'
            : hintEntry.layer === 3
              ? 'Laag 3'
              : `Hint ${idx + 1}`;
      h.innerHTML = `<span class="lan-hint-layer-tag">${badge}</span><span>${hintEntry.text}</span>`;
      hintsBox.appendChild(h);
    });
    sidebar.appendChild(hintsBox);
  }

  layout.appendChild(sidebar);

  // CENTER COLUMN: Kabelkeuze boven het veld + Logical Workspace + Per-Onderdeel Controls
  const stageCol = document.createElement('main');
  stageCol.className = 'lan-stage-column';

  const topoWrap = document.createElement('div');
  topoWrap.className = 'lan-topology-wrap lan-pt-workspace';
  topoWrap.id = 'lan-topology-canvas';

  const cableUnlocked = (level.unlockedControls || []).includes('cable');
  const cableMeta = devicesCatalog.cableTypes[selectedCableType];

  if (cableUnlocked && (level.availableCables || []).length > 0) {
    stageCol.appendChild(
      renderCableTray({
        level,
        devicesCatalog,
        selectedCableType,
        pendingPortKey,
        restartCount: state.restartCount,
        onSelectCable,
      })
    );
  } else {
    const hintBar = document.createElement('div');
    hintBar.className = 'lan-topology-hint-bar';
    hintBar.innerHTML = `
      <span class="lan-mode-pill">Logical Workspace · Klik een netwerkapparaat om te inspecteren</span>
      ${state.restartCount > 0 ? `<span class="lan-mode-pill">Poging #${state.restartCount + 1}</span>` : ''}
    `;
    stageCol.appendChild(hintBar);
  }

  // Subnet-zones / LAN-clouds op de achtergrond voor Wereld 2 & 3 (als er een router is)
  const hasRouter = level.devices.some((d) => d.type === 'router');
  if (hasRouter) {
    const leftHosts = level.devices.filter((d) => d.x < 45 && d.type !== 'router');
    const rightHosts = level.devices.filter((d) => d.x > 55 && d.type !== 'router');
    if (leftHosts.length > 0 && rightHosts.length > 0) {
      const leftIp = leftHosts.map((d) => resolveDeviceIp(state, d.id)?.parsed?.networkCidr).find(Boolean);
      const rightIp = rightHosts.map((d) => resolveDeviceIp(state, d.id)?.parsed?.networkCidr).find(Boolean);

      const zoneL = document.createElement('div');
      zoneL.className = 'lan-subnet-cloud left';
      zoneL.innerHTML = `<span>LAN-A${leftIp ? ` · ${leftIp}` : ''}</span>`;
      topoWrap.appendChild(zoneL);

      const zoneR = document.createElement('div');
      zoneR.className = 'lan-subnet-cloud right';
      zoneR.innerHTML = `<span>LAN-B${rightIp ? ` · ${rightIp}` : ''}</span>`;
      topoWrap.appendChild(zoneR);
    }
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'lan-cables-svg');
  topoWrap.appendChild(svg);

  let dragOriginKey = null;
  let previewLine = null;

  const linkEvalByPort = new Map();
  for (const cable of state.cables) {
    const ev = evaluateLink(state, cable);
    linkEvalByPort.set(cable.from, ev);
    linkEvalByPort.set(cable.to, ev);
  }

  const failedNodeId = ver && !ver.passed ? ver.firstFailure?.nodeId : null;

  // Render Device Nodes
  for (const dev of level.devices) {
    const hostVlanId =
      (dev.type === 'pc' || dev.type === 'server') && Array.isArray(level.vlans)
        ? getHostConnectedVlan(state, dev.id)
        : null;
    const hostVlanMeta = hostVlanId ? getVlanMeta(level, hostVlanId) : null;

    const node = document.createElement('div');
    node.className = `lan-cisco-node type-${dev.type}${
      dev.id === selectedDeviceId ? ' selected' : ''
    }${dev.id === failedNodeId ? ' fail-highlight' : ''}`;
    node.id = `lan-device-${dev.id}`;
    node.dataset.deviceId = dev.id;
    node.dataset.targetX = String(dev.x);
    node.dataset.targetY = String(dev.y);
    node.style.left = `${dev.x}%`;
    node.style.top = `${dev.y}%`;
    if (hostVlanMeta) {
      node.style.setProperty('--vlan-ring', hostVlanMeta.color);
      node.classList.add('has-vlan-ring');
    }

    node.addEventListener('click', (ev) => {
      if (ev.target.closest('.lan-port-socket')) return;
      onSelectDevice(dev.id);
    });

    // Zichtbare fout-stop badge direct op het blokkerende apparaat op het canvas
    if (dev.id === failedNodeId && ver?.firstFailure) {
      const failTag = formatCanvasFailureTag(ver.firstFailure);
      if (failTag) {
        const failBadge = document.createElement('div');
        failBadge.className = 'lan-canvas-fail-badge';
        failBadge.id = 'lan-canvas-fail-badge';
        failBadge.textContent = failTag;
        node.appendChild(failBadge);
      }
    }

    // VLAN-badge boven PC in Wereld 4
    if (hostVlanMeta) {
      const vBadge = document.createElement('div');
      vBadge.className = 'lan-cisco-vlan-badge';
      vBadge.style.background = hostVlanMeta.color;
      vBadge.textContent = `VLAN ${hostVlanMeta.id} · ${hostVlanMeta.name}`;
      node.appendChild(vBadge);
    }

    // SVG-symbool
    const iconBox = document.createElement('div');
    iconBox.className = 'lan-cisco-icon-wrap';
    iconBox.innerHTML = getCiscoDeviceSvg(dev);
    node.appendChild(iconBox);

    // Hostname & IP/Gateway labels
    const labelBlock = document.createElement('div');
    labelBlock.className = 'lan-cisco-labels';
    let ipSummary = '';
    if (dev.type === 'router') {
      const rLines = (dev.ports || [])
        .map((p) => {
          const parsed = resolvePortIp(state, portKey(dev.id, p.name));
          return parsed ? `${p.name}: ${parsed.cidr}` : null;
        })
        .filter(Boolean);
      ipSummary = rLines.join('<br>');
    } else {
      const info = resolveDeviceIp(state, dev.id);
      if (info?.parsed) ipSummary = info.parsed.cidr;
      if (info?.gateway || !dev.gatewayLocked) {
        ipSummary += `${ipSummary ? '<br>' : ''}GW: ${info?.gateway || '—'}`;
      }
    }

    labelBlock.innerHTML = `
      <div class="lan-cisco-hostname">${dev.label}</div>
      ${ipSummary ? `<div class="lan-cisco-subip">${ipSummary}</div>` : ''}
    `;
    node.appendChild(labelBlock);

    // Compacte poort-aansluitingen direct onder het symbool
    const portsRow = document.createElement('div');
    portsRow.className = 'lan-ports-row cisco-ports';

    for (const p of dev.ports || []) {
      const key = portKey(dev.id, p.name);
      const cfg = state.portConfigs[key] || { adminUp: true, mode: 'access', accessVlan: 1 };
      const linkEv = linkEvalByPort.get(key);
      const isFtuePort = ftueTarget?.type === 'port' && ftueTarget.portKey === key;

      let statusTri = 'idle';
      if (!cfg.adminUp) {
        statusTri = 'down';
      } else if (linkEv) {
        statusTri = linkEv.up ? 'up' : 'down';
      }

      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.id = `lan-port-${dev.id}-${p.name.replace(/[^a-zA-Z0-9]/g, '-')}`;
      pBtn.className = `lan-port-socket${pendingPortKey === key ? ' active-source' : ''}${
        !cfg.adminUp ? ' port-shutdown' : ''
      }${linkEv ? ` port-connected ${linkEv.up ? 'port-up' : 'port-down'}` : ''}${
        isFtuePort ? ' lan-ftue-pulse' : ''
      }`;
      pBtn.dataset.portKey = key;
      pBtn.title = `${key} (${p.media}) · ${cfg.adminUp ? 'no shutdown (UP)' : 'shutdown (DOWN)'}`;

      const showVlanDot =
        dev.type === 'switch' &&
        p.media !== 'console' &&
        Array.isArray(level.vlans) &&
        level.vlans.length > 0;
      const vMeta = getVlanMeta(level, cfg.accessVlan);

      pBtn.innerHTML = `
        <span class="lan-pt-tri ${statusTri}">▲</span>
        ${
          showVlanDot
            ? cfg.mode === 'trunk'
              ? `<span class="lan-vlan-dot" title="802.1Q Trunk" style="background:linear-gradient(135deg,#006699 50%,#f59e0b 50%)"></span>`
              : `<span class="lan-vlan-dot" style="background:${vMeta ? vMeta.color : '#64748b'}"></span>`
            : ''
        }
        <span>${p.name}</span>
        ${isFtuePort ? `<span class="lan-ftue-tip">${ftueTarget.label}</span>` : ''}
      `;

      pBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (cableUnlocked) {
          onPortClick(key);
        } else {
          onSelectDevice(dev.id);
        }
      });

      if (cableUnlocked) {
        pBtn.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0) return;
          dragOriginKey = key;
        });
      }

      portsRow.appendChild(pBtn);
    }

    node.appendChild(portsRow);
    topoWrap.appendChild(node);
  }

  // Sleep-preview handler (vloeiende patchkabel-boog vanaf de onderste jack van de bronpoort)
  if (cableUnlocked) {
    topoWrap.addEventListener('pointermove', (ev) => {
      if (!dragOriginKey) return;
      const originEl = topoWrap.querySelector(`[data-port-key="${CSS.escape(dragOriginKey)}"]`);
      if (!originEl) return;
      const canvasRect = topoWrap.getBoundingClientRect();
      const r1 = originEl.getBoundingClientRect();
      const x1 = r1.left - canvasRect.left + r1.width / 2;
      const y1 = r1.bottom - canvasRect.top + 1;
      const x2 = ev.clientX - canvasRect.left;
      const y2 = ev.clientY - canvasRect.top;
      const drop = Math.max(36, Math.min(72, Math.hypot(x2 - x1, y2 - y1) * 0.25));
      const d = `M ${x1} ${y1} C ${x1} ${y1 + drop} ${x2} ${y2 + drop * 0.5} ${x2} ${y2}`;

      if (!previewLine) {
        previewLine = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        previewLine.setAttribute('fill', 'none');
        previewLine.setAttribute('stroke', cableMeta?.color || '#1c1f1a');
        previewLine.setAttribute('stroke-width', '3.6');
        previewLine.setAttribute('stroke-linecap', 'round');
        if (cableMeta?.dash) previewLine.setAttribute('stroke-dasharray', cableMeta.dash);
        previewLine.setAttribute('opacity', '0.88');
        svg.appendChild(previewLine);
      }
      previewLine.setAttribute('d', d);
    });

    const endDrag = (ev) => {
      if (!dragOriginKey) return;
      const fromKey = dragOriginKey;
      dragOriginKey = null;
      if (previewLine) {
        previewLine.remove();
        previewLine = null;
      }
      const targetPort = ev.target?.closest?.('.lan-port-socket');
      if (targetPort && targetPort.dataset.portKey && targetPort.dataset.portKey !== fromKey) {
        onConnectPorts(fromKey, targetPort.dataset.portKey);
      }
    };

    topoWrap.addEventListener('pointerup', endDrag);
    topoWrap.addEventListener('pointerleave', endDrag);
  }

  stageCol.appendChild(topoWrap);

  // Per-onderdeel Controls Dock (alleen tonen als er onderste bediening is)
  const controlsDock = renderControlsDock({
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
  });
  if (controlsDock) {
    stageCol.appendChild(controlsDock);
  }

  layout.appendChild(stageCol);

  if (showIos) {
    layout.appendChild(
      renderIosInspector({
        state,
        selectedDeviceId,
        onSelectDevice,
        onClose: onToggleIos,
      })
    );
  }

  root.appendChild(layout);

  const syncTopologyLayout = () => {
    if (!topoWrap.isConnected) return;
    layoutTopologyNodes(topoWrap);
    drawPacketTracerCables({
      topoWrap,
      svg,
      state,
      devicesCatalog,
      pingAnimation,
      lastConnectedCableId,
      onDisconnectCable,
    });
  };

  requestAnimationFrame(syncTopologyLayout);

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (!topoWrap.isConnected) {
        ro.disconnect();
        return;
      }
      syncTopologyLayout();
    });
    ro.observe(topoWrap);
  }

  // MODAL 1: Level Voltooid
  if (state.status === 'completed' && ver) {
    const modal = document.createElement('div');
    modal.className = 'lan-modal-backdrop';
    modal.id = 'lan-victory-modal';
    modal.innerHTML = `
      <div class="lan-modal-card">
        <div class="lan-modal-stars" id="lan-victory-stars">${renderStarsBig(ver.stars)}</div>
        <h2 class="lan-modal-title">${
          ver.stars === 3
            ? 'Netwerkmeester!'
            : ver.stars === 2
              ? 'Netjes gebouwd!'
              : 'Netwerk Online!'
        }</h2>
        ${
          level.completionEffect
            ? `<div class="lan-victory-effect" id="lan-victory-effect">
                 <span class="lan-victory-effect-label">Effect in het scenario</span>
                 <p>${level.completionEffect}</p>
               </div>`
            : ''
        }
        <p class="lan-modal-desc">
          Level <strong>${level.title}</strong> gehaald met <strong>${ver.mistakes}/${ver.maxMistakes} fouten</strong>.
          ${level.endless ? 'Klaar voor het volgende eindeloze ticket?' : nextLevel ? `Volgend level <strong>${nextLevel.title}</strong> is nu vrijgespeeld!` : 'Alle MVP-levels voltooid!'}
        </p>
        ${
          ver.qualityTips?.length
            ? `<div class="lan-modal-tips"><strong>Tip voor 3 sterren:</strong><br>${ver.qualityTips.join('<br>')}</div>`
            : ''
        }
        <div class="lan-modal-actions" id="lan-victory-actions"></div>
      </div>
    `;

    const acts = modal.querySelector('#lan-victory-actions');
    if (nextLevel || level.endless) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.id = 'lan-next-level-btn';
      nextBtn.className = 'lan-btn lan-btn-primary';
      nextBtn.textContent = level.endless ? 'Volgend ticket →' : 'Volgend level →';
      nextBtn.addEventListener('click', onNextLevel);
      acts.appendChild(nextBtn);
    }

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.id = 'lan-replay-level-btn';
    replayBtn.className = 'lan-btn';
    replayBtn.textContent = ver.stars < 3 ? 'Opnieuw voor 3 ★' : 'Opnieuw spelen';
    replayBtn.addEventListener('click', onRestart);
    acts.appendChild(replayBtn);

    const mapBtn = document.createElement('button');
    mapBtn.type = 'button';
    mapBtn.id = 'lan-victory-map-btn';
    mapBtn.className = 'lan-btn';
    mapBtn.textContent = 'Naar kaart';
    mapBtn.addEventListener('click', onBackToMap);
    acts.appendChild(mapBtn);

    root.appendChild(modal);
  }

  // MODAL 2: 3 Fouten -> Automatische herstart
  if (state.status === 'must_restart' && ver) {
    const modal = document.createElement('div');
    modal.className = 'lan-modal-backdrop';
    modal.id = 'lan-restart-modal';
    modal.innerHTML = `
      <div class="lan-modal-card">
        <div style="font-size:38px;line-height:1">🔄</div>
        <h2 class="lan-modal-title">3 fouten bereikt — Level herstart</h2>
        <p class="lan-modal-desc">
          Je hebt 3 van de 3 foutkansen gebruikt. Het huidige level start direct opnieuw op schone lei — je voortgang op de kaart blijft bewaard.
        </p>
        ${
          ver.firstFailure
            ? `<div class="lan-diagnosis-card error" style="text-align:left">
                 <div class="lan-osi-badge">Laatste oorzaak (OSI Laag ${ver.firstFailure.layer || '?'})</div>
                 <div>${ver.firstFailure.message}</div>
               </div>`
            : ''
        }
        <div class="lan-modal-actions" id="lan-restart-actions"></div>
      </div>
    `;

    const acts = modal.querySelector('#lan-restart-actions');
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.id = 'lan-confirm-restart-btn';
    retryBtn.className = 'lan-btn lan-btn-primary';
    retryBtn.textContent = '↺ Direct opnieuw proberen';
    retryBtn.addEventListener('click', onRestart);
    acts.appendChild(retryBtn);

    const mapBtn = document.createElement('button');
    mapBtn.type = 'button';
    mapBtn.className = 'lan-btn';
    mapBtn.textContent = 'Terug naar kaart';
    mapBtn.addEventListener('click', onBackToMap);
    acts.appendChild(mapBtn);

    root.appendChild(modal);
  }

  // MODAL 3: Compact Velddossier (CCNA-spiekkaart zonder hint-straf)
  if (showDossier) {
    root.appendChild(
      renderVelddossierModal({
        activeWorldId: dossierWorldId || level.worldId || 'world-1',
        onSelectTab: onSelectDossierTab,
        onClose: onToggleDossier,
      })
    );
  }

  return root;
}

function clampRange(val, minVal, maxVal) {
  if (minVal > maxVal) return (minVal + maxVal) / 2;
  return Math.max(minVal, Math.min(maxVal, val));
}

/**
 * Botsingsvrije positionering + automatische schaling voor Cisco-nodes in het speelveld:
 * garandeert dat apparaten altijd met ruimte ertussen én binnen de randen blijven,
 * ook bij volle 6-apparaat levels, smalle vensters of geopende IOS-inspecteur.
 */
function layoutTopologyNodes(topoWrap) {
  const rect = topoWrap.getBoundingClientRect();
  const W = rect.width;
  const H = rect.height;
  if (W < 60 || H < 60) return;

  const nodeEls = Array.from(topoWrap.querySelectorAll('.lan-cisco-node'));
  if (nodeEls.length === 0) return;

  const rawItems = nodeEls.map((el) => ({
    el,
    targetX: Number(el.dataset.targetX || 50),
    targetY: Number(el.dataset.targetY || 50),
    rawW: el.offsetWidth || 120,
    rawH: el.offsetHeight || 96,
  }));

  const PAD_X = 14;
  const PAD_Y = 12;
  const BOTTOM_RESERVE = Math.min(46, Math.max(26, H * 0.12));
  const MIN_GAP_X = 16;
  const MIN_GAP_Y = 16;
  const SCALES = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58];

  let chosen = null;

  for (const scale of SCALES) {
    const items = rawItems.map((it) => {
      const w = it.rawW * scale;
      const h = it.rawH * scale;
      const x = clampRange((it.targetX / 100) * W, PAD_X + w / 2, W - PAD_X - w / 2);
      const y = clampRange((it.targetY / 100) * H, PAD_Y + h / 2, H - BOTTOM_RESERVE - h / 2);
      return { ...it, w, h, x, y };
    });

    for (let iter = 0; iter < 32; iter++) {
      let moved = false;

      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDx = (a.w + b.w) / 2 + MIN_GAP_X;
          const minDy = (a.h + b.h) / 2 + MIN_GAP_Y;
          const penX = minDx - Math.abs(dx);
          const penY = minDy - Math.abs(dy);

          if (penX > 0 && penY > 0) {
            moved = true;
            const sameRow = Math.abs(a.targetY - b.targetY) < 12;
            const sameCol = Math.abs(a.targetX - b.targetX) < 12;
            const pushX = sameRow || (!sameCol && penX <= penY);

            if (pushX) {
              const dir = dx === 0 ? (b.targetX >= a.targetX ? 1 : -1) : Math.sign(dx);
              const shift = penX / 2 + 0.5;
              a.x -= dir * shift;
              b.x += dir * shift;
            } else {
              const dir = dy === 0 ? (b.targetY >= a.targetY ? 1 : -1) : Math.sign(dy);
              const shift = penY / 2 + 0.5;
              a.y -= dir * shift;
              b.y += dir * shift;
            }
          }
        }
      }

      for (const it of items) {
        it.x = clampRange(it.x, PAD_X + it.w / 2, W - PAD_X - it.w / 2);
        it.y = clampRange(it.y, PAD_Y + it.h / 2, H - BOTTOM_RESERVE - it.h / 2);
      }

      if (!moved) break;
    }

    // Controleer of alle paren nu echt botsingsvrij zijn én binnen het canvas passen
    let hasCollision = false;
    for (let i = 0; i < items.length && !hasCollision; i++) {
      const a = items[i];
      if (
        a.x - a.w / 2 < PAD_X - 1 ||
        a.x + a.w / 2 > W - PAD_X + 1 ||
        a.y - a.h / 2 < PAD_Y - 1 ||
        a.y + a.h / 2 > H - 10
      ) {
        hasCollision = true;
        break;
      }
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        const penX = (a.w + b.w) / 2 + MIN_GAP_X - Math.abs(b.x - a.x);
        const penY = (a.h + b.h) / 2 + MIN_GAP_Y - Math.abs(b.y - a.y);
        if (penX > 1 && penY > 1) {
          hasCollision = true;
          break;
        }
      }
    }

    chosen = { scale, items };
    if (!hasCollision) break;
  }

  if (!chosen) return;
  for (const it of chosen.items) {
    it.el.style.left = `${it.x.toFixed(1)}px`;
    it.el.style.top = `${it.y.toFixed(1)}px`;
    it.el.style.setProperty('--node-scale', String(chosen.scale));
  }
}

function cubicPoint(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function cubicTangentAngle(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const dx =
    3 * mt * mt * (p1.x - p0.x) +
    6 * mt * t * (p2.x - p1.x) +
    3 * t * t * (p3.x - p2.x);
  const dy =
    3 * mt * mt * (p1.y - p0.y) +
    6 * mt * t * (p2.y - p1.y) +
    3 * t * t * (p3.y - p2.y);
  return (Math.atan2(dy, dx) * 180) / Math.PI + 90;
}

function drawConnectorPlug(svg, x, y, cableColor, statusColor) {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('transform', `translate(${x}, ${y})`);

  // Metalen contactpin die strak in de poort-jack steekt
  const tip = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  tip.setAttribute('x', '-3.5');
  tip.setAttribute('y', '-2');
  tip.setAttribute('width', '7');
  tip.setAttribute('height', '4');
  tip.setAttribute('rx', '1');
  tip.setAttribute('fill', '#d6ae52');
  tip.setAttribute('stroke', '#3b321b');
  tip.setAttribute('stroke-width', '0.9');

  // Stekkerbehuizing (RJ45 / SFP / Console boot)
  const body = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  body.setAttribute('x', '-5');
  body.setAttribute('y', '1.5');
  body.setAttribute('width', '10');
  body.setAttribute('height', '8.5');
  body.setAttribute('rx', '2');
  body.setAttribute('fill', '#22261e');
  body.setAttribute('stroke', '#555a45');
  body.setAttribute('stroke-width', '1');

  // Kabelkleur-kraag (strain relief) onderaan de stekker
  const collar = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  collar.setAttribute('x', '-3.2');
  collar.setAttribute('y', '9.5');
  collar.setAttribute('width', '6.4');
  collar.setAttribute('height', '3.2');
  collar.setAttribute('rx', '1.2');
  collar.setAttribute('fill', cableColor);

  // Status-LED puntje op de stekker
  const led = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  led.setAttribute('cx', '0');
  led.setAttribute('cy', '5.7');
  led.setAttribute('r', '2.1');
  led.setAttribute('fill', statusColor);

  g.append(tip, body, collar, led);
  svg.appendChild(g);
}

function drawLinkTriangle(svg, x, y, angleDeg, color, isCircle = false) {
  if (isCircle) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', String(x));
    c.setAttribute('cy', String(y));
    c.setAttribute('r', '4.8');
    c.setAttribute('fill', color);
    c.setAttribute('stroke', '#f8f5eb');
    c.setAttribute('stroke-width', '1.4');
    svg.appendChild(c);
    return;
  }
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  poly.setAttribute('points', '0,-5.5 5.5,4.5 -5.5,4.5');
  poly.setAttribute('fill', color);
  poly.setAttribute('stroke', '#f8f5eb');
  poly.setAttribute('stroke-width', '1.3');
  poly.setAttribute('transform', `translate(${x}, ${y}) rotate(${angleDeg})`);
  svg.appendChild(poly);
}

function rectOverlapArea(a, b) {
  const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return ox * oy;
}

function drawPacketTracerCables({
  topoWrap,
  svg,
  state,
  devicesCatalog,
  pingAnimation,
  lastConnectedCableId = null,
  onDisconnectCable,
}) {
  const rect = topoWrap.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
  svg.innerHTML = '';

  const portAnchor = (key) => {
    const el = topoWrap.querySelector(`[data-port-key="${CSS.escape(key)}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: r.left - rect.left + r.width / 2,
      y: r.bottom - rect.top + 1,
    };
  };

  // Verzamel kaart- en poort-bounding boxes voor botsingsvrije kabels en loskoppel-pills
  const nodeBoxes = Array.from(topoWrap.querySelectorAll('.lan-cisco-node')).map((el) => {
    const r = el.getBoundingClientRect();
    return {
      deviceId: el.dataset.deviceId,
      left: r.left - rect.left - 5,
      right: r.right - rect.left + 5,
      top: r.top - rect.top - 5,
      bottom: r.bottom - rect.top + 12,
    };
  });

  const portBoxes = Array.from(topoWrap.querySelectorAll('.lan-port-socket')).map((el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left - rect.left - 4,
      right: r.right - rect.left + 4,
      top: r.top - rect.top - 3,
      bottom: r.bottom - rect.top + 13,
    };
  });

  const placedPillRects = [];
  const cablePaths = new Map();
  const maxY = rect.height - 16;

  // Twee lagen binnen de SVG: eerst alle kabels + stekkers, daarna alle labels zodat pills altijd bovenop liggen
  const wiresGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const overlaysGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svg.append(wiresGroup, overlaysGroup);

  const pickCleanPillPosition = (start, cp1, cp2, end, pillWidth, pillHeight, extraAvoidRects = []) => {
    const tList = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74];
    const dyOffsets = [0, 14, -14, 24, -24];
    const dxOffsets = [0, 24, -24, 46, -46];
    let best = null;

    for (const t of tList) {
      const pt = cubicPoint(start, cp1, cp2, end, t);
      for (const yOff of dyOffsets) {
        for (const xOff of dxOffsets) {
          const cx = Math.max(8 + pillWidth / 2, Math.min(rect.width - 8 - pillWidth / 2, pt.x + xOff));
          const cy = Math.max(14 + pillHeight / 2, Math.min(rect.height - 10 - pillHeight / 2, pt.y + yOff));
          const box = {
            left: cx - pillWidth / 2 - 2,
            right: cx + pillWidth / 2 + 2,
            top: cy - pillHeight / 2 - 2,
            bottom: cy + pillHeight / 2 + 2,
          };

          let penalty = Math.abs(t - 0.5) * 40 + Math.abs(yOff) * 1.4 + Math.abs(xOff) * 1.1;
          for (const pb of portBoxes) {
            const area = rectOverlapArea(box, pb);
            if (area > 0) penalty += 15000 + area * 8;
          }
          for (const nb of nodeBoxes) {
            const area = rectOverlapArea(box, nb);
            if (area > 0) penalty += 2400 + area * 3;
          }
          for (const pr of placedPillRects) {
            const area = rectOverlapArea(box, pr);
            if (area > 0) penalty += 6000 + area * 5;
          }
          for (const ex of extraAvoidRects) {
            const area = rectOverlapArea(box, ex);
            if (area > 0) penalty += 4000 + area * 4;
          }

          if (!best || penalty < best.penalty) {
            best = { cx, cy, box, penalty };
          }
        }
      }
    }

    placedPillRects.push(best.box);
    return best;
  };

  for (const cable of state.cables) {
    const a1 = portAnchor(cable.from);
    const a2 = portAnchor(cable.to);
    if (!a1 || !a2) continue;

    const devA = splitPortKey(cable.from).deviceId;
    const devB = splitPortKey(cable.to).deviceId;

    const ev = evaluateLink(state, cable);
    const meta = devicesCatalog.cableTypes[cable.type] || { color: '#1c1f1a', shortLabel: cable.type, dash: '' };
    const jacketColor = cable.type === 'straight' || cable.type === 'crossover' ? '#1c1f1a' : meta.color;

    const cfgA = state.portConfigs[cable.from];
    const cfgB = state.portConfigs[cable.to];
    const isTrunkMismatch =
      ev.up &&
      ((cfgA?.mode === 'trunk' && cfgB?.mode !== 'trunk') ||
        (cfgA?.mode !== 'trunk' && cfgB?.mode === 'trunk') ||
        (cfgA?.mode === 'trunk' && cfgB?.mode === 'trunk' && cfgA.nativeVlan !== cfgB.nativeVlan));

    const start = { x: a1.x, y: a1.y + 11 };
    const end = { x: a2.x, y: a2.y + 11 };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    const consoleExtra = cable.type === 'console' ? 18 : 0;

    let cp1;
    let cp2;
    if (Math.abs(dy) < 55) {
      // Horizontale / naast elkaar liggende apparaten: hangende U-boog vrij onder de kaartjes,
      // maar strakker als er een ander apparaat onder het midden ligt (zoals R1-Core -> SRV-Core boven SW-Pel)
      let drop = Math.max(40, Math.min(78, dist * 0.25)) + consoleExtra;
      const minX = Math.min(start.x, end.x) + 12;
      const maxX = Math.max(start.x, end.x) - 12;
      const baseBottom = Math.max(start.y, end.y);
      for (const nb of nodeBoxes) {
        if (nb.deviceId === devA || nb.deviceId === devB) continue;
        if (nb.right > minX && nb.left < maxX && nb.top > baseBottom - 8) {
          const safeDrop = Math.max(18, (nb.top - baseBottom - 8) * 1.15);
          drop = Math.min(drop, safeDrop);
        }
      }
      cp1 = { x: start.x, y: Math.min(maxY, start.y + drop) };
      cp2 = { x: end.x, y: Math.min(maxY, end.y + drop) };
    } else {
      // Diagonale of verticale verbinding: buig vrij door het open kanaal langs het onderste kaartje
      const upperIsStart = start.y < end.y;
      const upper = upperIsStart ? start : end;
      const lower = upperIsStart ? end : start;
      const lowerDevId = upperIsStart ? devB : devA;
      const lowerNode = nodeBoxes.find((nb) => nb.deviceId === lowerDevId);

      const vertDist = Math.abs(dy);
      const upperDrop = Math.max(24, Math.min(54, vertDist * 0.34)) + consoleExtra * 0.6;
      const lowerDrop = Math.max(24, Math.min(48, dist * 0.16)) + consoleExtra * 0.6;

      let bowX = 0;
      if (Math.abs(dx) < 95 && lowerNode) {
        // Vrijwel verticaal (bijv. Console boven Switch): buig buitenom langs de linker- of rechterkant
        const lowerCenterX = (lowerNode.left + lowerNode.right) / 2;
        const goLeft = upper.x <= lowerCenterX;
        const outerX = goLeft ? lowerNode.left - 24 : lowerNode.right + 24;
        const cUpper = { x: outerX, y: Math.min(maxY, upper.y + upperDrop) };
        const cLower = { x: outerX, y: Math.min(maxY, lower.y + lowerDrop) };
        cp1 = upperIsStart ? cUpper : cLower;
        cp2 = upperIsStart ? cLower : cUpper;
      } else {
        bowX = (lower.x - upper.x) * 0.14;
        const cUpper = { x: upper.x + bowX, y: Math.min(maxY, upper.y + upperDrop) };
        const cLower = { x: lower.x - bowX * 0.35, y: Math.min(maxY, lower.y + lowerDrop) };
        cp1 = upperIsStart ? cUpper : cLower;
        cp2 = upperIsStart ? cLower : cUpper;
      }
    }

    const d = `M ${start.x} ${start.y} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${end.x} ${end.y}`;
    const shadowD = `M ${start.x} ${start.y + 2} C ${cp1.x} ${cp1.y + 2.5} ${cp2.x} ${cp2.y + 2.5} ${end.x} ${end.y + 2}`;

    // 1. Zachte schaduw op het tekenbord
    const shadow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shadow.setAttribute('d', shadowD);
    shadow.setAttribute('class', 'lan-cable-shadow');
    wiresGroup.appendChild(shadow);

    // 2. Voor Cross-Over: subtiele doorlopende onderdraad zodat het één fysieke gestreepte kabel blijft
    if (cable.type === 'crossover') {
      const core = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      core.setAttribute('d', d);
      core.setAttribute('fill', 'none');
      core.setAttribute('stroke', '#9f9477');
      core.setAttribute('stroke-width', '3.6');
      core.setAttribute('stroke-linecap', 'round');
      core.setAttribute('opacity', '0.78');
      wiresGroup.appendChild(core);
    }

    // 3. Hoofdkabel (authentieke Packet Tracer kleuren & lijntypes)
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute(
      'class',
      `lan-cable-path${ev.up ? '' : ' down'}${cable.id === lastConnectedCableId ? ' lan-cable-fresh' : ''}`
    );
    path.setAttribute('stroke', jacketColor);
    if (meta.dash) path.setAttribute('stroke-dasharray', meta.dash);
    wiresGroup.appendChild(path);
    cablePaths.set(cable.id, { path, d });

    // 4. Subtiele lichtglans op doorlopende kabels voor fysieke ronding
    if (cable.type !== 'crossover') {
      const sheen = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      sheen.setAttribute('d', d);
      sheen.setAttribute('class', 'lan-cable-sheen');
      sheen.setAttribute(
        'stroke',
        cable.type === 'fiber' ? '#fed7aa' : cable.type === 'console' ? '#bae6fd' : '#ffffff'
      );
      wiresGroup.appendChild(sheen);
    }

    // 5. Fysieke stekkers (RJ45/SFP/Console plug) op exact beide poortaansluitingen
    const endColor =
      cable.type === 'console'
        ? ev.up
          ? '#0ea5e9'
          : '#ef4444'
        : !ev.up
          ? '#ef4444'
          : isTrunkMismatch
            ? '#f59e0b'
            : '#22c55e';
    drawConnectorPlug(wiresGroup, a1.x, a1.y, jacketColor, endColor);
    drawConnectorPlug(wiresGroup, a2.x, a2.y, jacketColor, endColor);

    // 6. Packet Tracer Link-Status Driehoekjes (▲) duidelijk langs de kabel vlak na elke stekker
    const tA = cubicPoint(start, cp1, cp2, end, 0.14);
    const tB = cubicPoint(start, cp1, cp2, end, 0.86);
    const angA = cubicTangentAngle(start, cp1, cp2, end, 0.14);
    const angB = cubicTangentAngle(start, cp1, cp2, end, 0.86) + 180;

    if (cable.type !== 'console') {
      drawLinkTriangle(overlaysGroup, tA.x, tA.y, angA, endColor, isTrunkMismatch);
      drawLinkTriangle(overlaysGroup, tB.x, tB.y, angB, endColor, isTrunkMismatch);
    } else {
      drawLinkTriangle(overlaysGroup, tA.x, tA.y, 0, endColor, true);
      drawLinkTriangle(overlaysGroup, tB.x, tB.y, 0, endColor, true);
    }

    const triAvoid = [
      { left: tA.x - 10, right: tA.x + 10, top: tA.y - 10, bottom: tA.y + 10 },
      { left: tB.x - 10, right: tB.x + 10, top: tB.y - 10, bottom: tB.y + 10 },
    ];

    // 7. Niet-vergrendelde kabel losklikken + botsingsvrije olijf/messing pill
    if (!cable.locked) {
      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hit.setAttribute('d', d);
      hit.setAttribute('class', 'lan-cable-hit');
      hit.innerHTML = `<title>Klik om ${meta.label} los te koppelen</title>`;
      hit.addEventListener('click', () => onDisconnectCable(cable.id));
      wiresGroup.appendChild(hit);

      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'lan-cable-remove-btn');
      g.addEventListener('click', () => onDisconnectCable(cable.id));

      const pillText = `${meta.shortLabel} ✕`;
      const pillWidth = Math.max(82, pillText.length * 6.2 + 24);
      const pillHeight = 20;
      const pos = pickCleanPillPosition(start, cp1, cp2, end, pillWidth, pillHeight, triAvoid);
      const pillX = pos.cx - pillWidth / 2;

      const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('x', String(pillX));
      bg.setAttribute('y', String(pos.cy - pillHeight / 2));
      bg.setAttribute('width', String(pillWidth));
      bg.setAttribute('height', String(pillHeight));
      bg.setAttribute('rx', '10');
      bg.setAttribute('fill', '#21251c');
      bg.setAttribute('stroke', cable.type === 'fiber' ? '#f97316' : cable.type === 'console' ? '#38bdf8' : '#c9a24b');
      bg.setAttribute('stroke-width', '1.4');

      // Klein gekleurd kabel-indicatordotje links in de pill
      const swatch = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      swatch.setAttribute('cx', String(pillX + 10));
      swatch.setAttribute('cy', String(pos.cy));
      swatch.setAttribute('r', '3.2');
      swatch.setAttribute('fill', cable.type === 'straight' || cable.type === 'crossover' ? '#ebe7da' : meta.color);
      swatch.setAttribute('stroke', jacketColor);
      swatch.setAttribute('stroke-width', '1.2');

      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', String(pillX + pillWidth / 2 + 5));
      txt.setAttribute('y', String(pos.cy + 3.4));
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', '#f0ede1');
      txt.setAttribute('class', 'lan-cable-tag');
      txt.textContent = pillText;

      g.append(bg, swatch, txt);
      overlaysGroup.appendChild(g);
    }

    // 8. Trunk 802.1Q badge netjes vrij van kaartjes, poorten en loskoppel-pills
    if (cfgA?.mode === 'trunk' && cfgB?.mode === 'trunk') {
      const trunkWidth = isTrunkMismatch ? 114 : 106;
      const trunkHeight = 20;
      const tPos = pickCleanPillPosition(start, cp1, cp2, end, trunkWidth, trunkHeight, triAvoid);
      const trunkX = tPos.cx - trunkWidth / 2;

      const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('x', String(trunkX));
      bg.setAttribute('y', String(tPos.cy - trunkHeight / 2));
      bg.setAttribute('width', String(trunkWidth));
      bg.setAttribute('height', String(trunkHeight));
      bg.setAttribute('rx', '5');
      bg.setAttribute('fill', isTrunkMismatch ? '#382514' : '#1e282d');
      bg.setAttribute('stroke', isTrunkMismatch ? '#d97706' : '#5ea3d1');
      bg.setAttribute('stroke-width', '1.3');

      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', String(trunkX + trunkWidth / 2));
      txt.setAttribute('y', String(tPos.cy + 3.5));
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', isTrunkMismatch ? '#fcd34d' : '#bae6fd');
      txt.setAttribute('class', 'lan-cable-tag');
      txt.textContent = isTrunkMismatch ? '802.1Q MISMATCH' : `802.1Q Nat:${cfgA.nativeVlan}`;
      overlaysGroup.append(bg, txt);
    }
  }

  // Packet Tracer Simulation Mode: geanimeerde PDU-envelop (✉) langs de hops
  if (pingAnimation && Array.isArray(pingAnimation.trace) && pingAnimation.trace.length > 0) {
    const hopCableIds = [...new Set(pingAnimation.trace.map((t) => t.cableId).filter(Boolean))];
    hopCableIds.forEach((cid, idx) => {
      const info = cablePaths.get(cid);
      if (!info) return;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');

      const env = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      env.setAttribute('x', '-11');
      env.setAttribute('y', '-8');
      env.setAttribute('width', '22');
      env.setAttribute('height', '16');
      env.setAttribute('rx', '2.5');
      env.setAttribute('fill', pingAnimation.ok ? '#dcfce7' : '#fee2e2');
      env.setAttribute('stroke', pingAnimation.ok ? '#16a34a' : '#dc2626');
      env.setAttribute('stroke-width', '1.8');

      const flap = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      flap.setAttribute('points', '-10,-7 0,1 10,-7');
      flap.setAttribute('fill', 'none');
      flap.setAttribute('stroke', pingAnimation.ok ? '#16a34a' : '#dc2626');
      flap.setAttribute('stroke-width', '1.5');

      const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
      anim.setAttribute('dur', '0.62s');
      anim.setAttribute('begin', `${idx * 0.18}s`);
      anim.setAttribute('repeatCount', '2');
      anim.setAttribute('path', info.d);

      g.append(env, flap, anim);
      svg.appendChild(g);
    });
  }
}
