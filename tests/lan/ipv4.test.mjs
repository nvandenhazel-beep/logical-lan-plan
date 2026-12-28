import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateVlsm,
  blockSizeForPrefix,
  intToIp,
  ipToInt,
  isAligned,
  isIpInSubnet,
  isSubnetInside,
  isValidIp,
  maskToPrefix,
  minPrefixForHosts,
  parseCidr,
  prefixToMask,
  sameSubnet,
  subnetsOverlap,
  usableHostsForPrefix,
} from '../../js/engine/lan/ipv4.js';

test('IPv4 validatie en conversie', () => {
  assert.equal(isValidIp('192.168.10.1'), true);
  assert.equal(isValidIp('0.0.0.0'), true);
  assert.equal(isValidIp('255.255.255.255'), true);
  assert.equal(isValidIp('192.168.10.256'), false);
  assert.equal(isValidIp('192.168.10'), false);
  assert.equal(intToIp(ipToInt('10.20.30.40')), '10.20.30.40');
});

test('CIDR, subnetmaskers en blokgroottes /24 t/m /30', () => {
  assert.equal(prefixToMask(24), '255.255.255.0');
  assert.equal(prefixToMask(26), '255.255.255.192');
  assert.equal(prefixToMask(30), '255.255.255.252');
  assert.equal(maskToPrefix('255.255.255.224'), 27);
  assert.equal(blockSizeForPrefix(26), 64);
  assert.equal(usableHostsForPrefix(26), 62);
  assert.equal(usableHostsForPrefix(30), 2);
  assert.equal(minPrefixForHosts(2), 30);
  assert.equal(minPrefixForHosts(10), 28);
  assert.equal(minPrefixForHosts(25), 27);
  assert.equal(minPrefixForHosts(50), 26);
  assert.equal(minPrefixForHosts(100), 25);
});

test('parseCidr, alignment, containment en overlap', () => {
  const subA = parseCidr('192.168.10.65/26');
  assert.equal(subA.network, '192.168.10.64');
  assert.equal(subA.broadcast, '192.168.10.127');
  assert.equal(subA.firstHost, '192.168.10.65');
  assert.equal(subA.lastHost, '192.168.10.126');

  assert.equal(sameSubnet('192.168.10.65/26', '192.168.10.120/26'), true);
  assert.equal(sameSubnet('192.168.10.65/26', '192.168.10.129/26'), false);
  assert.equal(isIpInSubnet('192.168.10.64', '192.168.10.64/26', { requireUsableHost: true }), false);
  assert.equal(isIpInSubnet('192.168.10.65', '192.168.10.64/26', { requireUsableHost: true }), true);
  assert.equal(isAligned(ipToInt('192.168.10.64'), 26), true);
  assert.equal(isAligned(ipToInt('192.168.10.32'), 26), false);
  assert.equal(isSubnetInside('192.168.10.64/26', '192.168.10.0/24'), true);
  assert.equal(subnetsOverlap('192.168.10.0/26', '192.168.10.32/27'), true);
  assert.equal(subnetsOverlap('192.168.10.0/26', '192.168.10.64/27'), false);
});

test('allocateVlsm verdeelt groot naar klein zonder overlap', () => {
  const alloc = allocateVlsm('192.168.30.0/24', [
    { id: 'beheer', neededHosts: 10 },
    { id: 'staf', neededHosts: 50 },
    { id: 'peloton', neededHosts: 22 },
  ]);
  assert.equal(alloc.staf.cidr, '192.168.30.0/26');
  assert.equal(alloc.peloton.cidr, '192.168.30.64/27');
  assert.equal(alloc.beheer.cidr, '192.168.30.96/28');
});
