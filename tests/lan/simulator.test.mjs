import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  computeDynamicHint,
  connectCable,
  createLevelState,
  evaluateLink,
  generateIosConfig,
  revealDynamicHint,
  runPing,
  updateDeviceConfig,
  updatePortConfig,
  verifyLevel,
} from '../../js/engine/lan/index.js';

const levels = JSON.parse(
  fs.readFileSync(new URL('../../data/lan/levels.json', import.meta.url), 'utf8')
);
const byId = (id) => levels.find((l) => l.id === id);

test('L1: verkeerd kabeltype zonder Auto-MDIX geeft duidelijke L1-fout', () => {
  let st = createLevelState(byId('w1-l2'));
  st = connectCable(st, 'pc1:Fa0', 'sw1:Fa0/1', 'straight');
  st = connectCable(st, 'sw1:Gi0/1', 'sw2:Gi0/1', 'straight'); // FOUT: moet crossover zijn

  const swLink = evaluateLink(st, st.cables.find((c) => c.from === 'sw1:Gi0/1'));
  assert.equal(swLink.up, false);
  assert.equal(swLink.code, 'CABLE_TYPE_MISMATCH');

  const ping = runPing(st, 'pc1', 'pc2');
  assert.equal(ping.ok, false);
  assert.equal(ping.failure.layer, 1);
});

test('L2: Native VLAN mismatch wordt gedetecteerd op 802.1Q trunk', () => {
  const st = createLevelState(byId('w4-l3'));
  const ping = runPing(st, 'pcS1', 'pcS2');
  assert.equal(ping.ok, false);
  assert.equal(ping.failure.layer, 2);
  assert.equal(ping.failure.code, 'NATIVE_VLAN_MISMATCH');
});

test('L3: ontbrekende of verkeerde Default Gateway blokkeert cross-subnet ping', () => {
  let st = createLevelState(byId('w2-l3'));
  const ping1 = runPing(st, 'pc1', 'srv1');
  assert.equal(ping1.ok, false);
  assert.equal(ping1.failure.layer, 3);
  assert.equal(ping1.failure.code, 'GATEWAY_OUT_OF_SUBNET');

  st = updateDeviceConfig(st, 'pc1', { gateway: '10.0.1.1' });
  const ping2 = runPing(st, 'pc1', 'srv1');
  assert.equal(ping2.ok, false);
  assert.equal(ping2.failure.code, 'DEST_MISSING_GATEWAY');

  st = updateDeviceConfig(st, 'srv1', { gateway: '10.0.2.1' });
  const ping3 = runPing(st, 'pc1', 'srv1');
  assert.equal(ping3.ok, true);
  assert.equal(ping3.routed, true);
});

test('Lemniscaat IOS-generator vertaalt trunk-configuratie naar echte Cisco IOS-regels', () => {
  let st = createLevelState(byId('w4-l3'));
  st = updatePortConfig(st, 'sw1:Gi0/1', {
    mode: 'trunk',
    nativeVlan: 99,
    allowedVlans: [10, 20, 99],
  });
  const ios = generateIosConfig(st, 'sw1');
  assert.ok(ios.lines.some((l) => l.includes('switchport trunk native vlan 99')));
  assert.ok(ios.lines.some((l) => l.includes('switchport trunk allowed vlan 10,20,99')));
});

test('Echte regelvalidatie: meerdere geldige poortkeuzes werken in w1-l1', () => {
  let st = createLevelState(byId('w1-l1'));
  // Omgekeerde poorten t.o.v. referenceSolution (PC-1 op Fa0/2, PC-2 op Fa0/1)
  st = connectCable(st, 'pc1:Fa0', 'sw1:Fa0/2', 'straight');
  st = connectCable(st, 'pc2:Fa0', 'sw1:Fa0/1', 'straight');
  const { verification } = verifyLevel(st);
  assert.equal(verification.passed, true);
  assert.equal(verification.stars, 3);
});

test('Dynamische hints passen zich live aan de actuele openstaande fout aan', () => {
  // 1. Verkeerd kabeltype op w1-l2 geeft directe L1 Copper Cross-Over hint
  let st = createLevelState(byId('w1-l2'));
  st = connectCable(st, 'pc1:Fa0', 'sw1:Fa0/1', 'straight');
  st = connectCable(st, 'sw1:Gi0/1', 'sw2:Gi0/1', 'straight');
  const h1 = computeDynamicHint(st);
  assert.equal(h1.layer, 1);
  assert.equal(h1.code, 'CABLE_TYPE_MISMATCH');
  assert.ok(h1.text.includes('Copper Cross-Over'));

  // 2. Na herstel naar Cross-Over is alles op w1-l2 klaar om te testen (0 fouten)
  st = connectCable(st, 'sw1:Gi0/1', 'sw2:Gi0/1', 'crossover');
  const h2 = computeDynamicHint(st);
  assert.equal(h2.code, 'READY_TO_TEST');
  assert.equal(st.mistakes, 0);

  // 3. Op w1-l3 (Fiber geïsoleerd) wijst de hint op Fiber zodra alleen PC-1 is gepatcht
  let st3 = createLevelState(byId('w1-l3'));
  st3 = connectCable(st3, 'pc1:Fa0', 'sw1:Fa0/1', 'straight');
  const h3 = computeDynamicHint(st3);
  assert.equal(h3.layer, 1);
  assert.ok(h3.text.includes('Fiber'));

  // 4. revealDynamicHint slaat hints op zonder dubbele tekst
  st = revealDynamicHint(st, h1);
  st = revealDynamicHint(st, h1);
  assert.equal(st.dynamicHints.length, 2);
  assert.notEqual(st.dynamicHints[0].text, st.dynamicHints[1].text);
});
