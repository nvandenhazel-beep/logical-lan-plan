/**
 * Regelgebaseerde CCNA 1 & 2 netwerksimulator (L1 -> L2 -> L3) voor LAN-PLAN.
 * Pure JS, DOM-vrij, deterministisch en onafhankelijk van één vastgehard antwoord.
 */

import {
  blockSizeForPrefix,
  intToIp,
  isAligned,
  isIpInSubnet,
  isSubnetInside,
  isValidIp,
  minPrefixForHosts,
  parseCidr,
  sameSubnet,
  subnetsOverlap,
  usableHostsForPrefix,
} from './ipv4.js';
import { getDeviceById, getPortSpec, portKey, splitPortKey } from './state.js';

function deviceMdiGroup(type) {
  return type === 'switch' ? 'mdix' : 'mdi';
}

export function requiredCopperCableType(devA, devB) {
  if (devA.autoMdix && devB.autoMdix) return 'any-copper';
  return deviceMdiGroup(devA.type) === deviceMdiGroup(devB.type)
    ? 'crossover'
    : 'straight';
}

const CABLE_CCNA_LABELS = {
  straight: 'Copper Straight-Through',
  crossover: 'Copper Cross-Over',
  fiber: 'Fiber',
  console: 'Console',
};

function cableLabel(type) {
  return CABLE_CCNA_LABELS[type] || type;
}

export function evaluateLink(state, cable) {
  const fromSpec = getPortSpec(state.level, cable.from);
  const toSpec = getPortSpec(state.level, cable.to);
  if (!fromSpec || !toSpec) {
    return {
      up: false,
      layer: 1,
      code: 'INVALID_PORT',
      reason: 'Een van de aangesloten poorten bestaat niet.',
      cable,
    };
  }

  const fromCfg = state.portConfigs[cable.from] || { adminUp: true };
  const toCfg = state.portConfigs[cable.to] || { adminUp: true };

  // Media-type controle
  if (cable.type === 'fiber') {
    if (fromSpec.port.media !== 'fiber' || toSpec.port.media !== 'fiber') {
      return {
        up: false,
        layer: 1,
        code: 'MEDIA_MISMATCH',
        nodeId: fromSpec.port.media !== 'fiber' ? fromSpec.device.id : toSpec.device.id,
        port: fromSpec.port.media !== 'fiber' ? cable.from : cable.to,
        reason: `Fiber vereist optische SFP-poorten aan beide zijden (${cable.from} ↔ ${cable.to}).`,
        cable,
      };
    }
  } else if (cable.type === 'console') {
    if (fromSpec.port.media !== 'console' || toSpec.port.media !== 'console') {
      return {
        up: false,
        layer: 1,
        code: 'MEDIA_MISMATCH',
        nodeId: fromSpec.port.media !== 'console' ? fromSpec.device.id : toSpec.device.id,
        port: fromSpec.port.media !== 'console' ? cable.from : cable.to,
        reason: `Console hoort alleen tussen RS232- en Console-poorten (${cable.from} ↔ ${cable.to}).`,
        cable,
      };
    }
  } else {
    // Copper Straight-Through / Copper Cross-Over
    if (fromSpec.port.media !== 'copper' || toSpec.port.media !== 'copper') {
      return {
        up: false,
        layer: 1,
        code: 'MEDIA_MISMATCH',
        nodeId: fromSpec.port.media !== 'copper' ? fromSpec.device.id : toSpec.device.id,
        port: fromSpec.port.media !== 'copper' ? cable.from : cable.to,
        reason: `${cableLabel(cable.type)} past niet op een Fiber (SFP)- of Console-poort (${cable.from} ↔ ${cable.to}).`,
        cable,
      };
    }
    const needed = requiredCopperCableType(fromSpec.device, toSpec.device);
    if (needed !== 'any-copper' && cable.type !== needed) {
      const labelNeeded = cableLabel(needed);
      const labelUsed = cableLabel(cable.type);
      return {
        up: false,
        layer: 1,
        code: 'CABLE_TYPE_MISMATCH',
        nodeId: fromSpec.device.id,
        port: cable.from,
        reason: `Verkeerd koperkabeltype tussen ${fromSpec.device.label} en ${toSpec.device.label}: je gebruikte ${labelUsed}, maar zonder Auto-MDIX is ${labelNeeded} nodig.`,
        cable,
      };
    }
  }

  // Administratieve poortstatus (shutdown / no shutdown)
  if (!fromCfg.adminUp) {
    return {
      up: false,
      layer: 1,
      code: 'PORT_SHUTDOWN',
      nodeId: fromSpec.device.id,
      port: cable.from,
      reason: `Poort ${cable.from} staat uit (administratively down). Schakel de poort in (no shutdown).`,
      cable,
    };
  }
  if (!toCfg.adminUp) {
    return {
      up: false,
      layer: 1,
      code: 'PORT_SHUTDOWN',
      nodeId: toSpec.device.id,
      port: cable.to,
      reason: `Poort ${cable.to} staat uit (administratively down). Schakel de poort in (no shutdown).`,
      cable,
    };
  }

  return {
    up: true,
    layer: 1,
    code: 'UP',
    reason: 'Link UP',
    cable,
  };
}

