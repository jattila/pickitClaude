/**
 * Mail domains people here actually use, plus real ones that sit one or two
 * letters away from them (mail.com, gmx.net, ...).
 *
 * The second kind is here so it counts as a match and is left alone, rather
 * than being "corrected" into the popular domain it happens to resemble.
 */
const KNOWN_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'freemail.hu',
  'citromail.hu',
  'hotmail.com',
  'outlook.com',
  'outlook.hu',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  't-online.hu',
  'vipmail.hu',
  'indamail.hu',
  'mail.com',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'gmx.at',
  'web.de',
  't-online.de',
  'outlook.de',
  'ymail.com',
  'aol.com',
];

/**
 * Edit distance where swapping two neighbouring letters ("gmial") counts as
 * one mistake, as it is one slip of the finger, not two.
 */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/**
 * The address with its domain corrected, when the domain looks like a slip on
 * a well-known one ("gmaiil.com", "gmial.com", "gmail.co"), otherwise null.
 *
 * Only the domain can be checked: nothing tells a mistyped name ("hrunde")
 * from a real one. A wrong domain is still worth catching, because Firebase
 * accepts the address without complaint and the verification mail then simply
 * never arrives.
 */
export function suggestEmailFix(email: string): string | null {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;

  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  if (KNOWN_DOMAINS.includes(domain)) return null;

  let best: string | null = null;
  let bestDistance = Infinity;
  let tied = false;
  for (const known of KNOWN_DOMAINS) {
    // Short domains (me.com) are only a letter or two from many unrelated
    // ones, so they get less slack.
    const allowed = known.length <= 6 ? 1 : 2;
    const dist = distance(domain, known);
    if (dist > allowed) continue;
    if (dist < bestDistance) {
      best = known;
      bestDistance = dist;
      tied = false;
    } else if (dist === bestDistance) {
      tied = true;
    }
  }
  // Two equally likely corrections: guessing would be wrong half the time.
  if (!best || tied) return null;
  return `${local}@${best}`;
}
