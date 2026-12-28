/**
 * Pure IPv4-, CIDR- en VLSM-rekenmodule voor LAN-PLAN.
 * Geen DOM-afhankelijkheden; volledig deterministisch en testbaar via node --test.
 */

const IP_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isValidIp(ipStr) {
  if (typeof ipStr !== 'string') return false;
  const m = IP_RE.exec(ipStr.trim());
  if (!m) return false;
  for (let i = 1; i <= 4; i++) {
    const oct = Number(m[i]);
    if (!Number.isInteger(oct) || oct < 0 || oct > 255) return false;
  }
  return true;
}

export function ipToInt(ipStr) {
  if (!isValidIp(ipStr)) {
    throw new Error(`Ongeldig IPv4-adres: "${ipStr}"`);
  }
  const parts = ipStr.trim().split('.').map(Number);
  return (
    ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  );
}

export function intToIp(num) {
  const n = num >>> 0;
  return [
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ].join('.');
}

export function prefixToMaskInt(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Ongeldige CIDR-prefix: /${prefix}`);
  }
  if (prefix === 0) return 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function prefixToMask(prefix) {
  return intToIp(prefixToMaskInt(prefix));
}

export function maskToPrefix(maskStr) {
  const maskInt = ipToInt(maskStr);
  let seenZero = false;
  let prefix = 0;
  for (let bit = 31; bit >= 0; bit--) {
    const isOne = ((maskInt >>> bit) & 1) === 1;
    if (isOne) {
      if (seenZero) {
        throw new Error(`Ongeldig subnetmasker (niet aaneengesloten): "${maskStr}"`);
      }
      prefix++;
    } else {
      seenZero = true;
    }
  }
  return prefix;
}

export function blockSizeForPrefix(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Ongeldige prefix: /${prefix}`);
  }
  return 2 ** (32 - prefix);
}

export function usableHostsForPrefix(prefix) {
  if (prefix >= 31) return 0;
  return blockSizeForPrefix(prefix) - 2;
}

export function minPrefixForHosts(hostCount) {
  if (!Number.isInteger(hostCount) || hostCount < 1) {
    throw new Error(`Host-aantal moet >= 1 zijn, kreeg: ${hostCount}`);
  }
  for (let prefix = 30; prefix >= 8; prefix--) {
    if (usableHostsForPrefix(prefix) >= hostCount) {
      return prefix;
    }
  }
  throw new Error(`Geen passende IPv4-prefix voor ${hostCount} hosts`);
}

export function isAligned(networkInt, prefix) {
  const maskInt = prefixToMaskInt(prefix);
  return (((networkInt >>> 0) & maskInt) >>> 0) === (networkInt >>> 0);
}

export function parseCidr(cidrStr) {
  if (typeof cidrStr !== 'string' || !cidrStr.includes('/')) {
    throw new Error(`Ongeldige CIDR-notatie: "${cidrStr}"`);
  }
  const [ipPart, prefixPart] = cidrStr.trim().split('/');
  const prefix = Number(prefixPart);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Ongeldige prefix in CIDR: "${cidrStr}"`);
  }
  const ipInt = ipToInt(ipPart);
  const maskInt = prefixToMaskInt(prefix);
  const networkInt = (ipInt & maskInt) >>> 0;
  const size = blockSizeForPrefix(prefix);
  const broadcastInt = (networkInt + size - 1) >>> 0;
  const usableHosts = usableHostsForPrefix(prefix);
  const firstHostInt = usableHosts > 0 ? (networkInt + 1) >>> 0 : networkInt;
  const lastHostInt = usableHosts > 0 ? (broadcastInt - 1) >>> 0 : broadcastInt;

  return {
    cidr: `${intToIp(ipInt)}/${prefix}`,
    networkCidr: `${intToIp(networkInt)}/${prefix}`,
    ip: intToIp(ipInt),
    ipInt,
    prefix,
    maskInt,
    mask: intToIp(maskInt),
    networkInt,
    network: intToIp(networkInt),
    broadcastInt,
    broadcast: intToIp(broadcastInt),
    size,
    usableHosts,
    firstHostInt,
    firstHost: intToIp(firstHostInt),
    lastHostInt,
    lastHost: intToIp(lastHostInt),
  };
}

export function sameSubnet(cidrA, cidrB) {
  const a = typeof cidrA === 'string' ? parseCidr(cidrA) : cidrA;
  const b = typeof cidrB === 'string' ? parseCidr(cidrB) : cidrB;
  return a.prefix === b.prefix && a.networkInt === b.networkInt;
}

export function isIpInSubnet(ipStr, subnetCidr, { requireUsableHost = true } = {}) {
  if (!isValidIp(ipStr)) return false;
  const sub = typeof subnetCidr === 'string' ? parseCidr(subnetCidr) : subnetCidr;
  const ipInt = ipToInt(ipStr);
  if (ipInt < sub.networkInt || ipInt > sub.broadcastInt) return false;
  if (requireUsableHost && sub.usableHosts > 0) {
    return ipInt !== sub.networkInt && ipInt !== sub.broadcastInt;
  }
  return true;
}

export function isSubnetInside(childCidr, parentCidr) {
  const child = typeof childCidr === 'string' ? parseCidr(childCidr) : childCidr;
  const parent = typeof parentCidr === 'string' ? parseCidr(parentCidr) : parentCidr;
  return (
    child.prefix >= parent.prefix &&
    child.networkInt >= parent.networkInt &&
    child.broadcastInt <= parent.broadcastInt
  );
}

export function subnetsOverlap(cidrA, cidrB) {
  const a = typeof cidrA === 'string' ? parseCidr(cidrA) : cidrA;
  const b = typeof cidrB === 'string' ? parseCidr(cidrB) : cidrB;
  return a.networkInt <= b.broadcastInt && b.networkInt <= a.broadcastInt;
}

/**
 * Berekent een optimale VLSM-verdeling (groot naar klein) binnen baseCidr.
 * @param {string} baseCidr bijv. "192.168.10.0/24"
 * @param {Array<{id: string, neededHosts: number}>} slots
 * @returns {Record<string, {offset: number, prefix: number, cidr: string}>}
 */
export function allocateVlsm(baseCidr, slots) {
  const base = parseCidr(baseCidr);
  const sorted = [...slots].sort((a, b) => b.neededHosts - a.neededHosts);
  let cursor = base.networkInt;
  const result = {};

  for (const slot of sorted) {
    const prefix = minPrefixForHosts(slot.neededHosts);
    const size = blockSizeForPrefix(prefix);
    const rem = cursor % size;
    if (rem !== 0) {
      cursor += size - rem;
    }
    if (cursor + size - 1 > base.broadcastInt) {
      throw new Error(
        `VLSM past niet in ${baseCidr} voor slot "${slot.id}" (${slot.neededHosts} hosts)`
      );
    }
    const offset = cursor - base.networkInt;
    result[slot.id] = {
      offset,
      prefix,
      cidr: `${intToIp(cursor)}/${prefix}`,
    };
    cursor += size;
  }

  return result;
}