export function resolveSubnetSlot(state, slotId) {
  const vlsm = state.level.vlsmSpec;
  if (!vlsm || !slotId) return null;
  const blk = state.subnetBlocks?.[slotId];
  if (!blk) return null;
  const base = parseCidr(vlsm.baseCidr);
  const netInt = (base.networkInt + blk.offset) >>> 0;
  return parseCidr(`${intToIp(netInt)}/${blk.prefix}`);
}

function resolveGatewayValue(state, rawGateway) {
  if (!rawGateway) return null;
  if (typeof rawGateway === 'string' && rawGateway.startsWith('slot:')) {
    const [, slotId, offsetStr] = rawGateway.split(':');
    const sub = resolveSubnetSlot(state, slotId);
    if (!sub) return null;
    const off = Number(offsetStr || 1);
    if (off < 1 || off >= sub.size - 1) return null;
    return intToIp((sub.networkInt + off) >>> 0);
  }
  return isValidIp(rawGateway) ? rawGateway.trim() : null;
}

export function resolvePortIp(state, key) {
  const cfg = state.portConfigs[key];
  if (!cfg) return null;
  if (cfg.subnetSlot) {
    const sub = resolveSubnetSlot(state, cfg.subnetSlot);
    if (!sub) return null;
    const hostOff = Number(cfg.hostOffset ?? 1);
    if (hostOff < 1 || hostOff >= sub.size - 1) return null;
    const ipStr = intToIp((sub.networkInt + hostOff) >>> 0);
    return parseCidr(`${ipStr}/${sub.prefix}`);
  }
  if (cfg.ip && cfg.ip.includes('/')) {
    try {
      return parseCidr(cfg.ip);
    } catch {
      return null;
    }
  }
  return null;
}

export function resolveDeviceIp(state, deviceId) {
  const cfg = state.deviceConfigs[deviceId];
  if (!cfg) return null;

  let parsed = null;
  if (cfg.subnetSlot) {
    const sub = resolveSubnetSlot(state, cfg.subnetSlot);
    if (sub) {
      const hostOff = Number(cfg.hostOffset ?? 10);
      if (hostOff >= 1 && hostOff < sub.size - 1) {
        const ipStr = intToIp((sub.networkInt + hostOff) >>> 0);
        parsed = parseCidr(`${ipStr}/${sub.prefix}`);
      }
    }
  } else if (cfg.ip && cfg.ip.includes('/')) {
    try {
      parsed = parseCidr(cfg.ip);
    } catch {
      parsed = null;
    }
  }

  return {
    parsed,
    gateway: resolveGatewayValue(state, cfg.gateway),
    sviVlan: cfg.sviVlan ?? 1,
  };
}

export function evaluateVlsm(state) {
  const vlsm = state.level.vlsmSpec;
  if (!vlsm) {
    return { valid: true, isOptimal: true, issues: [], blocks: {} };
  }

  const base = parseCidr(vlsm.baseCidr);
  const issues = [];
  const blocks = {};
  let isOptimal = true;

  for (const slot of vlsm.slots) {
    const placed = state.subnetBlocks?.[slot.id];
    if (!placed) {
      issues.push({
        slotId: slot.id,
        code: 'MISSING_SLOT',
        message: `Subnet "${slot.label}" is nog niet geplaatst op de Subnet-cilinder.`,
      });
      isOptimal = false;
      continue;
    }

    const netInt = (base.networkInt + placed.offset) >>> 0;
    const parsed = parseCidr(`${intToIp(netInt)}/${placed.prefix}`);
    blocks[slot.id] = parsed;

    if (!isAligned(netInt, placed.prefix)) {
      issues.push({
        slotId: slot.id,
        code: 'MISALIGNED',
        message: `"${slot.label}" (${parsed.networkCidr}) ligt niet op een geldige /${placed.prefix}-grens.`,
      });
    }

    if (!isSubnetInside(parsed, base)) {
      issues.push({
        slotId: slot.id,
        code: 'OUT_OF_RANGE',
        message: `"${slot.label}" (${parsed.networkCidr}) valt buiten het toegewezen basisblok ${base.networkCidr}.`,
      });
    }

    const usable = usableHostsForPrefix(placed.prefix);
    if (usable < slot.neededHosts) {
      issues.push({
        slotId: slot.id,
        code: 'TOO_SMALL',
        message: `"${slot.label}" heeft ${slot.neededHosts} hosts nodig, maar /${placed.prefix} biedt slechts ${usable} bruikbare adressen.`,
      });
    }

    const optimalPrefix = minPrefixForHosts(slot.neededHosts);
    if (placed.prefix !== optimalPrefix) {
      isOptimal = false;
    }
  }

  // Overlap-controle tussen alle geplaatste blokken
  const placedEntries = Object.entries(blocks);
  for (let i = 0; i < placedEntries.length; i++) {
    for (let j = i + 1; j < placedEntries.length; j++) {
      const [idA, blkA] = placedEntries[i];
      const [idB, blkB] = placedEntries[j];
      if (subnetsOverlap(blkA, blkB)) {
        const labelA = vlsm.slots.find((s) => s.id === idA)?.label || idA;
        const labelB = vlsm.slots.find((s) => s.id === idB)?.label || idB;
        issues.push({
          slotId: idA,
          otherSlotId: idB,
          code: 'OVERLAP',
          message: `Subnet-overlap tussen "${labelA}" (${blkA.networkCidr}) en "${labelB}" (${blkB.networkCidr}).`,
        });
      }
    }
  }

  return {
    valid: issues.length === 0,
    isOptimal: issues.length === 0 && isOptimal,
    issues,
    blocks,
  };
}

