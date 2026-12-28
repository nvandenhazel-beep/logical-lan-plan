import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySolution,
  createLevelState,
  generateEndlessLevel,
  verifyLevel,
} from '../../js/engine/lan/index.js';

test('Eindeloze generator is 100% deterministisch per seed (rng.js)', () => {
  for (const worldId of ['world-1', 'world-2', 'world-3', 'world-4']) {
    const a = generateEndlessLevel(worldId, 4242);
    const b = generateEndlessLevel(worldId, 4242);
    assert.deepEqual(a, b, `Generator niet deterministisch voor ${worldId}`);
  }
});

test('100 gegenereerde eindeloze seeds (25 per wereld) zijn gegarandeerd oplosbaar met 3 sterren', () => {
  const worlds = ['world-1', 'world-2', 'world-3', 'world-4'];
  let totalChecked = 0;

  for (const worldId of worlds) {
    for (let seed = 1001; seed < 1026; seed++) {
      const level = generateEndlessLevel(worldId, seed);

      assert.ok(
        typeof level.scenario === 'string' && level.scenario.trim().length > 20,
        `${level.id} mist scenario`
      );
      assert.ok(
        typeof level.completionEffect === 'string' && level.completionEffect.trim().length > 10,
        `${level.id} mist completionEffect`
      );
      assert.equal(
        /[.!?]\s+\S/.test(level.completionEffect.trim()),
        false,
        `${level.id} completionEffect moet exact 1 zin zijn: "${level.completionEffect}"`
      );

      // Mag nog niet opgelost zijn bij start
      const initRes = verifyLevel(createLevelState(level));
      assert.equal(initRes.verification.passed, false, `${level.id} start al opgelost`);

      // Referentie-oplossing moet 3 sterren halen met 0 fouten
      const solved = applySolution(createLevelState(level), level.referenceSolution);
      const res = verifyLevel(solved);
      assert.equal(
        res.verification.passed,
        true,
        `${level.id} referenceSolution faalt: ${res.verification.firstFailure?.message}`
      );
      assert.equal(
        res.verification.stars,
        3,
        `${level.id} haalt geen 3 sterren: ${res.verification.qualityTips.join('; ')}`
      );
      totalChecked++;
    }
  }

  assert.equal(totalChecked, 100);
});
