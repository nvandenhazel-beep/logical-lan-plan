/**
 * Pure state-beheer voor een actieve LAN-PLAN levelsessie.
 * Bevat kabels, poortconfiguraties, apparaat-IP's, VLSM-blokken, foutteller (max 3) en herstartlogica.
 */

import { blockSizeForPrefix, parseCidr } from './ipv4.js';

export function portKey(deviceId, portName) {
  return `${deviceId}:${portName}`;
}

export function splitPortKey(key) {
  const idx = key.indexOf(':');
  if (idx === -1) throw new Error(`Ongeldige portKey: "${key}"`);
  return { deviceId: key.slice(0, idx), portName: key.slice(idx + 1) };
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function buildInitialBoard(level) {
  const init = level.initialState || {};
  const portConfigs = {};
  const deviceConfigs = {};

  for (const dev of level.devices) {
    deviceConfigs[dev.id] = {
      ip: dev.ip ?? null,
      gateway: dev.gateway ?? null,
      subnetSlot: dev.subnetSlot ?? null,
      hostOffset: dev.hostOffset ?? null,
      sviVlan: dev.sviVlan ?? (dev.type === 'switch' ? 1 : null),
    };

    for (const p of dev.ports || []) {
      const key = portKey(dev.id, p.name);
      portConfigs[key] = {
        adminUp: p.adminUp !== undefined ? p.adminUp : true,
        mode: p.mode ?? 'access',
        accessVlan: p.accessVlan ?? 1,
        nativeVlan: p.nativeVlan ?? 1,
        allowedVlans: Array.isArray(p.allowedVlans) ? [...p.allowedVlans] : [1],
        ip: p.ip ?? null,
        subnetSlot: p.subnetSlot ?? null,
        hostOffset: p.hostOffset ?? null,
      };
    }
  }

  if (init.portConfigs) {
    for (const [key, cfg] of Object.entries(init.portConfigs)) {
      portConfigs[key] = { ...(portConfigs[key] || {}), ...cloneJson(cfg) };
    }
  }

  if (init.deviceConfigs) {
    for (const [devId, cfg] of Object.entries(init.deviceConfigs)) {
      deviceConfigs[devId] = { ...(deviceConfigs[devId] || {}), ...cloneJson(cfg) };
    }
  }

  const cables = (init.cables || []).map((c, idx) => ({
    id: c.id || `init-cable-${idx + 1}`,
    from: c.from,
    to: c.to,
    type: c.type,
    locked: Boolean(c.locked),
  }));

  const subnetBlocks = init.subnetBlocks ? cloneJson(init.subnetBlocks) : {};

  return { cables, portConfigs, deviceConfigs, subnetBlocks };
}

export function createLevelState(level) {
  const board = buildInitialBoard(level);
  return {
    level,
    cables: board.cables,
    portConfigs: board.portConfigs,
    deviceConfigs: board.deviceConfigs,
    subnetBlocks: board.subnetBlocks,
    mistakes: 0,
    maxMistakes: level.maxMistakes ?? 3,
    restartCount: 0,
    hintsRevealed: 0,
    dynamicHints: [],
    cableCounter: board.cables.length,
    status: 'playing', // 'playing' | 'completed' | 'must_restart'
    lastVerification: null,
  };
}

export function restartLevel(state) {
  const board = buildInitialBoard(state.level);
  return {
    ...state,
    cables: board.cables,
    portConfigs: board.portConfigs,
    deviceConfigs: board.deviceConfigs,
    subnetBlocks: board.subnetBlocks,
    mistakes: 0,
    restartCount: state.restartCount + 1,
    hintsRevealed: 0,
    dynamicHints: [],
    cableCounter: board.cables.length,
    status: 'playing',
    lastVerification: null,
  };
}

export function getDeviceById(level, deviceId) {
  return level.devices.find((d) => d.id === deviceId) || null;
}

export function getPortSpec(level, key) {
  const { deviceId, portName } = splitPortKey(key);
  const dev = getDeviceById(level, deviceId);
  if (!dev) return null;
  const port = (dev.ports || []).find((p) => p.name === portName);
  return port ? { device: dev, port } : null;
}

export function isPortOccupied(state, key) {
  return state.cables.some((c) => c.from === key || c.to === key);
}

export function connectCable(state, fromKey, toKey, cableType) {
  if (state.status !== 'playing') return state;
  if (!fromKey || !toKey || fromKey === toKey) return state;

  const fromSpec = getPortSpec(state.level, fromKey);
  const toSpec = getPortSpec(state.level, toKey);
  if (!fromSpec || !toSpec) return state;
  if (fromSpec.device.id === toSpec.device.id) return state;

  // Verwijder eventueel niet-vergrendelde kabel op dezelfde poort zodat opnieuw patchen vlot voelt
  const conflicting = state.cables.filter(
    (c) => c.from === fromKey || c.to === fromKey || c.from === toKey || c.to === toKey
  );
  if (conflicting.some((c) => c.locked)) {
    return state;
  }

  const remaining = state.cables.filter((c) => !conflicting.includes(c));
  const nextCounter = state.cableCounter + 1;
  const newCable = {
    id: `cable-${nextCounter}`,
    from: fromKey,
    to: toKey,
    type: cableType,
    locked: false,
  };

  return {
    ...state,
    cables: [...remaining, newCable],
    cableCounter: nextCounter,
  };
}

export function disconnectCable(state, cableId) {
  if (state.status !== 'playing') return state;
  const target = state.cables.find((c) => c.id === cableId);
  if (!target || target.locked) return state;
  return {
    ...state,
    cables: state.cables.filter((c) => c.id !== cableId),
  };
}

export function updatePortConfig(state, key, patch) {
  if (state.status !== 'playing') return state;
  const spec = getPortSpec(state.level, key);
  if (!spec || spec.port.locked) return state;

  const current = state.portConfigs[key] || {};
  const nextCfg = { ...current, ...patch };
  if (Array.isArray(nextCfg.allowedVlans)) {
    nextCfg.allowedVlans = [...new Set(nextCfg.allowedVlans.map(Number))].sort((a, b) => a - b);
  }

  return {
    ...state,
    portConfigs: {
      ...state.portConfigs,
      [key]: nextCfg,
    },
  };
}

export function updateDeviceConfig(state, deviceId, patch) {
  if (state.status !== 'playing') return state;
  const dev = getDeviceById(state.level, deviceId);
  if (!dev) return state;

  const current = state.deviceConfigs[deviceId] || {};
  const nextCfg = { ...current };
  if ('ip' in patch && !dev.ipLocked) nextCfg.ip = patch.ip;
  if ('gateway' in patch && !dev.gatewayLocked) nextCfg.gateway = patch.gateway;
  if ('subnetSlot' in patch && !dev.ipLocked) nextCfg.subnetSlot = patch.subnetSlot;
  if ('hostOffset' in patch && !dev.ipLocked) nextCfg.hostOffset = patch.hostOffset;
  if ('sviVlan' in patch) nextCfg.sviVlan = patch.sviVlan;

  return {
    ...state,
    deviceConfigs: {
      ...state.deviceConfigs,
      [deviceId]: nextCfg,
    },
  };
}

/**
 * Plaatst of verplaatst een VLSM-subnetblok op de Subnet-cilinder.
 * Snapt offset automatisch op een geldige macht-van-2 netwerkgrens binnen baseCidr.
 */
export function setSubnetBlock(state, slotId, { offset, prefix }) {
  if (state.status !== 'playing') return state;
  const vlsm = state.level.vlsmSpec;
  if (!vlsm) return state;
  const slot = vlsm.slots.find((s) => s.id === slotId);
  if (!slot) return state;

  const base = parseCidr(vlsm.baseCidr);
  const clampedPrefix = Math.max(base.prefix, Math.min(30, Number(prefix)));
  const size = blockSizeForPrefix(clampedPrefix);

  const rawOffset = Math.max(0, Number(offset) || 0);
  const snappedOffset = Math.floor(rawOffset / size) * size;
  const maxOffset = Math.max(0, base.size - size);
  const finalOffset = Math.min(snappedOffset, maxOffset);

  return {
    ...state,
    subnetBlocks: {
      ...state.subnetBlocks,
      [slotId]: { offset: finalOffset, prefix: clampedPrefix },
    },
  };
}

export function removeSubnetBlock(state, slotId) {
  if (state.status !== 'playing') return state;
  if (!state.subnetBlocks[slotId]) return state;
  const next = { ...state.subnetBlocks };
  delete next[slotId];
  return {
    ...state,
    subnetBlocks: next,
  };
}

export function revealNextHint(state) {
  const totalHints = (state.level.hints || []).length;
  if (state.hintsRevealed >= totalHints) return state;
  return {
    ...state,
    hintsRevealed: state.hintsRevealed + 1,
  };
}

export function revealDynamicHint(state, dynamicHint) {
  const maxHints = Math.max(3, (state.level.hints || []).length);
  const existing = state.dynamicHints || [];
  if (existing.length >= maxHints) return state;

  let entry = dynamicHint;
  const alreadyShown = existing.some((h) => h.text === entry?.text);
  if (alreadyShown) {
    const fallbackText = (state.level.hints || []).find(
      (txt) => !existing.some((h) => h.text === txt)
    );
    if (fallbackText) {
      entry = { layer: dynamicHint?.layer || 0, code: 'LEVEL_TIP', text: fallbackText };
    }
  }

  if (!entry || !entry.text) return state;
  return {
    ...state,
    hintsRevealed: existing.length + 1,
    dynamicHints: [...existing, entry],
  };
}

/**
 * Past een volledige configuratie (zoals referenceSolution) toe op een level-state.
 * Handig voor geautomatiseerde tests in node --test.
 */
export function applySolution(state, solution) {
  let next = state;
  if (solution.subnetBlocks) {
    for (const [slotId, blk] of Object.entries(solution.subnetBlocks)) {
      next = setSubnetBlock(next, slotId, blk);
    }
  }
  if (solution.cables) {
    for (const c of solution.cables) {
      next = connectCable(next, c.from, c.to, c.type);
    }
  }
  if (solution.portConfigs) {
    for (const [key, cfg] of Object.entries(solution.portConfigs)) {
      next = updatePortConfig(next, key, cfg);
    }
  }
  if (solution.deviceConfigs) {
    for (const [devId, cfg] of Object.entries(solution.deviceConfigs)) {
      next = updateDeviceConfig(next, devId, cfg);
    }
  }
  return next;
}
