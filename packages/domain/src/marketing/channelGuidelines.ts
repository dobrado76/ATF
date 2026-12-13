export type ChannelGuideline = {
  channel: string;
  audience: string;
  voice: string;
  lengthHint: string;
  avoid: string[];
};

export const CHANNEL_GUIDELINES: readonly ChannelGuideline[] = [
  {
    channel: 'linkedin',
    audience: 'Professional readers who want a clear contribution.',
    voice: 'State the contribution first. Keep the language accessible. Link the original work.',
    lengthHint: 'One short paragraph plus a link.',
    avoid: ['Personal anecdotes that are not in the source', 'Hashtag stuffing'],
  },
  {
    channel: 'bluesky',
    audience: 'Research and technical communities.',
    voice: 'Concise and conversational. One claim, then the permalink.',
    lengthHint: 'Stay under 300 characters.',
    avoid: ['Thread-length essays in a single post'],
  },
  {
    channel: 'mastodon',
    audience: 'Technical or scholarly readers.',
    voice: 'Substantive framing. Name the claim and the original venue.',
    lengthHint: 'Stay under 500 characters unless the instance allows more.',
    avoid: ['Engagement bait'],
  },
  {
    channel: 'facebook',
    audience: 'General readers interested in meaningfulness.',
    voice: 'An accessible introduction and a link to the original material.',
    lengthHint: 'A short opener, then the permalink.',
    avoid: ['Invented testimonials'],
  },
  {
    channel: 'instagram',
    audience: 'Visual-first readers.',
    voice: 'Lead with the image when one exists. Caption carries the claim and the link in bio or caption.',
    lengthHint: 'Caption under 2,200 characters.',
    avoid: ['Posts without a public image URL'],
  },
  {
    channel: 'threads',
    audience: 'Short-form readers who will follow a link.',
    voice: 'One sentence claim plus the permalink.',
    lengthHint: 'Stay under 500 characters.',
    avoid: ['Carousel assumptions the API does not support'],
  },
  {
    channel: 'x',
    audience: 'Brief public notes.',
    voice: 'One claim and a link.',
    lengthHint: 'Stay under 280 characters when a paid API is authorized.',
    avoid: ['Paid API calls while the adapter is disabled'],
  },
];

export function guidelineForChannel(channel: string): ChannelGuideline | undefined {
  return CHANNEL_GUIDELINES.find((item) => item.channel === channel);
}

export function applyChannelGuideline(channel: string, body: string, permalink?: string): string {
  const trimmed = body.replace(/\s+/g, ' ').trim();
  if (!trimmed) return permalink ?? '';
  if (permalink && !trimmed.includes(permalink)) return `${trimmed}\n${permalink}`;
  return trimmed;
}
