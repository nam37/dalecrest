// Standard USD per million tokens. Dalecrest uses automatic short-lived
// caching. OpenAI counts cached tokens inside input, Anthropic separately.
// https://developers.openai.com/api/docs/pricing
// https://platform.claude.com/docs/en/about-claude/pricing
const rates = {
  openai: {
    'gpt-6-luna': [0.10, 0.50, 0.01],
    'gpt-6.1-terra': [1, 5, 0.05],
  },
  anthropic: {
    'claude-haiku-5-5': [0.10, 0.50, 0.01],
    'claude-sonnet-5-5': [2, 10, 0.10],
    'claude-opus-5-5': [4, 20, 0.20],
  },
};

const tokenCount = n => Number.isSafeInteger(n) && n >= 0;

// Keep the estimated price with each reply so a later price change won't
// reprice old calls. Missing usage and unknown prices are distinct from zero.
export function modelUsage(provider, model, usage) {
  if (!tokenCount(usage?.input_tokens) || !tokenCount(usage.output_tokens)) return null;
  const openai = provider === 'openai';
  const read = (openai ? usage.input_tokens_details?.cached_tokens : usage.cache_read_input_tokens) ?? 0;
  const write = (openai ? usage.input_tokens_details?.cache_write_tokens : usage.cache_creation_input_tokens) ?? 0;
  const longWrite = openai ? 0 : usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  if (![read, write, longWrite].every(tokenCount) || longWrite > write) return null;
  const input = openai ? usage.input_tokens : usage.input_tokens + read + write;
  const output = usage.output_tokens, ordinary = input - read - write;
  if (ordinary < 0 || !tokenCount(input + output)) return null;
  const rate = rates[provider]?.[model];
  let usd = null;
  if (Array.isArray(rate)) {
    let [prompt, answer, hit] = rate;
    if (openai && input > 272000) {
      prompt *= 2;
      answer *= 1.5;
      hit *= 2;
    } else if (model === 'claude-haiku-5-5' && input > 100000) {
      prompt *= 5;
      answer *= 5;
      hit *= 5;
    }
    usd = ((ordinary + (write - longWrite) * 1.25 + longWrite * 2) * prompt + read * hit + output * answer) / 1e6;
  }
  return { input, output, read, write, usd };
}
