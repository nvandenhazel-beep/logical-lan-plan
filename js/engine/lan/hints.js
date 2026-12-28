/**
 * Dynamische, contextbewuste CCNA-hints (hints.js).
 * Analyseert de actuele bordtoestand met de pure simulator (zonder fouten bij te tellen)
 * en geeft gerichte didactische feedback op het eerstvolgende openstaande knelpunt.
 */

import { minPrefixForHosts, usableHostsForPrefix } from './ipv4.js';
import { evaluateLink, evaluateObjectives, evaluateVlsm, requiredCopperCableType } from './simulator.js';
import { getDeviceById, getPortSpec } from './state.js';

const CABLE_LABELS = {
  straight: 'Copper Straight-Through',
  crossover: 'Copper Cross-Over',
  fiber: 'Fiber',
  console: 'Console',
};

function fmtCable(type) {
  return CABLE_LABELS[type] || type;
}

function deviceLabel(level, id) {
  return getDeviceById(level, id)?.label || id;
}

/**
 * Berekent een live, contextuele hint op basis van de huidige bordtoestand.
 * @returns {{ layer: number, code: string, text: string }}
 */
export function computeDynamicHint(state) {
  const level = state.level;
  const sim = evaluateObjectives(state);

  if (sim.passed) {
    return {
      layer: 0,
      code: 'READY_TO_TEST',
      text: 'Alles op het bord staat goed! Klik op "Test verbinding" om je oplossing te verifiëren.',
    };
  }

  // 1. Controleer eerst of er een aangesloten kabel op Laag 1 DOWN staat
  for (const cable of state.cables) {
    const link = evaluateLink(state, cable);
    if (link.up) continue;

    const fromSpec = getPortSpec(level, cable.from);
    const toSpec = getPortSpec(level, cable.to);
    const devA = fromSpec?.device?.label || cable.from;
    const devB = toSpec?.device?.label || cable.to;

    if (link.code === 'MEDIA_MISMATCH') {
      const targetMedia =
        fromSpec?.port?.media === 'fiber' || toSpec?.port?.media === 'fiber'
          ? 'Fiber (optische SFP-poorten)'
          : fromSpec?.port?.media === 'console' || toSpec?.port?.media === 'console'
            ? 'Console (RS232 ↔ Console)'
            : 'een koperkabel op RJ45-poorten';
      return {
        layer: 1,
        code: 'MEDIA_MISMATCH',
        text: `Kabel tussen ${devA} en ${devB} past niet op het poorttype (${cable.from} ↔ ${cable.to}). Gebruik hier ${targetMedia} — zie ook het Velddossier.`,
      };
    }

    if (link.code === 'CABLE_TYPE_MISMATCH' && fromSpec && toSpec) {
      const needed = requiredCopperCableType(fromSpec.device, toSpec.device);
      const isSameKind = needed === 'crossover';
      return {
        layer: 1,
        code: 'CABLE_TYPE_MISMATCH',
        text: `De link tussen ${devA} en ${devB} blijft rood: zonder Auto-MDIX hebben ${
          isSameKind ? 'gelijke apparaten' : 'ongelijke apparaten'
        } ${fmtCable(needed)} nodig in plaats van ${fmtCable(cable.type)}.`,
      };
    }

    if (link.code === 'PORT_SHUTDOWN') {
      const downPort = link.port || cable.from;
      const downDev = deviceLabel(level, link.nodeId || downPort.split(':')[0]);
      return {
        layer: 1,
        code: 'PORT_SHUTDOWN',
        text: `De kabel ligt er al, maar poort ${downPort} staat nog administratief uit (shutdown). Klik op ${downDev} en schakel die poort in onder "Poortstatus" (no shutdown).`,
      };
    }
  }

  // 2. Inspecteer het eerstvolgende niet-behaalde doel
  const firstFailed = sim.results.find((r) => !r.passed);
  const obj = firstFailed?.objective;
  const f = firstFailed?.failure;

  if (!obj || !f) {
    return {
      layer: 1,
      code: 'GENERIC',
      text: (level.hints && level.hints[0]) || 'Controleer de openstaande doelen in de Verificatie-checklist.',
    };
  }

  // VLSM-specifieke diagnose
  if (obj.type === 'vlsm_valid' || f.code === 'MISSING_SLOT' || f.code === 'TOO_SMALL' || f.code === 'OVERLAP' || f.code === 'MISALIGNED' || f.code === 'OUT_OF_RANGE') {
    const vlsm = evaluateVlsm(state);
    const issue = vlsm.issues[0];
    if (issue) {
      const slot = level.vlsmSpec?.slots?.find((s) => s.id === issue.slotId);
      if (issue.code === 'MISSING_SLOT' && slot) {
        const bestP = minPrefixForHosts(slot.neededHosts);
        return {
          layer: 3,
          code: 'VLSM_MISSING',
          text: `Subnet "${slot.label}" (${slot.neededHosts} hosts) is nog niet geplaatst. Kies in VLSM-verdeling een masker met genoeg hosts (minimaal /${bestP} voor ${usableHostsForPrefix(bestP)} hosts) — werk altijd van groot naar klein.`,
        };
      }
      if (issue.code === 'TOO_SMALL' && slot) {
        return {
          layer: 3,
          code: 'VLSM_TOO_SMALL',
          text: `Het gekozen masker voor "${slot.label}" is te klein voor ${slot.neededHosts} hosts. Kies een kleiner prefix-getal (meer host-bits, zie het /24–/30 spiekrijtje in het Velddossier).`,
        };
      }
      if (issue.code === 'OVERLAP') {
        return {
          layer: 3,
          code: 'VLSM_OVERLAP',
          text: `${issue.message} Schuif het kleinste blok naar rechts zodat elk subnet direct aansluit zonder overlap.`,
        };
      }
      return { layer: 3, code: issue.code, text: issue.message };
    }
  }

  // Ontbrekende of verkeerde kabel
  if (f.code === 'NO_CABLE' || f.code === 'MISSING_LINK' || f.code === 'MISSING_TRUNK_LINK') {
    if (obj.devices && obj.devices.length === 2) {
      const a = deviceLabel(level, obj.devices[0]);
      const b = deviceLabel(level, obj.devices[1]);
      const cableHint = obj.cableType ? ` met een ${fmtCable(obj.cableType)} kabel` : '';
      return {
        layer: 1,
        code: f.code,
        text: `Er ontbreekt nog een verbinding tussen ${a} en ${b}. Verbind beide apparaten${cableHint} via de kabelbalk boven het veld.`,
      };
    }
    const missingDev = deviceLabel(level, f.nodeId || obj.from);
    return {
      layer: 1,
      code: 'NO_CABLE',
      text: `${missingDev} heeft nog geen actieve netwerkkabel. Kies het juiste kabeltype boven het veld (sneltoetsen 1–4) en verbind de poorten.`,
    };
  }

  if (f.code === 'WRONG_CABLE_TYPE') {
    const a = deviceLabel(level, obj.devices?.[0] || f.nodeId);
    const b = deviceLabel(level, obj.devices?.[1] || '');
    return {
      layer: 1,
      code: 'WRONG_CABLE_TYPE',
      text: `Koppel de kabel tussen ${a}${b ? ` en ${b}` : ''} los en vervang deze door ${fmtCable(obj.cableType)}.`,
    };
  }

  if (f.code === 'PORT_SHOULD_BE_DOWN') {
    return {
      layer: 1,
      code: 'PORT_SHOULD_BE_DOWN',
      text: `Ongebruikte poort ${obj.port} staat nog open. Zet deze uit (shutdown) in het Catalyst front-panel voor poortbeveiliging.`,
    };
  }

  // Laag 2: VLAN & 802.1Q Trunk
  if (f.code === 'ISOLATION_BREACH') {
    const a = deviceLabel(level, obj.from);
    const b = deviceLabel(level, obj.to);
    return {
      layer: 2,
      code: 'ISOLATION_BREACH',
      text: `${a} en ${b} bereiken elkaar nog, terwijl ze op aparte VLAN's moeten zitten. Controleer onder "Access VLANs" of hun switchpoorten aan verschillende VLAN's zijn toegewezen.`,
    };
  }

  if (f.code === 'TRUNK_MODE_MISMATCH' || f.code === 'VLAN_ISOLATED' || f.code === 'ACCESS_VLAN_MISMATCH') {
    const hasTrunkControl = (level.unlockedControls || []).includes('trunk');
    return {
      layer: 2,
      code: f.code,
      text: hasTrunkControl
        ? `${f.message} Open het tabblad "802.1Q Trunk" (of controleer de Access VLANs van beide switches) zodat beide zijden op elkaar aansluiten.`
        : `${f.message} Controleer of apparaten uit dezelfde afdeling op dezelfde Access VLAN-poort zitten.`,
    };
  }

  if (f.code === 'NATIVE_VLAN_MISMATCH' || f.code === 'NATIVE_VLAN_CHECK') {
    return {
      layer: 2,
      code: f.code,
      text: `${f.message} Open "802.1Q Trunk" en zet aan beide kanten van de uplink dezelfde Native VLAN (untagged).`,
    };
  }

  if (f.code === 'TRUNK_ALLOWED_MISMATCH' || f.code === 'VLAN_NOT_ALLOWED') {
    return {
      layer: 2,
      code: f.code,
      text: `${f.message} Pas onder "802.1Q Trunk" de lijst met Allowed VLANs aan beide uiteinden identiek aan.`,
    };
  }

  if (f.code === 'HOST_ON_TRUNK') {
    return {
      layer: 2,
      code: 'HOST_ON_TRUNK',
      text: `${f.message} Eindapparaten (PC/Server) horen op een Access-poort, nooit op een Trunk-poort.`,
    };
  }

  // Laag 3: IP & Default Gateway
  if (f.layer === 3) {
    const targetDev = f.nodeId ? deviceLabel(level, f.nodeId) : null;
    const isGw = String(f.code || '').includes('GATEWAY') || String(f.message || '').toLowerCase().includes('gateway');
    if (isGw) {
      return {
        layer: 3,
        code: f.code || 'L3_GATEWAY',
        text: `${f.message} Open de "Addressing Table" en kies voor ${targetDev || 'dit apparaat'} de router-interface uit zijn eigen subnet als Default Gateway.`,
      };
    }
    return {
      layer: 3,
      code: f.code || 'L3_IP',
      text: `${f.message} Controleer in de "Addressing Table" of elk apparaat een uniek IPv4-adres binnen het juiste subnet heeft.`,
    };
  }

  // Overige Laag 1/2/3 diagnose
  return {
    layer: f.layer || 1,
    code: f.code || 'DIAGNOSIS',
    text: f.message,
  };
}
