/**
 * Deterministische, constructieve (spec-first) eindeloze level-generator op basis van rng.js.
 * Elk gegenereerd ticket bevat een geverifieerde referenceSolution die met 0 fouten 3 sterren haalt.
 */

import { createRng } from '../rng.js';
import { allocateVlsm, intToIp, parseCidr } from './ipv4.js';

const DEPT_NAMES = [
  ['Staf', 'Peloton', 'Logistiek', 'Verbinding'],
  ['Beheer', 'Operaties', 'Techniek', 'Veldpost'],
  ['Kazerne', 'Werkplaats', 'Commando', 'Meldkamer'],
];

function generateWorld1Ticket(rng, seed) {
  const thirdOctet = rng.int(10, 240);
  const netPrefix = `192.168.${thirdOctet}`;
  const useFiber = rng.next() > 0.45;
  const needWakePort = rng.next() > 0.35;

  const devices = [
    {
      id: 'pc1',
      type: 'pc',
      label: 'PC-A',
      x: 16,
      y: 32,
      autoMdix: false,
      ip: `${netPrefix}.10/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'sw1',
      type: 'switch',
      label: 'SW1',
      x: 42,
      y: 52,
      autoMdix: false,
      ip: `${netPrefix}.2/24`,
      sviVlan: 1,
      ipLocked: true,
      gatewayLocked: true,
      ports: [
        { name: 'Fa0/1', media: 'copper', adminUp: !needWakePort },
        { name: 'Gi0/1', media: useFiber ? 'fiber' : 'copper', adminUp: true },
      ],
    },
    {
      id: 'sw2',
      type: 'switch',
      label: 'SW2',
      x: 66,
      y: 52,
      autoMdix: false,
      ip: `${netPrefix}.3/24`,
      sviVlan: 1,
      ipLocked: true,
      gatewayLocked: true,
      ports: [
        { name: 'Gi0/1', media: useFiber ? 'fiber' : 'copper', adminUp: true },
        { name: 'Fa0/1', media: 'copper', adminUp: true },
      ],
    },
    {
      id: 'srv1',
      type: 'server',
      label: 'SRV-1',
      x: 86,
      y: 32,
      autoMdix: false,
      ip: `${netPrefix}.20/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
  ];

  const uplinkType = useFiber ? 'fiber' : 'crossover';
  const referenceSolution = {
    cables: [
      { from: 'pc1:Fa0', to: 'sw1:Fa0/1', type: 'straight' },
      { from: 'sw1:Gi0/1', to: 'sw2:Gi0/1', type: uplinkType },
      { from: 'sw2:Fa0/1', to: 'srv1:Fa0', type: 'straight' },
    ],
    portConfigs: needWakePort ? { 'sw1:Fa0/1': { adminUp: true } } : {},
  };

  return {
    id: `endless-w1-${seed}`,
    worldId: 'world-1',
    order: 99,
    endless: true,
    seed,
    title: `Patchdienst #${seed}`,
    ccnaRef: 'CCNA 1 · 4.6.5 / 4.7.1 / 2.9.1',
    maxMistakes: 3,
    missionGoal: `Patch PC-A en SRV-1 (Straight-Through), koppel SW1 ↔ SW2 met ${useFiber ? 'Fiber' : 'Cross-Over'}${needWakePort ? ' en zet SW1:Fa0/1 UP' : ''}.`,
    scenario: `Tijdens de dagdienst moet werkplek PC-A via SW1 en SW2 bij server SRV-1 kunnen. Kies het juiste kabeltype per link${needWakePort ? ' en activeer de uitgeschakelde switchpoort' : ''}.`,
    completionEffect: 'PC-A en het beheer-IP van SW2 zijn weer volledig online, zodat de eenheid direct bij SRV-1 kan werken.',
    unlockedControls: needWakePort ? ['cable', 'portPower'] : ['cable'],
    availableCables: ['straight', 'crossover', 'fiber'],
    devices,
    initialState: { cables: [] },
    objectives: [
      { type: 'ping_succeeds', from: 'pc1', to: 'srv1', label: 'PC-A kan SRV-1 pingen' },
      { type: 'ping_succeeds', from: 'pc1', to: 'sw2', label: 'PC-A bereikt beheer-IP van SW2' },
    ],
    starRules: {
      oneStarMaxMistakes: 2,
      twoStarsMaxMistakes: 1,
      threeStars: { maxMistakes: 0, noUnusedCables: true },
    },
    hints: [
      `Tussen PC/Server en Switch gebruik je Copper Straight-Through; tussen SW1 en SW2 is hier ${useFiber ? 'Fiber' : 'Copper Cross-Over'} nodig.`,
      needWakePort ? 'Controleer of poort SW1:Fa0/1 wel is ingeschakeld (no shutdown).' : 'Controleer alle drie de links op een groene link-driehoek.',
    ],
    referenceSolution,
  };
}

function generateWorld2Ticket(rng, seed) {
  const octA = rng.int(10, 90);
  const octB = rng.int(100, 190);
  const netA = `192.168.${octA}`;
  const netB = `192.168.${octB}`;
  const wrongGw = `${netA}.254`;

  const devices = [
    {
      id: 'pc1',
      type: 'pc',
      label: 'PC-LAN1',
      x: 16,
      y: 36,
      autoMdix: true,
      ip: `${netA}.10/24`,
      gateway: wrongGw,
      ipLocked: true,
      gatewayPresets: [`${netA}.1`, `${netA}.254`, `${netB}.1`],
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'sw1',
      type: 'switch',
      label: 'SW1',
      x: 34,
      y: 62,
      autoMdix: true,
      ports: [
        { name: 'Fa0/1', media: 'copper', adminUp: true },
        { name: 'Gi0/1', media: 'copper', adminUp: true },
      ],
    },
    {
      id: 'r1',
      type: 'router',
      label: 'R1',
      x: 52,
      y: 28,
      autoMdix: true,
      ports: [
        { name: 'Gi0/0', media: 'copper', adminUp: false, ip: `${netA}.1/24` },
        { name: 'Gi0/1', media: 'copper', adminUp: true, ip: `${netB}.1/24` },
      ],
    },
    {
      id: 'sw2',
      type: 'switch',
      label: 'SW2',
      x: 70,
      y: 62,
      autoMdix: true,
      ports: [
        { name: 'Gi0/1', media: 'copper', adminUp: true },
        { name: 'Fa0/1', media: 'copper', adminUp: true },
      ],
    },
    {
      id: 'srv1',
      type: 'server',
      label: 'SRV-LAN2',
      x: 86,
      y: 36,
      autoMdix: true,
      ip: `${netB}.20/24`,
      gateway: `${netA}.1`,
      ipLocked: true,
      gatewayPresets: [`${netB}.1`, `${netA}.1`, `${netB}.254`],
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
  ];

  const referenceSolution = {
    cables: [],
    portConfigs: { 'r1:Gi0/0': { adminUp: true } },
    deviceConfigs: {
      pc1: { gateway: `${netA}.1` },
      srv1: { gateway: `${netB}.1` },
    },
  };

  return {
    id: `endless-w2-${seed}`,
    worldId: 'world-2',
    order: 99,
    endless: true,
    seed,
    title: `Storingdienst #${seed}`,
    ccnaRef: 'CCNA 1 · 10.3.4 / 10.4.3 / 13.3.1',
    maxMistakes: 3,
    missionGoal: `Activeer R1:Gi0/0 en lijn beide Default Gateways uit (${netA}.1 en ${netB}.1).`,
    scenario: `Na een nachtelijke storing ligt het verkeer tussen ${netA}.0/24 en ${netB}.0/24 stil. Schakel de router-interface in en herstel beide gateways zodat R1 weer pakketten routeert.`,
    completionEffect: `De verbinding tussen ${netA}.0/24 en ${netB}.0/24 is hersteld, zodat PC-LAN1 weer direct data uitwisselt met SRV-LAN2.`,
    unlockedControls: ['portPower', 'ip'],
    availableCables: ['straight'],
    devices,
    initialState: {
      cables: [
        { id: 'c1', from: 'pc1:Fa0', to: 'sw1:Fa0/1', type: 'straight', locked: true },
        { id: 'c2', from: 'sw1:Gi0/1', to: 'r1:Gi0/0', type: 'straight', locked: true },
        { id: 'c3', from: 'r1:Gi0/1', to: 'sw2:Gi0/1', type: 'straight', locked: true },
        { id: 'c4', from: 'sw2:Fa0/1', to: 'srv1:Fa0', type: 'straight', locked: true },
      ],
    },
    objectives: [
      { type: 'ping_succeeds', from: 'pc1', to: 'srv1', label: 'PC-LAN1 kan SRV-LAN2 over R1 pingen' },
    ],
    starRules: {
      oneStarMaxMistakes: 2,
      twoStarsMaxMistakes: 1,
      threeStars: { maxMistakes: 0 },
    },
    hints: [
      'Controleer of beide Gigabit-interfaces op router R1 ingeschakeld zijn (no shutdown).',
      `Elke host moet het router-IP uit zijn eigen subnet als Default Gateway gebruiken (${netA}.1 en ${netB}.1).`,
    ],
    referenceSolution,
  };
}

function generateWorld3Ticket(rng, seed) {
  const thirdOctet = rng.int(10, 220);
  const baseCidr = `192.168.${thirdOctet}.0/24`;
  const names = rng.pick(DEPT_NAMES);

  // Geldige combinaties die altijd ruim in een /24 passen met duidelijke VLSM-stappen
  const templates = [
    [
      { hosts: rng.int(35, 58) }, // /26 (62)
      { hosts: rng.int(18, 28) }, // /27 (30)
      { hosts: rng.int(7, 13) }, // /28 (14)
    ],
    [
      { hosts: rng.int(65, 110) }, // /25 (126)
      { hosts: rng.int(18, 28) }, // /27 (30)
      { hosts: rng.int(4, 6) }, // /29 (6)
    ],
    [
      { hosts: rng.int(35, 60) }, // /26 (62)
      { hosts: rng.int(35, 55) }, // /26 (62)
      { hosts: rng.int(8, 14) }, // /28 (14)
    ],
  ];

  const chosen = rng.pick(templates);
  const colors = ['#2b6cb0', '#0f766e', '#d97706'];
  const slots = chosen.map((c, idx) => ({
    id: `lan${idx + 1}`,
    label: names[idx],
    neededHosts: c.hosts,
    color: colors[idx],
  }));

  const optimal = allocateVlsm(baseCidr, slots);
  const baseParsed = parseCidr(baseCidr);
  const gw1 = intToIp((baseParsed.networkInt + optimal.lan1.offset + 1) >>> 0);
  const gw2 = intToIp((baseParsed.networkInt + optimal.lan2.offset + 1) >>> 0);

  const devices = [
    {
      id: 'pc1',
      type: 'pc',
      label: `PC-${names[0]}`,
      x: 16,
      y: 35,
      autoMdix: true,
      subnetSlot: 'lan1',
      hostOffset: 2,
      gateway: 'slot:lan1:1',
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'sw1',
      type: 'switch',
      label: 'SW1',
      x: 34,
      y: 62,
      autoMdix: true,
      ports: [
        { name: 'Fa0/1', media: 'copper', adminUp: true },
        { name: 'Gi0/1', media: 'copper', adminUp: true },
      ],
    },
    {
      id: 'r1',
      type: 'router',
      label: 'R1',
      x: 52,
      y: 28,
      autoMdix: true,
      ports: [
        { name: 'Gi0/0', media: 'copper', adminUp: true, subnetSlot: 'lan1', hostOffset: 1 },
        { name: 'Gi0/1', media: 'copper', adminUp: true, subnetSlot: 'lan2', hostOffset: 1 },
      ],
    },
    {
      id: 'sw2',
      type: 'switch',
      label: 'SW2',
      x: 70,
      y: 62,
      autoMdix: true,
      ports: [
        { name: 'Gi0/1', media: 'copper', adminUp: true },
        { name: 'Fa0/1', media: 'copper', adminUp: true },
      ],
    },
    {
      id: 'pc2',
      type: 'pc',
      label: `PC-${names[1]}`,
      x: 86,
      y: 35,
      autoMdix: true,
      subnetSlot: 'lan2',
      hostOffset: 2,
      gateway: 'slot:lan2:1',
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
  ];

  return {
    id: `endless-w3-${seed}`,
    worldId: 'world-3',
    order: 99,
    endless: true,
    seed,
    title: `VLSM-plan #${seed}`,
    ccnaRef: 'CCNA 1 · 11.9.3 / 11.10.1',
    maxMistakes: 3,
    missionGoal: `Verdeel ${baseCidr} met VLSM voor ${names[0]}, ${names[1]} en ${names[2]} zonder overlap.`,
    scenario: `De afdelingen ${slots.map((s) => `${s.label} (${s.neededHosts}h)`).join(', ')} delen één adresblok over R1. Snijd van groot naar klein zonder adresverspilling.`,
    completionEffect: `Het adresblok ${baseCidr} is scherp en zonder overlap verdeeld, waardoor ${names[0]}, ${names[1]} en ${names[2]} foutloos over R1 communiceren.`,
    unlockedControls: ['subnet'],
    availableCables: [],
    vlsmSpec: { baseCidr, slots },
    devices,
    initialState: {
      cables: [
        { id: 'c1', from: 'pc1:Fa0', to: 'sw1:Fa0/1', type: 'straight', locked: true },
        { id: 'c2', from: 'sw1:Gi0/1', to: 'r1:Gi0/0', type: 'straight', locked: true },
        { id: 'c3', from: 'r1:Gi0/1', to: 'sw2:Gi0/1', type: 'straight', locked: true },
        { id: 'c4', from: 'sw2:Fa0/1', to: 'pc2:Fa0', type: 'straight', locked: true },
      ],
      subnetBlocks: {},
    },
    objectives: [
      { type: 'vlsm_valid', label: 'Alle VLSM-blokken passen zonder overlap in het basisblok' },
      { type: 'ping_succeeds', from: 'pc1', to: 'pc2', label: `PC-${names[0]} bereikt PC-${names[1]} via R1` },
    ],
    starRules: {
      oneStarMaxMistakes: 2,
      twoStarsMaxMistakes: 1,
      threeStars: { maxMistakes: 0, optimalVlsm: true },
    },
    hints: [
      'Begin altijd met het grootste subnet vooraan in het blok en snijd daarna kleiner (groot naar klein).',
      `Voorbeeld optimale start: ${names[0]} op ${optimal.lan1.cidr} (GW ${gw1}) en ${names[1]} op ${optimal.lan2.cidr} (GW ${gw2}).`,
    ],
    referenceSolution: {
      subnetBlocks: {
        lan1: { offset: optimal.lan1.offset, prefix: optimal.lan1.prefix },
        lan2: { offset: optimal.lan2.offset, prefix: optimal.lan2.prefix },
        lan3: { offset: optimal.lan3.offset, prefix: optimal.lan3.prefix },
      },
    },
  };
}

function generateWorld4Ticket(rng, seed) {
  const names = rng.pick(DEPT_NAMES);
  const vlanA = rng.pick([10, 12, 15]);
  const vlanB = rng.pick([20, 25, 30]);
  const nativeVlan = rng.pick([88, 99]);

  const devices = [
    {
      id: 'pcA1',
      type: 'pc',
      label: `${names[0]}-1`,
      x: 14,
      y: 20,
      autoMdix: true,
      ip: `10.10.${vlanA}.11/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'pcB1',
      type: 'pc',
      label: `${names[1]}-1`,
      x: 14,
      y: 79,
      autoMdix: true,
      ip: `10.10.${vlanB}.11/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'sw1',
      type: 'switch',
      label: 'SW1',
      x: 38,
      y: 49,
      autoMdix: true,
      ports: [
        { name: 'Fa0/1', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1 },
        { name: 'Fa0/2', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1 },
        { name: 'Gi0/1', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: [1] },
      ],
    },
    {
      id: 'sw2',
      type: 'switch',
      label: 'SW2',
      x: 64,
      y: 49,
      autoMdix: true,
      ports: [
        { name: 'Gi0/1', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1, nativeVlan: 1, allowedVlans: [1] },
        { name: 'Fa0/1', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1 },
        { name: 'Fa0/2', media: 'copper', adminUp: true, mode: 'access', accessVlan: 1 },
      ],
    },
    {
      id: 'pcA2',
      type: 'pc',
      label: `${names[0]}-2`,
      x: 86,
      y: 20,
      autoMdix: true,
      ip: `10.10.${vlanA}.12/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
    {
      id: 'pcB2',
      type: 'pc',
      label: `${names[1]}-2`,
      x: 86,
      y: 79,
      autoMdix: true,
      ip: `10.10.${vlanB}.12/24`,
      ipLocked: true,
      gatewayLocked: true,
      ports: [{ name: 'Fa0', media: 'copper', adminUp: true }],
    },
  ];

  const allowed = [vlanA, vlanB, nativeVlan].sort((a, b) => a - b);

  return {
    id: `endless-w4-${seed}`,
    worldId: 'world-4',
    order: 99,
    endless: true,
    seed,
    title: `Switch-ticket #${seed}`,
    ccnaRef: 'CCNA 2 · 3.3.12 / 3.4.5 / 3.4.6',
    maxMistakes: 3,
    missionGoal: `Wijs VLAN ${vlanA} (${names[0]}) & VLAN ${vlanB} (${names[1]}) toe en zet Gi0/1 op Trunk (Native ${nativeVlan}).`,
    scenario: `${names[0]} en ${names[1]} zitten verdeeld over SW1 en SW2. Scheid de access-poorten en filter de 802.1Q-trunk op exact VLAN ${allowed.join(', ')}.`,
    completionEffect: `${names[0]} (VLAN ${vlanA}) en ${names[1]} (VLAN ${vlanB}) communiceren nu gescheiden en veilig over de 802.1Q-trunk tussen SW1 en SW2.`,
    unlockedControls: ['vlan', 'trunk'],
    availableCables: [],
    vlans: [
      { id: vlanA, name: names[0], color: '#2b6cb0' },
      { id: vlanB, name: names[1], color: '#d97706' },
      { id: nativeVlan, name: 'Native', color: '#475569' },
    ],
    devices,
    initialState: {
      cables: [
        { id: 'c1', from: 'pcA1:Fa0', to: 'sw1:Fa0/1', type: 'straight', locked: true },
        { id: 'c2', from: 'pcB1:Fa0', to: 'sw1:Fa0/2', type: 'straight', locked: true },
        { id: 'c3', from: 'sw1:Gi0/1', to: 'sw2:Gi0/1', type: 'crossover', locked: true },
        { id: 'c4', from: 'sw2:Fa0/1', to: 'pcA2:Fa0', type: 'straight', locked: true },
        { id: 'c5', from: 'sw2:Fa0/2', to: 'pcB2:Fa0', type: 'straight', locked: true },
      ],
    },
    objectives: [
      { type: 'ping_succeeds', from: 'pcA1', to: 'pcA2', label: `${names[0]}-1 bereikt ${names[0]}-2 (VLAN ${vlanA})` },
      { type: 'ping_succeeds', from: 'pcB1', to: 'pcB2', label: `${names[1]}-1 bereikt ${names[1]}-2 (VLAN ${vlanB})` },
      { type: 'native_vlan_match', devices: ['sw1', 'sw2'], vlan: nativeVlan, label: `Trunk gebruikt Native VLAN ${nativeVlan}` },
    ],
    starRules: {
      oneStarMaxMistakes: 2,
      twoStarsMaxMistakes: 1,
      threeStars: {
        maxMistakes: 0,
        strictAllowedVlans: true,
        expectedTrunkVlans: allowed,
      },
    },
    hints: [
      `Wijs Fa0/1 op beide switches toe aan VLAN ${vlanA} en Fa0/2 aan VLAN ${vlanB}.`,
      `Stel Gi0/1 aan beide kanten in als Trunk met Native VLAN ${nativeVlan} en Allowed VLANs: ${allowed.join(', ')}.`,
    ],
    referenceSolution: {
      portConfigs: {
        'sw1:Fa0/1': { mode: 'access', accessVlan: vlanA },
        'sw1:Fa0/2': { mode: 'access', accessVlan: vlanB },
        'sw2:Fa0/1': { mode: 'access', accessVlan: vlanA },
        'sw2:Fa0/2': { mode: 'access', accessVlan: vlanB },
        'sw1:Gi0/1': { mode: 'trunk', nativeVlan, allowedVlans: allowed },
        'sw2:Gi0/1': { mode: 'trunk', nativeVlan, allowedVlans: allowed },
      },
    },
  };
}

export function generateEndlessLevel(worldId, seed = 1001, rngFactory = createRng) {
  const rng = rngFactory(`${worldId}:${seed}`);
  switch (worldId) {
    case 'world-1':
      return generateWorld1Ticket(rng, seed);
    case 'world-2':
      return generateWorld2Ticket(rng, seed);
    case 'world-3':
      return generateWorld3Ticket(rng, seed);
    case 'world-4':
      return generateWorld4Ticket(rng, seed);
    default:
      throw new Error(`Onbekende wereld voor eindeloze generator: "${worldId}"`);
  }
}