export function findIpConflicts(state) {
  const seen = new Map();
  const conflicts = [];

  for (const dev of state.level.devices) {
    if (dev.type === 'router') {
      for (const p of dev.ports || []) {
        const key = portKey(dev.id, p.name);
        const parsed = resolvePortIp(state, key);
        if (!parsed) continue;
        if (seen.has(parsed.ip)) {
          conflicts.push({
            ip: parsed.ip,
            a: seen.get(parsed.ip),
            b: key,
            message: `IP-conflict op ${parsed.ip} tussen ${seen.get(parsed.ip)} en ${key}.`,
          });
        } else {
          seen.set(parsed.ip, key);
        }
      }
    } else {
      const info = resolveDeviceIp(state, dev.id);
      if (info?.parsed) {
        if (seen.has(info.parsed.ip)) {
          conflicts.push({
            ip: info.parsed.ip,
            a: seen.get(info.parsed.ip),
            b: dev.id,
            message: `IP-conflict op ${info.parsed.ip} tussen ${seen.get(info.parsed.ip)} en ${dev.label}.`,
          });
        } else {
          seen.set(info.parsed.ip, dev.label);
        }
      }
    }
  }

  return conflicts;
}

function getDataCablesForDevice(state, deviceId) {
  return state.cables
    .filter((c) => c.type !== 'console')
    .filter((c) => {
      const a = splitPortKey(c.from).deviceId;
      const b = splitPortKey(c.to).deviceId;
      return a === deviceId || b === deviceId;
    })
    .map((c) => {
      const from = splitPortKey(c.from);
      const to = splitPortKey(c.to);
      if (from.deviceId === deviceId) {
        return { cable: c, localKey: c.from, remoteKey: c.to, remoteDeviceId: to.deviceId };
      }
      return { cable: c, localKey: c.to, remoteKey: c.from, remoteDeviceId: from.deviceId };
    });
}

