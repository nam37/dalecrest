// Suggestions for the operator. Nothing here changes an existing save until
// the selected definitions pass rehearsal and are published as one revision.
// Keep these IDs stable: residents keep evidence even across catalog restores.
function practice(place, pose, minutes, hours, fair = false) {
  return { place, pose, minutes, hours, fair };
}

function gathering(place, pose, guestPose, label, doing, join, evidence, options = {}) {
  return { audience: 'nearby', place, reach: 11, pose, guestPose, label, doing, join, evidence,
    hours: [9, 19], minutes: 35, round: 9, fair: place !== 'hall', ...options };
}

function show(pose, label, doing, evidence) {
  return { audience: 'friend', warmth: 30, pose, guestPose: 'watch', label, doing, join: 'Watching',
    hours: [8, 20], minutes: 28, round: 7, evidence };
}

// Sharing is a side branch. Even a shy resident can master a craft.
// A threshold refers to completed sessions, never to menu appearances.
function tree(group, id, name, description, {
  first, hand, master, achievement, pride, routine, pieces, sharing, shared,
}) {
  const nodes = [
    { id: 'begin', name: first[1], rank: 'Hobbyist', needs: { practice: first[0] } },
    { id: 'hand', name: hand[1], rank: 'Skilled', after: ['begin'],
      needs: { practice: hand[0], ...(pieces && { finished: pieces[0] }) },
      achievement: { text: achievement, pride, hours: 10, notable: 3 },
      ...(sharing && { activity: sharing }) },
    { id: 'master', name: master[1], rank: 'Mastered', after: ['hand'],
      needs: { practice: master[0], ...(pieces && { finished: pieces[1] }) },
      achievement: { text: 'has mastered ' + name.toLowerCase() + ' after {practice} practice sessions.',
        pride: 'mastering ' + name.toLowerCase(), hours: 20, notable: 4 } },
  ];
  if (sharing) nodes.push({ id: 'shared', name: shared, after: ['hand'], needs: { hand: 2 } });
  return { group, description, definition: { id, name, pastime: id, ...(routine && { practice: routine }), nodes } };
}

