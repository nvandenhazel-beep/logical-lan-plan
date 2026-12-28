/**
 * Sequentiële voortgangslogica voor de LAN-PLAN levelkaart (à la Candy Crush):
 * - Nieuwe levels komen pas vrij nadat het vorige level gehaald is.
 * - Reeds behaalde levels kunnen onbeperkt opnieuw gespeeld worden.
 * - Hoogste behaalde sterrenscore per level blijft altijd behouden.
 */

export function createInitialProgress() {
  return {
    version: 1,
    completed: {}, // { [levelId]: { stars: 1|2|3, bestMistakes: number, clears: number } }
    endless: {}, // { [worldId]: { solved: number, currentStreak: number, bestStreak: number, lastSeed: number } }
  };
}

export function isLevelUnlocked(progress, level, allLevels = []) {
  if (!level) return false;
  if (!level.requiresLevelId) return true;
  if (progress?.completed?.[level.id]) return true;
  if (progress?.completed?.[level.requiresLevelId]) return true;
  // Veiligheid: als requiresLevelId niet voorkomt in allLevels, houd geblokkeerd
  void allLevels;
  return false;
}

export function isLevelCompleted(progress, levelId) {
  return Boolean(progress?.completed?.[levelId]);
}

export function getLevelStars(progress, levelId) {
  return progress?.completed?.[levelId]?.stars ?? 0;
}

export function getWorldLevels(worldId, allLevels) {
  return allLevels
    .filter((l) => l.worldId === worldId)
    .sort((a, b) => a.order - b.order);
}

export function isWorldUnlocked(progress, world, allLevels) {
  const levels = getWorldLevels(world.id, allLevels);
  if (levels.length === 0) return false;
  return isLevelUnlocked(progress, levels[0], allLevels);
}

export function isEndlessUnlocked(progress, world, allLevels) {
  const levels = getWorldLevels(world.id, allLevels);
  if (levels.length === 0) return false;
  const lastLevel = levels[levels.length - 1];
  return isLevelCompleted(progress, lastLevel.id);
}

export function getNextPlayableLevelId(progress, allLevels) {
  for (const level of allLevels) {
    if (isLevelUnlocked(progress, level, allLevels) && !isLevelCompleted(progress, level.id)) {
      return level.id;
    }
  }
  return allLevels.length > 0 ? allLevels[allLevels.length - 1].id : null;
}

export function recordLevelCompletion(progress, level, { stars, mistakes, now = Date.now() }) {
  const prev = progress.completed?.[level.id];
  const nextEntry = {
    stars: Math.max(prev?.stars ?? 0, stars),
    bestMistakes: prev ? Math.min(prev.bestMistakes, mistakes) : mistakes,
    clears: (prev?.clears ?? 0) + 1,
    lastPlayedAt: now,
  };

  return {
    ...progress,
    completed: {
      ...progress.completed,
      [level.id]: nextEntry,
    },
    worldLastPlayed: {
      ...(progress.worldLastPlayed || {}),
      [level.worldId]: now,
    },
  };
}

export function recordEndlessResult(progress, worldId, { passed, mistakes, seed, now = Date.now() }) {
  const prev = progress.endless?.[worldId] || {
    solved: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastSeed: seed,
  };

  if (passed) {
    const clean = mistakes === 0;
    const currentStreak = clean ? prev.currentStreak + 1 : 0;
    return {
      ...progress,
      endless: {
        ...progress.endless,
        [worldId]: {
          solved: prev.solved + 1,
          currentStreak,
          bestStreak: Math.max(prev.bestStreak, currentStreak),
          lastSeed: seed,
          lastPlayedAt: now,
        },
      },
      worldLastPlayed: {
        ...(progress.worldLastPlayed || {}),
        [worldId]: now,
      },
    };
  }

  return {
    ...progress,
    endless: {
      ...progress.endless,
      [worldId]: {
        ...prev,
        currentStreak: 0,
        lastSeed: seed,
        lastPlayedAt: now,
      },
    },
    worldLastPlayed: {
      ...(progress.worldLastPlayed || {}),
      [worldId]: now,
    },
  };
}