function checkSwitchToSwitchL2(state, localKey, remoteKey, frameVlan) {
  const a = state.portConfigs[localKey] || { mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: [1] };
  const b = state.portConfigs[remoteKey] || { mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: [1] };

  if (a.mode === 'trunk' && b.mode === 'trunk') {
    if (a.nativeVlan !== b.nativeVlan) {
      return {
        ok: false,
        layer: 2,
        code: 'NATIVE_VLAN_MISMATCH',
        port: localKey,
        message: `Native VLAN mismatch op trunk ${localKey} (VLAN ${a.nativeVlan}) ↔ ${remoteKey} (VLAN ${b.nativeVlan}).`,
      };
    }
    const allowedA = a.allowedVlans || [];
    const allowedB = b.allowedVlans || [];
    if (!allowedA.includes(frameVlan) || !allowedB.includes(frameVlan)) {
      return {
        ok: false,
        layer: 2,
        code: 'VLAN_NOT_ALLOWED',
        port: !allowedA.includes(frameVlan) ? localKey : remoteKey,
        message: `VLAN ${frameVlan} is niet toegestaan op de 802.1Q-trunk tussen ${localKey} en ${remoteKey}.`,
      };
    }
    return { ok: true };
  }

  if (a.mode === 'access' && b.mode === 'access') {
    if (a.accessVlan !== b.accessVlan) {
      return {
        ok: false,
        layer: 2,
        code: 'ACCESS_VLAN_MISMATCH',
        port: localKey,
        message: `Access-poorten ${localKey} (VLAN ${a.accessVlan}) en ${remoteKey} (VLAN ${b.accessVlan}) zitten niet op dezelfde VLAN.`,
      };
    }
    if (a.accessVlan !== frameVlan) {
      return {
        ok: false,
        layer: 2,
        code: 'VLAN_ISOLATED',
        port: localKey,
        message: `Link ${localKey} ↔ ${remoteKey} laat alleen VLAN ${a.accessVlan} door, geen VLAN ${frameVlan}. Configureer een 802.1Q-trunk.`,
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    layer: 2,
    code: 'TRUNK_MODE_MISMATCH',
    port: a.mode !== 'trunk' ? localKey : remoteKey,
    message: `Mode-mismatch op ${localKey} (${a.mode}) ↔ ${remoteKey} (${b.mode}). Zet beide zijden op trunk.`,
  };
}

/**
 * Zoekt een geldig L2-pad van een start-endpoint naar een doel-endpoint binnen één broadcastdomein (VLAN).
 * Start/Doel kan zijn: { deviceId, portKey? } (portKey verplicht als het een specifieke router-interface is).
 */
function findL2Path(state, start, goal) {
  const startDev = getDeviceById(state.level, start.deviceId);
  const goalDev = getDeviceById(state.level, goal.deviceId);
  if (!startDev || !goalDev) {
    return { ok: false, failure: { layer: 1, code: 'UNKNOWN_DEVICE', message: 'Apparaat niet gevonden.' } };
  }

  if (start.deviceId === goal.deviceId && (!start.portKey || start.portKey === goal.portKey)) {
    return { ok: true, trace: [{ nodeId: start.deviceId, port: start.portKey || null, layer: 2, status: 'ok' }] };
  }

  // BFS met volledige failure-tracking zodat we bij mislukken het meest relevante knelpunt kunnen tonen
  const queue = [];
  const visited = new Set();
  let bestFailure = null;

  function recordFailure(fail) {
    if (!bestFailure || (fail.layer || 1) >= (bestFailure.layer || 1)) {
      bestFailure = fail;
    }
  }

  const initialEdges = getDataCablesForDevice(state, start.deviceId).filter(
    (e) => !start.portKey || e.localKey === start.portKey
  );

  if (initialEdges.length === 0) {
    return {
      ok: false,
      failure: {
        layer: 1,
        nodeId: start.deviceId,
        port: start.portKey || null,
        code: 'NO_CABLE',
        message: `${startDev.label} heeft geen aangesloten netwerkkabel.`,
      },
    };
  }

  for (const edge of initialEdges) {
    const link = evaluateLink(state, edge.cable);
    if (!link.up) {
      recordFailure({
        layer: 1,
        nodeId: link.nodeId || start.deviceId,
        port: link.port || edge.localKey,
        code: link.code,
        message: link.reason,
      });
      continue;
    }

    const remoteDev = getDeviceById(state.level, edge.remoteDeviceId);
    let initialVlan = null;

    if (startDev.type === 'switch') {
      initialVlan = (state.deviceConfigs[startDev.id]?.sviVlan) ?? 1;
      if (remoteDev.type === 'switch') {
        const l2 = checkSwitchToSwitchL2(state, edge.localKey, edge.remoteKey, initialVlan);
        if (!l2.ok) {
          recordFailure({ ...l2, nodeId: startDev.id });
          continue;
        }
      } else {
        const localCfg = state.portConfigs[edge.localKey] || { mode: 'access', accessVlan: 1 };
        if (localCfg.mode === 'access' && localCfg.accessVlan !== initialVlan) {
          recordFailure({
            layer: 2,
            nodeId: startDev.id,
            port: edge.localKey,
            code: 'VLAN_ISOLATED',
            message: `Switch SVI (VLAN ${initialVlan}) zit niet in dezelfde VLAN als poort ${edge.localKey} (VLAN ${localCfg.accessVlan}).`,
          });
          continue;
        }
      }
    } else if (remoteDev.type === 'switch') {
      const swPortCfg = state.portConfigs[edge.remoteKey] || { mode: 'access', accessVlan: 1 };
      if (swPortCfg.mode !== 'access') {
        recordFailure({
          layer: 2,
          nodeId: remoteDev.id,
          port: edge.remoteKey,
          code: 'HOST_ON_TRUNK',
          message: `Poort ${edge.remoteKey} richting ${startDev.label} staat op trunk in plaats van access.`,
        });
        continue;
      }
      initialVlan = swPortCfg.accessVlan ?? 1;
    } else {
      // Directe host/router <-> host/router link (zonder switch)
      initialVlan = 1;
    }

    const firstTrace = [
      { nodeId: startDev.id, port: edge.localKey, layer: 1, status: 'ok', cableId: edge.cable.id },
      { nodeId: remoteDev.id, port: edge.remoteKey, layer: 2, status: 'ok', vlan: initialVlan, cableId: edge.cable.id },
    ];

    if (
      remoteDev.id === goal.deviceId &&
      (!goal.portKey || edge.remoteKey === goal.portKey)
    ) {
      if (goalDev.type === 'switch') {
        const targetSvi = state.deviceConfigs[goalDev.id]?.sviVlan ?? 1;
        if (initialVlan !== targetSvi) {
          recordFailure({
            layer: 2,
            nodeId: goalDev.id,
            port: edge.remoteKey,
            code: 'SVI_VLAN_MISMATCH',
            message: `${goalDev.label} SVI luistert op VLAN ${targetSvi}, maar het verkeer komt binnen op VLAN ${initialVlan}.`,
          });
          continue;
        }
      }
      return { ok: true, trace: firstTrace, vlan: initialVlan };
    }

    if (remoteDev.type === 'switch') {
      const visitKey = `${remoteDev.id}:${initialVlan}`;
      if (!visited.has(visitKey)) {
        visited.add(visitKey);
        queue.push({ nodeId: remoteDev.id, vlan: initialVlan, trace: firstTrace });
      }
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift();
    const edges = getDataCablesForDevice(state, curr.nodeId);

    for (const edge of edges) {
      // Sla directe terugkeer over dezelfde kabel over
      const lastStep = curr.trace[curr.trace.length - 1];
      if (lastStep?.cableId === edge.cable.id) continue;

      const link = evaluateLink(state, edge.cable);
      if (!link.up) {
        recordFailure({
          layer: 1,
          nodeId: link.nodeId || curr.nodeId,
          port: link.port || edge.localKey,
          code: link.code,
          message: link.reason,
        });
        continue;
      }

      const remoteDev = getDeviceById(state.level, edge.remoteDeviceId);

      if (remoteDev.type === 'switch') {
        const l2 = checkSwitchToSwitchL2(state, edge.localKey, edge.remoteKey, curr.vlan);
        if (!l2.ok) {
          recordFailure({ ...l2, nodeId: curr.nodeId });
          continue;
        }

        const nextTrace = [
          ...curr.trace,
          { nodeId: remoteDev.id, port: edge.remoteKey, layer: 2, status: 'ok', vlan: curr.vlan, cableId: edge.cable.id },
        ];

        if (remoteDev.id === goal.deviceId) {
          const targetSvi = state.deviceConfigs[goalDev.id]?.sviVlan ?? 1;
          if (curr.vlan === targetSvi) {
            return { ok: true, trace: nextTrace, vlan: curr.vlan };
          }
          recordFailure({
            layer: 2,
            nodeId: goalDev.id,
            port: edge.remoteKey,
            code: 'SVI_VLAN_MISMATCH',
            message: `${goalDev.label} SVI zit op VLAN ${targetSvi}, niet op VLAN ${curr.vlan}.`,
          });
          continue;
        }

        const visitKey = `${remoteDev.id}:${curr.vlan}`;
        if (!visited.has(visitKey)) {
          visited.add(visitKey);
          queue.push({ nodeId: remoteDev.id, vlan: curr.vlan, trace: nextTrace });
        }
      } else {
        // Switch naar eindapparaat of router-interface
        const localCfg = state.portConfigs[edge.localKey] || { mode: 'access', accessVlan: 1 };
        if (localCfg.mode !== 'access') {
          recordFailure({
            layer: 2,
            nodeId: curr.nodeId,
            port: edge.localKey,
            code: 'HOST_ON_TRUNK',
            message: `Poort ${edge.localKey} naar ${remoteDev.label} moet een access-poort zijn.`,
          });
          continue;
        }
        if (localCfg.accessVlan !== curr.vlan) {
          if (remoteDev.id === goal.deviceId && (!goal.portKey || edge.remoteKey === goal.portKey)) {
            recordFailure({
              layer: 2,
              nodeId: curr.nodeId,
              port: edge.localKey,
              code: 'VLAN_ISOLATED',
              message: `${startDev.label} (VLAN ${curr.vlan}) en ${goalDev.label} (VLAN ${localCfg.accessVlan}) zitten in verschillende VLAN's zonder Inter-VLAN routing.`,
            });
          }
          continue;
        }

        if (remoteDev.id === goal.deviceId && (!goal.portKey || edge.remoteKey === goal.portKey)) {
          return {
            ok: true,
            vlan: curr.vlan,
            trace: [
              ...curr.trace,
              { nodeId: remoteDev.id, port: edge.remoteKey, layer: 2, status: 'ok', vlan: curr.vlan, cableId: edge.cable.id },
            ],
          };
        }
      }
    }
  }

  return {
    ok: false,
    failure: bestFailure || {
      layer: 1,
      nodeId: start.deviceId,
      code: 'NO_PATH',
      message: `Geen fysieke of Layer-2 verbinding gevonden tussen ${startDev.label} en ${goalDev.label}.`,
    },
  };
}

/**
 * Zoekt een L3-pad tussen routers (via gedeelde UP point-to-point of LAN subnets).
 */
function findRouterPathToSubnet(state, startRouterId, targetParsedCidr) {
  const visited = new Set([startRouterId]);
  const queue = [{ routerId: startRouterId, hops: [] }];

  while (queue.length > 0) {
    const curr = queue.shift();
    const router = getDeviceById(state.level, curr.routerId);
    if (!router) continue;

    // 1. Heeft deze router zelf een UP interface in het doelsubnet?
    for (const p of router.ports || []) {
      const key = portKey(router.id, p.name);
      const cfg = state.portConfigs[key];
      if (!cfg?.adminUp) continue;
      const parsed = resolvePortIp(state, key);
      if (parsed && sameSubnet(parsed, targetParsedCidr)) {
        return {
          ok: true,
          exitRouterId: router.id,
          exitPortKey: key,
          exitIp: parsed,
          hops: curr.hops,
        };
      }
    }

    // 2. Zoek naburige routers via directe UP-links met matchend subnet (bijv. /30 P2P)
    const edges = getDataCablesForDevice(state, router.id);
    for (const edge of edges) {
      const remoteDev = getDeviceById(state.level, edge.remoteDeviceId);
      if (!remoteDev || remoteDev.type !== 'router') continue;
      if (visited.has(remoteDev.id)) continue;

      const link = evaluateLink(state, edge.cable);
      if (!link.up) continue;

      const localIp = resolvePortIp(state, edge.localKey);
      const remoteIp = resolvePortIp(state, edge.remoteKey);
      if (!localIp || !remoteIp || !sameSubnet(localIp, remoteIp) || localIp.ip === remoteIp.ip) {
        continue;
      }

      visited.add(remoteDev.id);
      queue.push({
        routerId: remoteDev.id,
        hops: [
          ...curr.hops,
          { nodeId: router.id, port: edge.localKey, layer: 3, status: 'ok', cableId: edge.cable.id },
          { nodeId: remoteDev.id, port: edge.remoteKey, layer: 3, status: 'ok', cableId: edge.cable.id },
        ],
      });
    }
  }

  return { ok: false };
}

export function runPing(state, fromId, toId) {
  const srcDev = getDeviceById(state.level, fromId);
  const dstDev = getDeviceById(state.level, toId);
  if (!srcDev || !dstDev) {
    return {
      ok: false,
      fromId,
      toId,
      trace: [],
      failure: { layer: 1, code: 'UNKNOWN_DEVICE', message: 'Onbekend bron- of doelapparaat.' },
    };
  }

  // IP-conflict check op bron of doel
  const conflicts = findIpConflicts(state);
  if (conflicts.length > 0) {
    return {
      ok: false,
      fromId,
      toId,
      trace: [],
      failure: {
        layer: 3,
        nodeId: fromId,
        code: 'IP_CONFLICT',
        message: conflicts[0].message,
      },
    };
  }

  const srcInfo = resolveDeviceIp(state, fromId);
  const dstInfo = resolveDeviceIp(state, toId);

  if (!srcInfo?.parsed) {
    return {
      ok: false,
      fromId,
      toId,
      trace: [],
      failure: {
        layer: 3,
        nodeId: fromId,
        code: 'MISSING_IP',
        message: `${srcDev.label} heeft nog geen geldig IPv4-adres en subnetmasker.`,
      },
    };
  }
  if (!dstInfo?.parsed) {
    return {
      ok: false,
      fromId,
      toId,
      trace: [],
      failure: {
        layer: 3,
        nodeId: toId,
        code: 'MISSING_IP',
        message: `${dstDev.label} heeft nog geen geldig IPv4-adres en subnetmasker.`,
      },
    };
  }

  // Zelfde subnet -> directe L2-bezorging
  if (sameSubnet(srcInfo.parsed, dstInfo.parsed)) {
    const l2 = findL2Path(state, { deviceId: fromId }, { deviceId: toId });
    if (l2.ok) {
      return {
        ok: true,
        fromId,
        toId,
        routed: false,
        trace: l2.trace,
        failure: null,
      };
    }
    return {
      ok: false,
      fromId,
      toId,
      routed: false,
      trace: [],
      failure: l2.failure,
    };
  }

  // Verschillende subnets -> L3-routing via Default Gateway
  if (!srcInfo.gateway) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [],
      failure: {
        layer: 3,
        nodeId: fromId,
        code: 'MISSING_GATEWAY',
        message: `${srcDev.label} wil naar een ander subnet (${dstInfo.parsed.networkCidr}), maar heeft geen Default Gateway ingesteld.`,
      },
    };
  }

  if (!isIpInSubnet(srcInfo.gateway, srcInfo.parsed, { requireUsableHost: true })) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [],
      failure: {
        layer: 3,
        nodeId: fromId,
        code: 'GATEWAY_OUT_OF_SUBNET',
        message: `Default Gateway ${srcInfo.gateway} van ${srcDev.label} valt buiten het eigen subnet ${srcInfo.parsed.networkCidr}.`,
      },
    };
  }

  // Zoek de router-interface met IP === srcInfo.gateway
  const routers = state.level.devices.filter((d) => d.type === 'router');
  let ingressRouter = null;
  let ingressPortKey = null;
  let ingressIp = null;

  for (const r of routers) {
    for (const p of r.ports || []) {
      const key = portKey(r.id, p.name);
      const parsed = resolvePortIp(state, key);
      if (parsed && parsed.ip === srcInfo.gateway) {
        ingressRouter = r;
        ingressPortKey = key;
        ingressIp = parsed;
      }
    }
  }

  if (!ingressRouter) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [],
      failure: {
        layer: 3,
        nodeId: fromId,
        code: 'GATEWAY_NOT_FOUND',
        message: `Geen router-interface gevonden met gateway-adres ${srcInfo.gateway} (ingesteld op ${srcDev.label}).`,
      },
    };
  }

  if (!sameSubnet(ingressIp, srcInfo.parsed)) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [],
      failure: {
        layer: 3,
        nodeId: ingressRouter.id,
        port: ingressPortKey,
        code: 'SUBNET_MASK_MISMATCH',
        message: `Subnetmasker op ${ingressPortKey} (/${ingressIp.prefix}) komt niet overeen met ${srcDev.label} (/${srcInfo.parsed.prefix}).`,
      },
    };
  }

  const leg1 = findL2Path(
    state,
    { deviceId: fromId },
    { deviceId: ingressRouter.id, portKey: ingressPortKey }
  );
  if (!leg1.ok) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [],
      failure: leg1.failure,
    };
  }

  // Routepad vanaf ingressRouter naar doelsubnet
  const route = findRouterPathToSubnet(state, ingressRouter.id, dstInfo.parsed);
  if (!route.ok) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: leg1.trace,
      failure: {
        layer: 3,
        nodeId: ingressRouter.id,
        code: 'NO_ROUTE_TO_DEST',
        message: `${ingressRouter.label} heeft geen actieve route of UP-interface richting subnet ${dstInfo.parsed.networkCidr}.`,
      },
    };
  }

  // Retourverkeer controleren: doelapparaat moet ook geldige gateway terug naar exitIp hebben
  if (!dstInfo.gateway) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [...leg1.trace, ...route.hops],
      failure: {
        layer: 3,
        nodeId: toId,
        code: 'DEST_MISSING_GATEWAY',
        message: `Ping bereikt ${dstDev.label}, maar ${dstDev.label} kan niet antwoorden zonder Default Gateway (${route.exitIp.ip}).`,
      },
    };
  }
  if (dstInfo.gateway !== route.exitIp.ip) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [...leg1.trace, ...route.hops],
      failure: {
        layer: 3,
        nodeId: toId,
        code: 'DEST_WRONG_GATEWAY',
        message: `Default Gateway op ${dstDev.label} staat op ${dstInfo.gateway}, maar moet ${route.exitIp.ip} zijn voor retourverkeer.`,
      },
    };
  }

  const leg2 = findL2Path(
    state,
    { deviceId: route.exitRouterId, portKey: route.exitPortKey },
    { deviceId: toId }
  );
  if (!leg2.ok) {
    return {
      ok: false,
      fromId,
      toId,
      routed: true,
      trace: [...leg1.trace, ...route.hops],
      failure: leg2.failure,
    };
  }

  return {
    ok: true,
    fromId,
    toId,
    routed: true,
    trace: [...leg1.trace, ...route.hops, ...leg2.trace],
    failure: null,
  };
}

