/**
 * Lemniscaat-brug (Koops): vertaalt de visuele bord-state live naar leesbare Cisco IOS-configuratie
 * en korte, heldere CCNA-uitleg per apparaat.
 */

import { resolveDeviceIp, resolvePortIp } from './simulator.js';
import { getDeviceById, portKey } from './state.js';

export function generateIosConfig(state, deviceId) {
  const dev = getDeviceById(state.level, deviceId);
  if (!dev) {
    return { deviceId, deviceLabel: 'Onbekend', lines: [], explanations: [] };
  }

  const lines = [];
  const explanations = [];

  if (dev.type === 'pc' || dev.type === 'server') {
    const info = resolveDeviceIp(state, dev.id);
    lines.push(`# ${dev.label} — Netwerkinstellingen (ipconfig)`);
    if (info?.parsed) {
      lines.push(`IPv4-adres      : ${info.parsed.ip}`);
      lines.push(`Subnetmasker    : ${info.parsed.mask} (/${info.parsed.prefix})`);
      lines.push(`Netwerk-ID      : ${info.parsed.network}/${info.parsed.prefix}`);
    } else {
      lines.push(`IPv4-adres      : (nog niet ingesteld)`);
    }
    lines.push(`Default Gateway : ${info?.gateway || '(geen)'}`);

    explanations.push(
      'Eindapparaten gebruiken hun subnetmasker om te bepalen of een bestemming in hetzelfde LAN zit (L2) of via de Default Gateway naar de router moet (L3).'
    );
    return { deviceId: dev.id, deviceLabel: dev.label, lines, explanations };
  }

  lines.push(`! Cisco IOS — Live vertaling van ${dev.label}`);
  lines.push(`hostname ${dev.label}`);
  lines.push('!');

  if (dev.type === 'switch') {
    const usedVlans = new Set();
    for (const p of dev.ports || []) {
      if (p.media === 'console') continue;
      const key = portKey(dev.id, p.name);
      const cfg = state.portConfigs[key];
      if (!cfg) continue;

      if (cfg.mode === 'access' && cfg.accessVlan && cfg.accessVlan !== 1) {
        usedVlans.add(cfg.accessVlan);
      }
      if (cfg.mode === 'trunk') {
        if (cfg.nativeVlan && cfg.nativeVlan !== 1) usedVlans.add(cfg.nativeVlan);
        for (const v of cfg.allowedVlans || []) {
          if (v !== 1) usedVlans.add(v);
        }
      }
    }

    if (usedVlans.size > 0) {
      const sorted = [...usedVlans].sort((a, b) => a - b);
      for (const vid of sorted) {
        const meta = (state.level.vlans || []).find((v) => v.id === vid);
        lines.push(`vlan ${vid}`);
        if (meta?.name) lines.push(` name ${meta.name}`);
      }
      lines.push('!');
      explanations.push(
        'VLAN’s verdelen één fysieke switch in gescheiden broadcastdomeinen op Laag 2.'
      );
    }

    let hasTrunk = false;
    for (const p of dev.ports || []) {
      if (p.media === 'console') continue;
      const key = portKey(dev.id, p.name);
      const cfg = state.portConfigs[key];
      if (!cfg) continue;

      lines.push(`interface ${p.name}`);
      if (cfg.mode === 'trunk') {
        hasTrunk = true;
        lines.push(' switchport mode trunk');
        lines.push(` switchport trunk native vlan ${cfg.nativeVlan ?? 1}`);
        const allowed = (cfg.allowedVlans || [1]).join(',');
        lines.push(` switchport trunk allowed vlan ${allowed}`);
      } else {
        lines.push(' switchport mode access');
        lines.push(` switchport access vlan ${cfg.accessVlan ?? 1}`);
      }
      lines.push(cfg.adminUp ? ' no shutdown' : ' shutdown');
      lines.push('!');
    }

    const sviInfo = resolveDeviceIp(state, dev.id);
    if (sviInfo?.parsed) {
      lines.push(`interface Vlan${sviInfo.sviVlan ?? 1}`);
      lines.push(` ip address ${sviInfo.parsed.ip} ${sviInfo.parsed.mask}`);
      lines.push(' no shutdown');
      if (sviInfo.gateway) {
        lines.push(`ip default-gateway ${sviInfo.gateway}`);
      }
      lines.push('!');
      explanations.push(
        'Een Switch Virtual Interface (SVI) geeft een Layer-2 switch een beheer-IP zodat je hem op afstand kunt pingen of beheren.'
      );
    }

    if (hasTrunk) {
      explanations.push(
        'Een 802.1Q-trunk vervoert meerdere VLAN’s over één uplink, zolang beide switches dezelfde Native VLAN en toegestane VLAN-lijst afspreken.'
      );
    } else if (explanations.length === 0) {
      explanations.push(
        'Switchpoorten staan op access-modus voor eindapparaten; schakel ongebruikte poorten uit met shutdown.'
      );
    }

    return { deviceId: dev.id, deviceLabel: dev.label, lines, explanations };
  }

  // Router
  if (dev.type === 'router') {
    for (const p of dev.ports || []) {
      if (p.media === 'console') continue;
      const key = portKey(dev.id, p.name);
      const cfg = state.portConfigs[key];
      if (!cfg) continue;
      const parsed = resolvePortIp(state, key);

      lines.push(`interface ${p.name}`);
      if (parsed) {
        lines.push(` ip address ${parsed.ip} ${parsed.mask}`);
      } else {
        lines.push(' no ip address');
      }
      lines.push(cfg.adminUp ? ' no shutdown' : ' shutdown');
      lines.push('!');
    }
    explanations.push(
      'Router-interfaces staan standaard uit (shutdown). Elke interface verbindt een eigen subnet en fungeert als Default Gateway voor dat LAN.'
    );
  }

  return { deviceId: dev.id, deviceLabel: dev.label, lines, explanations };
}
