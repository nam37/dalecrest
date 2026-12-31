import { modelUsage as dailyUsage } from './model-usage.mjs';
export { dailyUsage };
export const terraModel = 'gpt-6.1-terra';
const outputLimit = 16384;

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