function findCableBetweenDevices(state, devA, devB) {
  return state.cables.find((c) => {
    const a = splitPortKey(c.from).deviceId;
    const b = splitPortKey(c.to).deviceId;
    return (a === devA && b === devB) || (a === devB && b === devA);
  });
}

export function evaluateObjectives(state) {
  const results = [];
  const traces = [];

  for (const obj of state.level.objectives) {
    if (obj.type === 'ping_succeeds') {
      const ping = runPing(state, obj.from, obj.to);
      traces.push(ping);
      results.push({
        objective: obj,
        passed: ping.ok,
        failure: ping.failure,
      });
    } else if (obj.type === 'ping_blocked') {
      const ping = runPing(state, obj.from, obj.to);
      traces.push({ ...ping, expectBlocked: true });
      const passed = !ping.ok && ping.failure?.code === 'VLAN_ISOLATED';
      results.push({
        objective: obj,
        passed,
        failure: passed
          ? null
          : {
              layer: 2,
              nodeId: obj.from,
              code: 'ISOLATION_BREACH',
              message: ping.ok
                ? `${obj.label}: apparaten kunnen elkaar nog steeds pingen, maar moeten gescheiden zijn via aparte VLAN's.`
                : `${obj.label}: scheiding moet via VLAN-isolatie plaatsvinden (huidige oorzaak: ${ping.failure?.message || 'geen link'}).`,
            },
      });
    } else if (obj.type === 'link_up') {
      const [devA, devB] = obj.devices;
      const cable = findCableBetweenDevices(state, devA, devB);
      if (!cable) {
        results.push({
          objective: obj,
          passed: false,
          failure: {
            layer: 1,
            nodeId: devA,
            code: 'MISSING_LINK',
            message: `${obj.label}: er is nog geen kabel aangesloten tussen ${devA} en ${devB}.`,
          },
        });
      } else if (obj.cableType && cable.type !== obj.cableType) {
        results.push({
          objective: obj,
          passed: false,
          failure: {
            layer: 1,
            nodeId: devA,
            code: 'WRONG_CABLE_TYPE',
            message: `${obj.label}: gebruik ${cableLabel(obj.cableType)} tussen ${devA} en ${devB}.`,
          },
        });
      } else {
        const evalLink = evaluateLink(state, cable);
        results.push({
          objective: obj,
          passed: evalLink.up,
          failure: evalLink.up
            ? null
            : { layer: 1, nodeId: evalLink.nodeId, port: evalLink.port, code: evalLink.code, message: evalLink.reason },
        });
      }
    } else if (obj.type === 'vlsm_valid') {
      const vlsm = evaluateVlsm(state);
      results.push({
        objective: obj,
        passed: vlsm.valid,
        vlsm,
        failure: vlsm.valid
          ? null
          : {
              layer: 3,
              code: vlsm.issues[0].code,
              message: vlsm.issues[0].message,
            },
      });
    } else if (obj.type === 'native_vlan_match') {
      const [devA, devB] = obj.devices;
      const cable = findCableBetweenDevices(state, devA, devB);
      if (!cable) {
        results.push({
          objective: obj,
          passed: false,
          failure: {
            layer: 1,
            nodeId: devA,
            code: 'MISSING_TRUNK_LINK',
            message: `Geen uplink-kabel aangesloten tussen ${devA} en ${devB}.`,
          },
        });
      } else {
        const link = evaluateLink(state, cable);
        const cfgA = state.portConfigs[cable.from];
        const cfgB = state.portConfigs[cable.to];
        const passed =
          link.up &&
          cfgA?.mode === 'trunk' &&
          cfgB?.mode === 'trunk' &&
          cfgA.nativeVlan === obj.vlan &&
          cfgB.nativeVlan === obj.vlan;
        results.push({
          objective: obj,
          passed,
          failure: passed
            ? null
            : {
                layer: link.up ? 2 : 1,
                nodeId: devA,
                port: cable.from,
                code: 'NATIVE_VLAN_CHECK',
                message: !link.up
                  ? link.reason
                  : `Zet zowel ${cable.from} als ${cable.to} op trunk-modus met Native VLAN ${obj.vlan}.`,
              },
        });
      }
    } else if (obj.type === 'trunk_allowed_exact') {
      const [devA, devB] = obj.devices;
      const cable = findCableBetweenDevices(state, devA, devB);
      const want = [...obj.vlans].sort((a, b) => a - b).join(',');
      if (!cable) {
        results.push({
          objective: obj,
          passed: false,
          failure: {
            layer: 1,
            nodeId: devA,
            code: 'MISSING_TRUNK_LINK',
            message: `Geen trunk-kabel aangesloten tussen ${devA} en ${devB}.`,
          },
        });
      } else {
        const cfgA = state.portConfigs[cable.from];
        const cfgB = state.portConfigs[cable.to];
        const gotA = [...(cfgA?.allowedVlans || [])].sort((a, b) => a - b).join(',');
        const gotB = [...(cfgB?.allowedVlans || [])].sort((a, b) => a - b).join(',');
        const passed = cfgA?.mode === 'trunk' && cfgB?.mode === 'trunk' && gotA === want && gotB === want;
        results.push({
          objective: obj,
          passed,
          failure: passed
            ? null
            : {
                layer: 2,
                nodeId: devA,
                port: cable.from,
                code: 'TRUNK_ALLOWED_MISMATCH',
                message: `Beperk allowed VLANs aan beide zijden van de trunk tot exact: ${want}.`,
              },
        });
      }
    } else if (obj.type === 'port_shutdown') {
      const cfg = state.portConfigs[obj.port];
      const passed = cfg?.adminUp === false;
      results.push({
        objective: obj,
        passed,
        failure: passed
          ? null
          : {
              layer: 1,
              port: obj.port,
              code: 'PORT_SHOULD_BE_DOWN',
              message: `Ongebruikte poort ${obj.port} moet uitgeschakeld blijven (shutdown).`,
            },
      });
    }
  }

  const passed = results.every((r) => r.passed);
  const firstFailure = results.find((r) => !r.passed)?.failure || null;

  return { passed, results, traces, firstFailure };
}
