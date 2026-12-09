// A generated hub for the note graph (malachite#253): `n` notes in topics of 8 to 60, each topic a topic note its
// notes link to, notes linked to a neighbour or two in their topic, a few links between topics, and a few notes
// linked to nothing. Seeded, so a size always gives the same hub; the labels have a hub's mix of lengths.
// Used by the jitter test (test/graphMotion.test.ts) and the demo page (demo/graph.html).

export type Hub = {
  ids: string[];
  labels: Map<string, string>;
  links: { source: string; target: string }[];
  /** Each note's topic (-1: linked to nothing). */
  topic: Map<string, number>;
};

const WORDS = (
  "tank level pump valve flow model notes julia identify step response inlet outlet pressure sensor " +
  "control loop tuning pid gain drift filter kalman plot data run log meeting ideas todo review paper " +
  "thermal mixing batch reactor heater"
).split(" ");

/** The same hub for the same `n` and `seed`. */
export function generateHub(n: number, seed = 1): Hub {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const ids = Array.from({ length: n }, (_, i) => `n${i}`);
  const labels = new Map(
    ids.map((id) => [id, Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(WORDS)).join(" ")]),
  );
  const topic = new Map<string, number>(),
    links: Hub["links"] = [],
    topics: string[][] = [];
  const lonely = Math.round(n * 0.03);
  let i = 0;
  while (i < n - lonely) {
    const size = Math.min(n - lonely - i, 8 + Math.floor(rnd() * 53)),
      members = ids.slice(i, i + size);
    topics.push(members);
    for (const id of members) topic.set(id, topics.length - 1);
    const [head, ...rest] = members;
    rest.forEach((id, j) => {
      links.push({ source: id, target: head });
      if (j > 0 && rnd() < 0.6) links.push({ source: id, target: rest[Math.floor(rnd() * j)] });
      if (rnd() < 0.15) links.push({ source: id, target: pick(rest) });
    });
    i += size;
  }
  for (; i < n; i++) topic.set(ids[i], -1);
  // topics linked to a few others (their heads, and now and then one note to another topic's)
  topics.forEach((t, j) => {
    if (j === 0) return;
    links.push({ source: t[0], target: topics[Math.floor(rnd() * j)][0] });
    if (rnd() < 0.5) links.push({ source: pick(t), target: pick(pick(topics.slice(0, j))) });
  });
  return { ids, labels, links: links.filter((l) => l.source !== l.target), topic };
}
