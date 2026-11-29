// Copy, sources and confidence labels, keyed by world id, one entry per beat. Verified text: scene files never edit it.
// tag: c = Confirmed, s = Supported, m = My read. links: [label, url, short quote under 15 words (optional, one per source)]
// count: animate the big number, e.g. { to: 828, pre: '$', suf: 'B' }. center: true for a centred title card.
export const CONTENT = {
  example: [
    { kicker: 'Place · date', big: null, head: 'One full-sentence claim.', body: 'One or two plain sentences that support it.',
      chip: { tag: 'c', why: 'One line on why this confidence label.', links: [['Source name', 'https://example.org/page', 'short exact quote']] } },
  ],
};
