// Runs a preview village with happenings switched on, to watch feelings, incidents, pastimes and the
// rest without touching the village in DATABASE_URL. From the project directory:
//   node --env-file=.env tools/happenings-village.mjs
// Like the preview it runs on local decision rules, spends no model calls and has a database of its own
// (dalecrest_happenings). It listens on port 4177 unless PORT is set.
process.env.PREVIEW_DATABASE ||= 'dalecrest_happenings';
process.env.PORT ||= '4177';
process.env.VILLAGE_HAPPENINGS = '1';
process.env.VILLAGE_INTERESTS ??= '1';
await import('./preview-village.mjs');
