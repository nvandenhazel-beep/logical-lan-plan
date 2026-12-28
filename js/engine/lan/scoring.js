/**
 * Sterren- en foutenbeoordeling voor LAN-PLAN:
 * - 0 fouten + optimale CCNA-kwaliteit => 3 sterren
 * - 1 fout (of 0 fouten met optimalisatieruimte) => 2 sterren
 * - 2 fouten => 1 ster (level gehaald -> volgend level komt vrij)
 * - 3 fouten => must_restart (level herstart automatisch op schone lei)
 */

import { evaluateLink, evaluateObjectives, evaluateVlsm } from './simulator.js';
import { portKey } from './state.js';

export function evaluateQualityBonuses(state) {
  const rules = state.level.starRules?.threeStars || {};
  const details = [];
  let optimal = true;

  // 1. Optimale VLSM (kleinst passende maskers)
  if (rules.optimalVlsm && state.level.vlsmSpec) {
    const vlsm = evaluateVlsm(state);
    if (!vlsm.isOptimal) {
      optimal = false;
      details.push('Gebruik het kleinst passende subnetmasker per afdeling (minimale IP-verspilling).');
    }
  }

  // 2. Geen losse/kapotte extra kabels
  if (rules.noUnusedCables) {
    const downCables = state.cables.filter((c) => !evaluateLink(state, c).up);
    if (downCables.length > 0) {
      optimal = false;
      details.push('Verwijder kabels die niet actief of onjuist aangesloten zijn.');
    }
  }

  // 3. Ongebruikte switchpoorten niet onnodig aan laten staan (waar gevraagd)
  if (rules.noUnusedUpPorts) {
    const usedPorts = new Set();
    for (const c of state.cables) {
      usedPorts.add(c.from);
      usedPorts.add(c.to);
    }
    for (const dev of state.level.devices) {
      if (dev.type !== 'switch' && dev.type !== 'router') continue;
      for (const p of dev.ports || []) {
        if (p.media === 'console') continue;
        const key = portKey(dev.id, p.name);
        if (!usedPorts.has(key) && state.portConfigs[key]?.adminUp) {
          optimal = false;
          details.push(`Zet ongebruikte poort ${key} uit (shutdown) voor 3 sterren.`);
          break;
        }
      }
    }
  }

  // 4. Strakke allowed VLANs op trunks
  if (rules.strictAllowedVlans && Array.isArray(rules.expectedTrunkVlans)) {
    const expected = [...rules.expectedTrunkVlans].sort((a, b) => a - b).join(',');
    for (const [key, cfg] of Object.entries(state.portConfigs)) {
      if (cfg.mode !== 'trunk') continue;
      const got = [...(cfg.allowedVlans || [])].sort((a, b) => a - b).join(',');
      if (got !== expected) {
        optimal = false;
        details.push(`Beperk trunk ${key} tot alleen de benodigde VLAN's (${expected}).`);
        break;
      }
    }
  }

  return { optimal, details };
}

export function calculateStars(state, mistakes) {
  if (mistakes >= state.maxMistakes) return 0;
  if (mistakes === 0) {
    const quality = evaluateQualityBonuses(state);
    return quality.optimal ? 3 : 2;
  }
  if (mistakes === 1) return 2;
  return 1;
}

/**
 * Voert een officiële verificatie ("Ping testen") uit op de huidige level-state.
 * Telt bij falen +1 fout en activeert bij 3 fouten automatisch status "must_restart".
 */
export function verifyLevel(state) {
  if (state.status !== 'playing') {
    return { state, verification: state.lastVerification };
  }

  const evaluation = evaluateObjectives(state);

  if (evaluation.passed) {
    const quality = evaluateQualityBonuses(state);
    const stars = calculateStars(state, state.mistakes);
    const verification = {
      passed: true,
      objectiveResults: evaluation.results,
      traces: evaluation.traces,
      firstFailure: null,
      stars,
      mistakes: state.mistakes,
      maxMistakes: state.maxMistakes,
      mistakeTriggered: false,
      mustRestart: false,
      qualityTips: quality.details,
    };

    return {
      state: {
        ...state,
        status: 'completed',
        lastVerification: verification,
      },
      verification,
    };
  }

  const nextMistakes = state.mistakes + 1;
  const mustRestart = nextMistakes >= state.maxMistakes;

  const verification = {
    passed: false,
    objectiveResults: evaluation.results,
    traces: evaluation.traces,
    firstFailure: evaluation.firstFailure,
    stars: 0,
    mistakes: nextMistakes,
    maxMistakes: state.maxMistakes,
    mistakeTriggered: true,
    mustRestart,
    qualityTips: [],
  };

  return {
    state: {
      ...state,
      mistakes: nextMistakes,
      status: mustRestart ? 'must_restart' : 'playing',
      lastVerification: verification,
    },
    verification,
  };
}
