export function skillRow({ name, level, interest, evidence, unlocked, next }) {
  const row = document.createElement('p');
  row.className = 'goal';
  const title = document.createElement('strong');
  title.textContent = name;
  row.append(title);

  function line(text) {
    const detail = document.createElement('span');
    detail.className = 'reason';
    detail.textContent = text;
    row.append(document.createElement('br'), detail);
  }

  line(level ? 'Earned rank · ' + level : 'No rank earned yet');
  line(interest ? 'Recent interest · ' + interest : 'No recent interest');
  if (evidence) line(evidence);
  if (unlocked?.length) line('Unlocked · ' + unlocked.join(', '));
  if (next?.length) line('Next · ' + next.join(', '));
  return row;
}