export const skillLibrary = [
  tree('Wood, wool & willow', 'whittle', 'Woodcarving', 'Learn to turn the knife as the grain changes. Finished carvings count alongside practice.', {
    first: [2, 'Follow the grain'], hand: [5, 'Shape a clean curve'], master: [16, 'Cut fine detail across the grain'], pieces: [1, 3],
    achievement: 'can turn a corner with the knife without lifting a splinter.', pride: 'a smooth curve under the thumb',
    sharing: show('carve', 'Show a curved cut', 'Showing a curved cut to', ['carving shown', 'carvings shown']),
    shared: 'Pass on the curved cut',
  }),
  tree('Wood, wool & willow', 'stitch', 'Needlework', 'Work towards a neat seam on both sides. The higher ranks require finished pieces.', {
    first: [2, 'Set an even stitch'], hand: [5, 'Turn a neat hem'], master: [15, 'Hide the ends of a seam'], pieces: [1, 3],
    achievement: 'turned the work over and found the stitches nearly as neat on the back.', pride: 'a hem worth turning over',
    sharing: show('weave', 'Show a hemming stitch', 'Showing a hemming stitch to', ['hem shown', 'hems shown']),
    shared: 'Pass on a hemming stitch',
  }),
  tree('Wood, wool & willow', 'custom-spinning', 'Drop-spindle spinning', 'Draw a little wool at a time and keep the spindle turning without a break.', {
    routine: practice('home', 'weave', 25, [7, 20]),
    first: [2, 'Catch the twist'], hand: [6, 'Draw an even thread'], master: [17, 'Ply two fine threads together'],
    achievement: 'kept the spindle turning to the floor without a single break in the thread.', pride: 'spinning a long unbroken thread',
    sharing: gathering('hall', 'weave', 'weave', 'Start a spinning circle in the hall', 'Spinning wool in the hall',
      'Joining in with', ['spinning circle', 'spinning circles']),
    shared: 'Gather a spinning circle twice',
  }),
  tree('Wood, wool & willow', 'custom-tablets', 'Tablet weaving', 'Turn pierced tablets to work a narrow patterned band at home.', {
    routine: practice('home', 'weave', 35, [8, 19]),
    first: [3, 'Set the warp'], hand: [7, 'Turn a chevron'], master: [19, 'Reverse a pattern without a break'],
    achievement: 'turned the tablets back at just the right place and saw a row of chevrons emerge.', pride: 'getting the chevrons to meet',
  }),
  tree('Wood, wool & willow', 'custom-basketry', 'Willow basketry', 'Practise weaving pliant rods into a base, upright sides and a tucked rim.', {
    routine: practice('home', 'weave', 35, [8, 19]),
    first: [2, 'Cross the rods'], hand: [6, 'Raise the stakes evenly'], master: [16, 'Turn a close rim'],
    achievement: 'found the trick of bringing all the willow uprights round to the same height.', pride: 'an even line of willow stakes',
    sharing: show('weave', 'Show a willow weave', 'Showing a willow weave to', ['weave shown', 'weaves shown']),
    shared: 'Pass on the willow weave',
  }),
  tree('Hearth & workshop', 'custom-clay', 'Clay modelling', 'Build up the walls of a little pot by hand and smooth the joins before the clay dries.', {
    routine: practice('home', 'carve', 30, [8, 18]),
    first: [2, 'Pinch a hollow'], hand: [6, 'Join the coils'], master: [17, 'Draw up a slender neck'],
    achievement: 'smoothed two coils of clay together so well the join could hardly be felt.', pride: 'an invisible join in wet clay',
  }),
  tree('Hearth & workshop', 'custom-netting', 'Net making', 'Work a netting needle around a gauge and learn to replace a broken mesh.', {
    routine: practice('hall', 'weave', 30, [8, 19]),
    first: [2, 'Tie a mesh knot'], hand: [5, 'Keep the mesh even'], master: [15, 'Splice a torn panel'],
    achievement: 'slipped the gauge free to find every opening in the row the same size.', pride: 'a row of even meshes',
    sharing: gathering('hall', 'weave', 'weave', 'Show how to mend a net in the hall', 'Mending practice netting in the hall',
      'Trying a knot at', ['netting lesson', 'netting lessons']),
    shared: 'Share the mesh knot twice',
  }),
  tree('Hearth & workshop', 'custom-tallies', 'Tally cutting', 'Lay out notches for a count, then match the two halves of the split stick.', {
    routine: practice('home', 'carve', 20, [7, 20]),
    first: [2, 'Space the notches'], hand: [5, 'Cut a clear reckoning'], master: [13, 'Match a split tally by touch'],
    achievement: 'split a practice tally cleanly, leaving the same reckoning on both halves.', pride: 'two halves that tell the same tale',
  }),
  tree('Hearth & workshop', 'brew', 'Small-ale brewing', 'Learn the signs of a working brew while tending the existing household ale.', {
    first: [2, 'Know the froth'], hand: [6, 'Read the working ale'], master: [18, 'Judge when to broach a cask'],
    achievement: 'can tell how far a brew has come from the froth round the edge.', pride: 'knowing the signs of a working brew',
  }),
  tree('River, wood & sky', 'explore', 'Wayfinding', 'Remember a turning from both directions. Only a completed exploration walk counts.', {
    first: [2, 'Pick out a landmark'], hand: [5, 'Read the homeward path'], master: [14, 'Hold a route in memory'],
    achievement: 'has taken to looking back at every fork to see how it will look coming home.', pride: 'knowing a path in both directions',
    sharing: show('speak', 'Show a route traced in the dust', 'Tracing a route in the dust for', ['route shared', 'routes shared']),
    shared: 'Share the lay of the land',
  }),
  tree('River, wood & sky', 'ramble', 'Woodland lore', 'Learn the edge of the coppice by its bark, tracks and changing light.', {
    first: [2, 'Read the bark'], hand: [6, 'Recognise a run through the grass'], master: [15, 'Know the trees in every season'],
    achievement: 'can pick out a narrow animal run from the way the grass bends.', pride: 'noticing a track almost hidden in the grass',
  }),
  tree('River, wood & sky', 'angle', 'Angling', 'Study the current for the pleasure of fishing. A quiet outing counts even without a catch.', {
    first: [2, 'Read a ripple'], hand: [5, 'Find the quiet water'], master: [16, 'Set a line at the seam of two currents'],
    achievement: 'can see the little stretch of still water behind a stone before casting.', pride: 'reading the water from the bank',
  }),
  tree('River, wood & sky', 'birds', 'Bird lore', 'Listen beside the river and learn to tell the birds apart by flight and call.', {
    first: [2, 'Listen for a repeated call'], hand: [5, 'Know a bird by its flight'], master: [14, 'Tell the river calls apart'],
    achievement: 'can pick out a kingfisher by its low straight flight over the water.', pride: 'recognising a bird in a flash of movement',
  }),
  tree('River, wood & sky', 'herbs', 'Hedgerow lore', 'Learn the shapes of leaves and the seasons of the hedgerow during existing gathering walks.', {
    first: [2, 'Notice the leaf edge'], hand: [5, 'Recognise the shoots'], master: [13, 'Know the hedgerow before it flowers'],
    achievement: 'recognises familiar plants by the way their young leaves unfold.', pride: 'knowing the small leaves before the flowers come',
  }),
  tree('River, wood & sky', 'stars', 'Star lore', 'Trace the Wain above the green and use its two outer stars to find north.', {
    first: [2, 'Find the Wain'], hand: [5, 'Find the north star'], master: [15, 'Read the turning of the Wain'],
    achievement: 'can follow the two stars at the end of the Wain to the north star.', pride: 'finding north on a clear night',
  }),
  tree('Games & field sports', 'butts', 'Archery', 'Work on balance and a consistent draw at the village butts.', {
    first: [2, 'Set a steady stance'], hand: [6, 'Draw to the same point'], master: [18, 'Loose with a steady hand'],
    achievement: 'has learned to draw the bowstring back to the same spot every time.', pride: 'a steady draw at the butts',
    sharing: gathering('green', 'watch', 'watch', 'Show a bow stance on the green', 'Showing how to stand at the butts',
      'Watching', ['archery lesson', 'archery lessons'], { hours: [8, 17] }),
    shared: 'Pass on a steady stance',
  }),
  tree('Games & field sports', 'play', 'Green games', 'Learn the counting rhymes and chasing games the children play on the green.', {
    first: [2, 'Remember a counting rhyme'], hand: [5, 'Keep a circle game moving'], master: [13, 'Vary the game for a mixed company'],
    achievement: 'has learnt to stretch the counting rhyme just long enough to keep everyone guessing.', pride: 'the last beat of a counting rhyme',
    sharing: gathering('green', 'play', 'play', 'Start a circle game on the green', 'Leading a circle game on the green',
      'Joining', ['circle game', 'circle games'], { minutes: 30, round: 6 }),
    shared: 'Bring a circle together twice',
  }),
  tree('Games & field sports', 'bowls', 'Bowls', 'Learn how much a bowl will run over the uneven ground of the green.', {
    first: [2, 'Bowl a gentle line'], hand: [5, 'Allow for the slope'], master: [14, 'Draw close from either side'],
    achievement: 'has learnt just how far a bowl will turn on the slope of the green.', pride: 'allowing for the fall of the ground',
    sharing: gathering('green', 'bowls', 'bowls', 'Set out a game of bowls', 'Laying out a game of bowls on the green',
      'Joining in with', ['game shared', 'games shared']),
    shared: 'Host two games of bowls',
  }),
  tree('Games & field sports', 'hound', 'Hound training', 'Build a quiet understanding with the dog during its ordinary training sessions.', {
    first: [2, 'Give a clear call'], hand: [5, 'Use one steady gesture'], master: [15, 'Work with the hound in silence'],
    achievement: 'has found a hand signal that is the same every time, even from a distance.', pride: 'being clear with a single gesture',
  }),
  tree('Games & field sports', 'custom-merrills', 'Merrills', 'Plan moves with pebbles on a scratched board. A row of three makes a mill.', {
    routine: practice('hall', 'play', 25, [9, 21]),
    first: [2, 'Make a mill'], hand: [5, 'Spot a mill before it closes'], master: [14, 'Set a double mill'],
    achievement: 'can see the threat of a mill a move before the third stone falls.', pride: 'seeing a mill before it closes',
    sharing: gathering('hall', 'play', 'play', 'Lay out a merrills board in the hall', 'Setting out a game of merrills',
      'Joining in with', ['board shared', 'boards shared'], { hours: [10, 21], minutes: 40, round: 12 }),
    shared: 'Offer the board to company twice',
  }),
  tree('Song & story', 'tales', 'Storytelling', 'Hone an alehouse tale, then invite neighbours to hear it at the hall.', {
    first: [2, 'Remember the opening'], hand: [5, 'Let a silence do the work'], master: [16, 'Braid two tales into one'],
    achievement: 'has learnt where to leave a long pause before the turn of a tale.', pride: 'knowing when to fall silent in a story',
    sharing: gathering('hall', 'speak', 'listen', 'Tell an evening tale in the hall', 'Telling an evening tale in the hall',
      'Listening to', ['tale heard', 'tales heard'], { hours: [16, 21], minutes: 40, round: 10 }),
    shared: 'Tell two tales to company',
  }),
  tree('Song & story', 'sing', 'Singing', 'Carry a tune at the alehouse and learn to leave room for an answering voice.', {
    first: [2, 'Hold a steady note'], hand: [5, 'Carry a refrain'], master: [16, 'Hold a part through a round'],
    achievement: 'can bring a refrain back to the very note it started on.', pride: 'coming back to the first note true',
    sharing: gathering('hall', 'music', 'music', 'Lead a round in the hall', 'Leading a round in the hall',
      'Joining in with', ['round sung together', 'rounds sung together'], { hours: [15, 21], minutes: 32, round: 8 }),
    shared: 'Bring other voices into a round',
  }),
];