export function computeCisRank(totalEarned, totalMax) {
  const pct = totalMax > 0 ? totalEarned / totalMax : 0;
  if (totalEarned > 0 && totalEarned >= totalMax) {
    return { title: 'Meester-Verbindelaar', code: 'CIS-V', tone: 'master' };
  }
  if (pct >= 0.75) {
    return { title: 'Wachtmeester-Technicus', code: 'CIS-IV', tone: 'high' };
  }
  if (pct >= 0.45) {
    return { title: 'Sergeant Netwerken', code: 'CIS-III', tone: 'mid' };
  }
  if (pct >= 0.18) {
    return { title: 'Korporaal CIS', code: 'CIS-II', tone: 'low' };
  }
  return { title: 'Soldaat-Verbindelaar', code: 'CIS-I', tone: 'start' };
}

export function getWorldUnitStatus(worldSummary) {
  if (!worldSummary || worldSummary.clearedCount === 0) {
    return { label: 'Offline', tone: 'offline' };
  }
  if (worldSummary.clearedCount < worldSummary.totalLevels) {
    return { label: 'In opbouw', tone: 'building' };
  }
  if (worldSummary.earnedStars >= worldSummary.maxStars) {
    return { label: 'Gecertificeerd ★★★', tone: 'certified' };
  }
  return { label: 'Operationeel', tone: 'online' };
}

/**
 * Spaced Retrieval (Herhaal-oproep): kiest de ontgrendelde eindeloze wereld die het meeste baat
 * heeft bij een korte herhalingsoefening (laagste sterren%, minst opgeloste tickets of oudste speeldatum).
 */
export function pickSpacedReviewWorld(progress, worlds, allLevels) {
  const unlocked = worlds.filter((w) => isEndlessUnlocked(progress, w, allLevels));
  if (unlocked.length === 0) return null;

  const summary = computeMasterySummary(progress, worlds, allLevels);
  const scored = unlocked.map((w) => {
    const wm = summary.byWorld.find((x) => x.worldId === w.id);
    const lastPlayed =
      progress.worldLastPlayed?.[w.id] ??
      progress.endless?.[w.id]?.lastPlayedAt ??
      0;
    const starGap = wm ? 100 - wm.percent : 0;
    const solved = wm?.endlessStats?.solved ?? 0;
    return { world: w, starGap, solved, lastPlayed };
  });

  scored.sort((a, b) => {
    if (a.starGap !== b.starGap) return b.starGap - a.starGap;
    if (a.solved !== b.solved) return a.solved - b.solved;
    return a.lastPlayed - b.lastPlayed;
  });

  return scored[0].world;
}

export function computeMasterySummary(progress, worlds, allLevels) {
  const byWorld = worlds.map((world) => {
    const levels = getWorldLevels(world.id, allLevels);
    const maxStars = levels.length * 3;
    const earnedStars = levels.reduce((sum, l) => sum + getLevelStars(progress, l.id), 0);
    const clearedCount = levels.filter((l) => isLevelCompleted(progress, l.id)).length;
    const baseSummary = {
      worldId: world.id,
      title: world.title,
      unitName: world.unitName || world.title,
      ccnaScope: world.ccnaScope,
      earnedStars,
      maxStars,
      clearedCount,
      totalLevels: levels.length,
      percent: maxStars > 0 ? Math.round((earnedStars / maxStars) * 100) : 0,
      endlessUnlocked: isEndlessUnlocked(progress, world, allLevels),
      endlessStats: progress.endless?.[world.id] || {
        solved: 0,
        currentStreak: 0,
        bestStreak: 0,
      },
    };
    return {
      ...baseSummary,
      unitStatus: getWorldUnitStatus(baseSummary),
    };
  });

  const totalEarned = byWorld.reduce((s, w) => s + w.earnedStars, 0);
  const totalMax = byWorld.reduce((s, w) => s + w.maxStars, 0);

  return {
    totalEarned,
    totalMax,
    overallPercent: totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0,
    rank: computeCisRank(totalEarned, totalMax),
    byWorld,
  };
}
