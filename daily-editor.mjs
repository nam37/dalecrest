export const terraModel = 'gpt-6.1-terra';
const sonnetModel = 'claude-sonnet-5-5';
const outputLimit = 16384;
const tokenCount = n => Number.isSafeInteger(n) && n >= 0;

// Standard API list prices in USD per million tokens. Store the estimate with
// the attempt so later price changes do not reprice archived editions.
export function dailyUsage(provider, model, usage) {
  if (!tokenCount(usage?.input_tokens) || !tokenCount(usage.output_tokens)) return null;
  const openai = provider === 'openai';
  const read = (openai ? usage.input_tokens_details?.cached_tokens : usage.cache_read_input_tokens) ?? 0;
  const write = (openai ? usage.input_tokens_details?.cache_write_tokens : usage.cache_creation_input_tokens) ?? 0;
  const longWrite = openai ? 0 : usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  if (![read, write, longWrite].every(tokenCount) || longWrite > write) return null;
  // OpenAI includes cache hits and writes in input_tokens. Anthropic reports them separately.
  const input = openai ? usage.input_tokens : usage.input_tokens + read + write;
  const output = usage.output_tokens, ordinary = input - read - write;
  if (ordinary < 0) return null;
  let usd = null;
  if (model === terraModel && openai) {
    const long = input > 272000;
    usd = ((ordinary + read * 0.05 + write * 1.25) * (long ? 2 : 1) + output * (long ? 7.5 : 5)) / 1e6;
  } else if (model === sonnetModel && !openai) {
    usd = (ordinary * 2 + read * 0.10 + (write - longWrite) * 2.5 + longWrite * 4 + output * 10) / 1e6;
  }
  return { input, output, read, write, usd };
}

export async function requestDailyCopy({ provider, model, key, request, recordUsage, instructions, input, schema }) {
  const openai = provider === 'openai';
  const body = openai
    ? { model, instructions, input, max_output_tokens: outputLimit, store: false, service_tier: 'default',
      text: { format: { type: 'json_schema', name: 'daily_edition', strict: true, schema } } }
    : { model, system: instructions, max_tokens: outputLimit, messages: [{ role: 'user', content: input }],
      output_config: { format: { type: 'json_schema', schema } } };
  const auth = openai ? { Authorization: 'Bearer ' + key } : { 'anthropic-version': '2023-06-01', 'x-api-key': key };
  const response = await request(openai ? 'https://api.openai.com/v1/responses' : 'https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(180000), headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Daily editor HTTP ' + response.status);
  const result = await response.json();
  const usage = dailyUsage(provider, model, result.usage);
  if (usage) await recordUsage?.(usage);
  const status = openai ? result.status : result.stop_reason;
  if (status !== (openai ? 'completed' : 'end_turn')) throw new Error(`Daily editor did not finish the edition (${status})`);
  const copy = openai
    ? result.output?.filter(item => item.type === 'message' && item.role === 'assistant')
      .flatMap(item => item.content).filter(block => block.type === 'output_text').map(block => block.text).join('')
    : result.content?.find(block => block.type === 'text')?.text;
  if (!copy) throw new Error('Daily editor returned no edition text');
  return JSON.parse(copy);
}
