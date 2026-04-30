import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

const NEWS_CATEGORIES = [
  { key: 'india_politics', label: 'Indian politics', query: 'India politics government parliament' },
  { key: 'economy_trade', label: 'Economy and trade', query: 'India economy trade GDP markets' },
  { key: 'international', label: 'International relations', query: 'India foreign policy diplomacy' },
  { key: 'global', label: 'Global affairs', query: 'world news geopolitics' },
];

async function fetchHeadlines(query) {
  if (!process.env.NEWSAPI_KEY) return [];
  const url = new URL('https://newsapi.org/v2/everything');
  url.searchParams.set('q', query);
  url.searchParams.set('language', 'en');
  url.searchParams.set('sortBy', 'publishedAt');
  url.searchParams.set('pageSize', '5');
  url.searchParams.set('from', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

  const res = await fetch(url, { headers: { 'X-Api-Key': process.env.NEWSAPI_KEY } });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.articles || []).map((a) => ({
    title: a.title,
    description: a.description,
    url: a.url,
    source: a.source?.name,
  }));
}

export async function buildBriefing() {
  const fetched = await Promise.all(
    NEWS_CATEGORIES.map(async (cat) => ({
      ...cat,
      articles: await fetchHeadlines(cat.query),
    })),
  );

  const rawContext = fetched
    .map(
      (cat) =>
        `## ${cat.label}\n` +
        cat.articles
          .map((a, i) => `${i + 1}. ${a.title}\n   ${a.description || ''}\n   ${a.url}`)
          .join('\n'),
    )
    .join('\n\n');

  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  const response = await anthropic.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 4000,
    system: `You build daily news briefings for a political strategist in India who is also practicing spoken English. Today is ${today}.`,
    messages: [
      {
        role: 'user',
        content: `Here are headlines from the last 24 hours:\n\n${rawContext}\n\nBuild a structured briefing covering exactly four stories — one per category in this order: Indian politics, Economy and trade, International relations, Global affairs. For each story:
- Pick the single most consequential angle for someone working in political strategy and governance.
- Write a 60–90 word brief in conversational spoken English (read aloud, not formal prose).
- Suggest one open-ended discussion question to spark a back-and-forth.
- Pick 2 useful vocabulary words from the topic with one-line meanings.

Return JSON only, matching this shape:
{
  "stories": [
    {
      "category": "Indian politics",
      "headline": "...",
      "summary": "...",
      "discussion_question": "...",
      "vocabulary": [{ "word": "...", "meaning": "..." }],
      "source_url": "..."
    }
  ]
}`,
      },
    ],
  });

  const text = response.content.find((b) => b.type === 'text')?.text || '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Briefing model did not return JSON');
  return JSON.parse(jsonMatch[0]);
}
