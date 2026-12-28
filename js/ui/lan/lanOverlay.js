/**
 * Hoofdcontroller & Host-game Overlay API voor LAN-PLAN (lanOverlay.js).
 * Exporteert:
 *  - mountLanPlan(container, options): laadt LAN-PLAN direct in een container (bijv. lan-plan.html)
 *  - openLanPlan(options): opent LAN-PLAN als modaal overlay-scherm in een bestaande hoofdgame
 */

import { createRng } from '../../engine/rng.js';
import {
  computeDynamicHint,
  connectCable,
  createLevelState,
  createStorageAdapter,
  disconnectCable,
  evaluateVlsm,
  generateEndlessLevel,
  isLevelUnlocked,
  pickSpacedReviewWorld,
  recordEndlessResult,
  recordLevelCompletion,
  removeSubnetBlock,
  restartLevel,
  revealDynamicHint,
  setSubnetBlock,
  updateDeviceConfig,
  updatePortConfig,
  verifyLevel,
} from '../../engine/lan/index.js';
import { createLanAudio } from './lanAudio.js';
import { renderWorldMapView } from './worldMapView.js';
import { renderWorkbenchView } from './workbenchView.js';

async function loadJson(relativePath) {
  const url = new URL(relativePath, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Kan ${relativePath} niet laden (${res.status})`);
  return res.json();
}

export async function mountLanPlan(
  container,
  {
    rngFactory = createRng,
    storageKey = 'lan_plan_v1',
    muted = false,
    isOverlay = false,
    onStatsChange = null,
    onCloseOverlay = null,
  } = {}
) {
  const [worlds, levels, devicesCatalog] = await Promise.all([
    loadJson('../../../data/lan/worlds.json'),
    loadJson('../../../data/lan/levels.json'),
    loadJson('../../../data/lan/devices.json'),
  ]);

  const storage = createStorageAdapter({ storageKey, onSync: onStatsChange });
  const audio = createLanAudio({ muted });

  let progress = storage.load();
  let view = 'map'; // 'map' | 'workbench'
  let showMastery = false;
  let showIos = false;
  let showDossier = false;
  let dossierWorldId = null;
  let checklistOpen = false;
  let activeControlTab = null;
  let sessionState = null;
  let undoStack = [];
  let lastConnectedCableId = null;
  let selectedCableType = 'straight';
  let selectedDeviceId = null;
  let activeSlotId = null;
  let pendingPortKey = null;
  let pingAnimation = null;

  function snapshotBoard(st) {
    return {
      cables: JSON.parse(JSON.stringify(st.cables)),
      portConfigs: JSON.parse(JSON.stringify(st.portConfigs)),
      deviceConfigs: JSON.parse(JSON.stringify(st.deviceConfigs)),
      subnetBlocks: JSON.parse(JSON.stringify(st.subnetBlocks)),
      cableCounter: st.cableCounter,
    };
  }

  function pushUndo() {
    if (!sessionState || sessionState.status !== 'playing') return;
    undoStack.push(snapshotBoard(sessionState));
    if (undoStack.length > 30) undoStack.shift();
  }

  function handleUndo() {
    if (!sessionState || sessionState.status !== 'playing' || undoStack.length === 0) return;
    const prevBoard = undoStack.pop();
    sessionState = {
      ...sessionState,
      cables: prevBoard.cables,
      portConfigs: prevBoard.portConfigs,
      deviceConfigs: prevBoard.deviceConfigs,
      subnetBlocks: prevBoard.subnetBlocks,
      cableCounter: prevBoard.cableCounter,
    };
    lastConnectedCableId = null;
    pendingPortKey = null;
    audio.playUndo();
    render();
  }

  function countLockedTrunks(st) {
    if (!st) return 0;
    const swIds = new Set(st.level.devices.filter((d) => d.type === 'switch').map((d) => d.id));
    let count = 0;
    for (const c of st.cables) {
      const a = c.from.split(':')[0];
      const b = c.to.split(':')[0];
      if (!swIds.has(a) || !swIds.has(b) || c.type === 'console') continue;
      const cfgA = st.portConfigs[c.from];
      const cfgB = st.portConfigs[c.to];
      if (
        cfgA?.mode === 'trunk' &&
        cfgB?.mode === 'trunk' &&
        cfgA.nativeVlan === cfgB.nativeVlan &&
        [...(cfgA.allowedVlans || [])].sort((x, y) => x - y).join(',') ===
          [...(cfgB.allowedVlans || [])].sort((x, y) => x - y).join(',')
      ) {
        count += 1;
      }
    }
    return count;
  }

  function findNextSequentialLevel(currentLevel) {
    if (!currentLevel || currentLevel.endless) return null;
    const idx = levels.findIndex((l) => l.id === currentLevel.id);
    if (idx === -1 || idx >= levels.length - 1) return null;
    return levels[idx + 1];
  }

  function startLevel(level) {
    sessionState = createLevelState(level);
    undoStack = [];
    lastConnectedCableId = null;
    selectedCableType = level.availableCables?.[0] || 'straight';
    selectedDeviceId = level.devices.find((d) => d.type === 'switch' || d.type === 'router')?.id || level.devices[0]?.id || null;
    // Op worked-example VLSM levels direct het nog lege slot selecteren voor vloeiende start
    const firstUnplacedSlot = (level.vlsmSpec?.slots || []).find(
      (s) => !sessionState.subnetBlocks?.[s.id]
    );
    activeSlotId = firstUnplacedSlot?.id || level.vlsmSpec?.slots?.[0]?.id || null;
    pendingPortKey = null;
    pingAnimation = null;
    checklistOpen = false;
    activeControlTab = null;
    showDossier = false;
    dossierWorldId = level.worldId || 'world-1';
    view = 'workbench';
    render();
  }

  function startLevelById(levelId) {
    const lvl = levels.find((l) => l.id === levelId);
    if (!lvl) return;
    if (!isLevelUnlocked(progress, lvl, levels)) return;
    startLevel(lvl);
  }

  function startEndlessForWorld(worldId) {
    const prevSeed = progress.endless?.[worldId]?.lastSeed ?? 1000;
    const nextSeed = prevSeed + 1;
    const lvl = generateEndlessLevel(worldId, nextSeed, rngFactory);
    startLevel(lvl);
  }

  function startSpacedReview() {
    const target = pickSpacedReviewWorld(progress, worlds, levels);
    if (!target) return;
    startEndlessForWorld(target.id);
  }

  function handleConnect(fromKey, toKey) {
    if (!sessionState) return;
    pushUndo();
    const prevIds = new Set(sessionState.cables.map((c) => c.id));
    const next = connectCable(sessionState, fromKey, toKey, selectedCableType);
    if (next === sessionState) {
      undoStack.pop();
      return;
    }
    sessionState = next;
    const added = sessionState.cables.find((c) => !prevIds.has(c.id));
    lastConnectedCableId = added ? added.id : null;
    pendingPortKey = null;
    audio.playPlugIn();
    render();
  }

  function handleVerify() {
    if (!sessionState || sessionState.status !== 'playing') return;
    const { state: nextState, verification } = verifyLevel(sessionState);
    sessionState = nextState;
    lastConnectedCableId = null;

    const firstTrace = verification.traces?.find((t) => t.trace && t.trace.length > 0);
    pingAnimation = firstTrace ? { trace: firstTrace.trace, ok: verification.passed } : null;

    if (verification.passed) {
      audio.playVictory(verification.stars);
      if (sessionState.level.endless) {
        progress = storage.save(
          recordEndlessResult(progress, sessionState.level.worldId, {
            passed: true,
            mistakes: verification.mistakes,
            seed: sessionState.level.seed,
          })
        );
      } else {
        progress = storage.save(
          recordLevelCompletion(progress, sessionState.level, {
            stars: verification.stars,
            mistakes: verification.mistakes,
          })
        );
      }
    } else if (verification.mustRestart) {
      audio.playReset();
      if (sessionState.level.endless) {
        progress = storage.save(
          recordEndlessResult(progress, sessionState.level.worldId, {
            passed: false,
            mistakes: verification.mistakes,
            seed: sessionState.level.seed,
          })
        );
      }
    } else {
      audio.playMistake();
    }

    render();
  }

  function render() {
    container.innerHTML = '';

    if (view === 'map') {
      const mapEl = renderWorldMapView({
        worlds,
        levels,
        progress,
        showMastery,
        audioMuted: audio.isMuted(),
        isOverlay,
        onToggleMastery: () => {
          showMastery = !showMastery;
          render();
        },
        onToggleAudio: () => {
          audio.toggleMute();
          render();
        },
        onSelectLevel: startLevelById,
        onStartEndless: startEndlessForWorld,
        onStartSpacedReview: startSpacedReview,
        onResetProgress: () => {
          progress = storage.clear();
          render();
        },
        onCloseOverlay,
      });
      container.appendChild(mapEl);
      return;
    }

    const world = worlds.find((w) => w.id === sessionState.level.worldId);
    const nextLevel = findNextSequentialLevel(sessionState.level);

    const wbEl = renderWorkbenchView({
      state: sessionState,
      world,
      devicesCatalog,
      selectedCableType,
      selectedDeviceId,
      activeSlotId,
      pendingPortKey,
      showIos,
      showDossier,
      dossierWorldId: dossierWorldId || sessionState.level.worldId || 'world-1',
      checklistOpen,
      activeControlTab,
      audioMuted: audio.isMuted(),
      canUndo: undoStack.length > 0 && sessionState.status === 'playing',
      lastConnectedCableId,
      nextLevel,
      pingAnimation,
      onBackToMap: () => {
        view = 'map';
        pingAnimation = null;
        lastConnectedCableId = null;
        showDossier = false;
        pendingPortKey = null;
        render();
      },
      onToggleIos: () => {
        showIos = !showIos;
        render();
      },
      onToggleDossier: () => {
        showDossier = !showDossier;
        if (showDossier) {
          dossierWorldId = sessionState.level.worldId || 'world-1';
        }
        render();
      },
      onSelectDossierTab: (worldId) => {
        dossierWorldId = worldId;
        render();
      },
      onToggleChecklist: () => {
        checklistOpen = !checklistOpen;
        render();
      },
      onSelectControlTab: (tabId) => {
        activeControlTab = tabId;
        render();
      },
      onToggleAudio: () => {
        audio.toggleMute();
        render();
      },
      onSelectDevice: (devId) => {
        selectedDeviceId = devId;
        render();
      },
      onSelectCable: (cType) => {
        selectedCableType = cType;
        pendingPortKey = null;
        render();
      },
      onPortClick: (key) => {
        if (!pendingPortKey) {
          pendingPortKey = key;
          render();
        } else if (pendingPortKey === key) {
          pendingPortKey = null;
          render();
        } else {
          handleConnect(pendingPortKey, key);
        }
      },
      onConnectPorts: handleConnect,
      onDisconnectCable: (cableId) => {
        pushUndo();
        const next = disconnectCable(sessionState, cableId);
        if (next === sessionState) {
          undoStack.pop();
          return;
        }
        sessionState = next;
        lastConnectedCableId = null;
        audio.playUnplug();
        render();
      },
      onSelectSlot: (slotId) => {
        activeSlotId = slotId;
        render();
      },
      onSetBlock: (slotId, block) => {
        const wasValid = sessionState.level.vlsmSpec ? evaluateVlsm(sessionState).valid : false;
        pushUndo();
        sessionState = setSubnetBlock(sessionState, slotId, block);
        lastConnectedCableId = null;
        const isNowValid = sessionState.level.vlsmSpec ? evaluateVlsm(sessionState).valid : false;
        if (!wasValid && isNowValid) {
          audio.playMilestone();
        } else {
          audio.playLockClick();
        }
        render();
      },
      onRemoveBlock: (slotId) => {
        pushUndo();
        const next = removeSubnetBlock(sessionState, slotId);
        if (next === sessionState) {
          undoStack.pop();
          return;
        }
        sessionState = next;
        lastConnectedCableId = null;
        audio.playUnplug();
        render();
      },
      onUpdatePort: (key, patch) => {
        const prevLocked = countLockedTrunks(sessionState);
        pushUndo();
        const next = updatePortConfig(sessionState, key, patch);
        if (next === sessionState) {
          undoStack.pop();
          return;
        }
        sessionState = next;
        lastConnectedCableId = null;
        const nextLocked = countLockedTrunks(sessionState);
        if (nextLocked > prevLocked) {
          audio.playMilestone();
        } else {
          audio.playLockClick();
        }
        render();
      },
      onUpdateDevice: (devId, patch) => {
        pushUndo();
        const next = updateDeviceConfig(sessionState, devId, patch);
        if (next === sessionState) {
          undoStack.pop();
          return;
        }
        sessionState = next;
        lastConnectedCableId = null;
        audio.playLockClick();
        render();
      },
      onUndo: handleUndo,
      onVerify: handleVerify,
      onRevealHint: () => {
        const dynamicHint = computeDynamicHint(sessionState);
        sessionState = revealDynamicHint(sessionState, dynamicHint);
        render();
      },
      onRestart: () => {
        sessionState = restartLevel(sessionState);
        undoStack = [];
        lastConnectedCableId = null;
        pendingPortKey = null;
        pingAnimation = null;
        checklistOpen = false;
        activeControlTab = null;
        showDossier = false;
        const firstUnplacedSlot = (sessionState.level.vlsmSpec?.slots || []).find(
          (s) => !sessionState.subnetBlocks?.[s.id]
        );
        activeSlotId = firstUnplacedSlot?.id || sessionState.level.vlsmSpec?.slots?.[0]?.id || null;
        render();
      },
      onNextLevel: () => {
        if (sessionState.level.endless) {
          startEndlessForWorld(sessionState.level.worldId);
        } else if (nextLevel) {
          startLevel(nextLevel);
        }
      },
    });

    container.appendChild(wbEl);
  }

  // Sneltoetsen op desktop: Ctrl/Cmd+Z = Undo; Esc = bronpoort/modal sluiten; 1–4 = kabeltype kiezen
  const onKeyDown = (ev) => {
    if (view !== 'workbench' || !sessionState) return;
    const tag = ev.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'z') {
      if (sessionState.status === 'playing' && !showDossier && undoStack.length > 0) {
        ev.preventDefault();
        handleUndo();
      }
      return;
    }

    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

    if (ev.key === 'Escape') {
      if (showDossier) {
        ev.preventDefault();
        showDossier = false;
        render();
      } else if (pendingPortKey) {
        ev.preventDefault();
        pendingPortKey = null;
        render();
      } else if (showIos) {
        ev.preventDefault();
        showIos = false;
        render();
      }
      return;
    }

    if (sessionState.status !== 'playing' || showDossier) return;

    if (/^[1-4]$/.test(ev.key)) {
      const unlocked = sessionState.level.unlockedControls || [];
      if (!unlocked.includes('cable')) return;
      const avail = sessionState.level.availableCables || [];
      const idx = Number(ev.key) - 1;
      if (avail[idx]) {
        ev.preventDefault();
        if (selectedCableType !== avail[idx] || pendingPortKey) {
          selectedCableType = avail[idx];
          pendingPortKey = null;
          audio.playLockClick();
          render();
        }
      }
    }
  };

  // Herbereken SVG-kabels bij venster-resize
  const onResize = () => render();
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeyDown);

  render();

  return {
    destroy() {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      container.innerHTML = '';
    },
    getProgress: () => progress,
  };
}

/**
 * Opent LAN-PLAN als modaal overlay-scherm binnen de hoofdgame.
 */
export async function openLanPlan(options = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'lan-overlay-backdrop';

  const shell = document.createElement('div');
  shell.className = 'lan-overlay-shell';
  backdrop.appendChild(shell);
  document.body.appendChild(backdrop);

  let instance = null;
  const close = () => {
    instance?.destroy();
    backdrop.remove();
    options.onClose?.();
  };

  instance = await mountLanPlan(shell, {
    ...options,
    isOverlay: true,
    onCloseOverlay: close,
  });

  return { close, getProgress: () => instance.getProgress() };
}
