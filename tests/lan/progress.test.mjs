import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applySolution,
  computeMasterySummary,
  createInitialProgress,
  createLevelState,
  getLevelStars,
  isEndlessUnlocked,
  isLevelUnlocked,
  pickSpacedReviewWorld,
  recordLevelCompletion,
  restartLevel,
  verifyLevel,
} from '../../js/engine/lan/index.js';

const worlds = JSON.parse(
  fs.readFileSync(new URL('../../data/lan/worlds.json', import.meta.url), 'utf8')
);
const levels = JSON.parse(
  fs.readFileSync(new URL('../../data/lan/levels.json', import.meta.url), 'utf8')
);
const byId = (id) => levels.find((l) => l.id === id);

test('Sequentiële ontgrendeling: nieuwe levels komen pas vrij na halen vorige level', () => {
  let prog = createInitialProgress();
  assert.equal(isLevelUnlocked(prog, byId('w1-l1'), levels), true);
  assert.equal(isLevelUnlocked(prog, byId('w1-l2'), levels), false);
  assert.equal(isEndlessUnlocked(prog, worlds[0], levels), false);
  assert.equal(pickSpacedReviewWorld(prog, worlds, levels), null);

  prog = recordLevelCompletion(prog, byId('w1-l1'), { stars: 1, mistakes: 2 });
  assert.equal(isLevelUnlocked(prog, byId('w1-l2'), levels), true);
  assert.equal(isLevelUnlocked(prog, byId('w1-l3'), levels), false);

  // Onbeperkt herspelen behoudt hoogste sterrenscore
  prog = recordLevelCompletion(prog, byId('w1-l1'), { stars: 3, mistakes: 0 });
  assert.equal(getLevelStars(prog, 'w1-l1'), 3);
  prog = recordLevelCompletion(prog, byId('w1-l1'), { stars: 1, mistakes: 2 });
  assert.equal(getLevelStars(prog, 'w1-l1'), 3);
  assert.equal(prog.completed['w1-l1'].clears, 3);

  // Eindeloze modus van Wereld 1 opent pas na w1-l6
  prog = recordLevelCompletion(prog, byId('w1-l6'), { stars: 2, mistakes: 1 });
  assert.equal(isEndlessUnlocked(prog, worlds[0], levels), true);
  assert.equal(isLevelUnlocked(prog, byId('w2-l1'), levels), true);
  assert.equal(pickSpacedReviewWorld(prog, worlds, levels)?.id, 'world-1');

  const summary = computeMasterySummary(prog, worlds, levels);
  assert.equal(summary.totalEarned, 5);
  assert.equal(summary.totalMax, 72);
  assert.equal(summary.rank.code, 'CIS-I');
  assert.equal(summary.byWorld[0].unitStatus.tone, 'building');
});

test('3-fouten regel: 1e en 2e fout blijven speelbaar, 3e fout triggert must_restart en herstart schoon', () => {
  let st = createLevelState(byId('w1-l1'));
  assert.equal(st.maxMistakes, 3);

  // Fout 1
  let res = verifyLevel(st);
  st = res.state;
  assert.equal(res.verification.passed, false);
  assert.equal(st.mistakes, 1);
  assert.equal(st.status, 'playing');

  // Fout 2
  res = verifyLevel(st);
  st = res.state;
  assert.equal(st.mistakes, 2);
  assert.equal(st.status, 'playing');

  // Fout 3 -> must_restart!
  res = verifyLevel(st);
  st = res.state;
  assert.equal(st.mistakes, 3);
  assert.equal(res.verification.mustRestart, true);
  assert.equal(st.status, 'must_restart');

  // Herstart zet bord en foutteller schoon terug
  st = restartLevel(st);
  assert.equal(st.mistakes, 0);
  assert.equal(st.restartCount, 1);
  assert.equal(st.status, 'playing');
  assert.equal(st.cables.length, 0);

  // Daarna met 2 fouten halen -> 1 ster
  st = verifyLevel(st).state;
  st = verifyLevel(st).state;
  st = applySolution(st, byId('w1-l1').referenceSolution);
  res = verifyLevel(st);
  assert.equal(res.verification.passed, true);
  assert.equal(res.verification.stars, 1);
});
