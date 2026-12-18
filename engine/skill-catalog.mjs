// Data only. Node ids are local to the skill and stable across saves.
// A node can have several parents and several children. See docs/skills.md.
export const skillDefinitions = [
  {
    id: 'pipe', name: 'Pipe playing', pastime: 'pipe', legacyCounter: 'pipe',
    nodes: [
      { id: 'tune', name: 'Play a whole tune', rank: 'Hobbyist', needs: { practice: 5 },
        achievement: { text: 'got through {tune} on the pipe from end to end without a wrong note.',
          pride: 'getting a whole tune out of the pipe', hours: 10, notable: 3 },
        activity: {
          audience: 'friend', warmth: 35, label: 'Offer a pipe tune', doing: 'Playing a tune for', join: 'Listening to',
          evidence: ['tune shared', 'tunes shared'],
          pose: 'music', guestPose: 'listen', minutes: 36, round: 8, hours: [9, 21],
        } },
      { id: 'dance', name: 'Lead a dance', rank: 'Skilled', after: ['tune'], needs: { practice: 11 },
        achievement: { text: 'can now play the pipe well enough to dance to. It took {practice} sittings.',
          pride: 'playing well enough to be asked for more', hours: 20, notable: 5, news: 'can play the pipe well enough to dance to' },
        activity: {
          audience: 'nearby', place: 'green', label: 'Lead a dance on the green', doing: 'Playing for a dance on the green', join: 'Dancing to',
          evidence: ['dance with guests', 'dances with guests'],
          pose: 'music', guestPose: 'dance', minutes: 55, round: 12, hours: [10, 20], fair: true, reach: 12,
        } },
      { id: 'master', name: 'Master the pipe', rank: 'Mastered', after: ['dance'], needs: { dance: 3 } },
    ],
  },
];
