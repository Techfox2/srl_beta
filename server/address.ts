/** Where somebody comes from, for everything that is counted per address. */

/**
 * The address as one household. In IPv6 every house has a whole block of addresses, and whoever wants to could come with another one each time. So only the half
 * that names the house is kept. An IPv4 address that arrives dressed as IPv6 is undressed.
 */
export function house(ip: string): string {
  const q = ip.trim().toLowerCase(), v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(q)?.[1]; if (v4 || !q.includes(":")) return v4 ?? q;
  const [a, b] = q.replace(/%.*$/, "").split("::").map((x) => (x ? x.split(":") : [])) as [string[], string[] | undefined], all = b ? [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::`;
}
/** On this machine or in the same network: friends at home, or a proxy that was not told to say who is behind it. One address can be everybody there, so nobody is counted by it. */
export const near = (home: string): boolean => /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)\.|^0:0:0:0::$|^f[cd]..:|^fe[89ab].:/.test(home) || !/[.:]/.test(home);
