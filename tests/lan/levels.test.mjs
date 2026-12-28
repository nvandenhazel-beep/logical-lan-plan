import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applySolution,
  createLevelState,
  generateIosConfig,
  verifyLevel,
} from '../../js/engine/lan/index.js';

const levels = JSON.parse(
  fs.readFileSync(new URL('../../data/lan/levels.json', import.meta.url), 'utf8')
);

test('Alle 24 campagnelevels falen op begintoestand en halen met referenceSolution 0 fouten en 3 sterren', () => {
  assert.equal(levels.length, 24);

  for (const level of levels) {
    assert.ok(
      typeof level.missionGoal === 'string' && level.missionGoal.trim().length > 10,
      `Level ${level.id} mist een scanbare 1-regel missionGoal`
    );
    assert.ok(
      typeof level.scenario === 'string' && level.scenario.trim().length > 20,
      `Level ${level.id} mist een inhoudelijk scenario`
    );
    assert.ok(
      typeof level.completionEffect === 'string' && level.completionEffect.trim().length > 10,
      `Level ${level.id} mist een 1-zin completionEffect`
    );
    assert.equal(
      /[.!?]\s+\S/.test(level.completionEffect.trim()),
      false,
      `Level ${level.id} completionEffect moet exact 1 zin zijn: "${level.completionEffect}"`
    );

    // 1. Begintoestand mag niet al opgelost zijn
    const initState = createLevelState(level);
    const initCheck = verifyLevel(initState);
    assert.equal(
      initCheck.verification.passed,
      false,
      `Level ${level.id} slaagt onterecht al in begintoestand`
    );

    // 2. Referentie-oplossing moet met 0 fouten en 3 sterren slagen
    const solvedState = applySolution(createLevelState(level), level.referenceSolution);
    const solvedCheck = verifyLevel(solvedState);
    assert.equal(
      solvedCheck.verification.passed,
      true,
      `Level ${level.id} referenceSolution faalt: ${solvedCheck.verification.firstFailure?.message}`
    );
    assert.equal(
      solvedCheck.verification.stars,
      3,
      `Level ${level.id} haalt slechts ${solvedCheck.verification.stars} sterren (${solvedCheck.verification.qualityTips.join('; ')})`
    );

    // 3. IOS-inspecteur levert uitvoer voor elk apparaat zonder fouten
    for (const dev of level.devices) {
      const ios = generateIosConfig(solvedCheck.state, dev.id);
      assert.ok(ios.lines.length > 0, `Geen IOS-regels voor ${level.id}:${dev.id}`);
    }
  }
});
