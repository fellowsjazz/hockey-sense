// Off the Puck: starting situations. Drawn with the puck on the +y side (our right, their left), then mirrored half the time.
// Spot = [x, y, vx, vy]. say = per base role [setup line, goal]; a role with no entry (the carrier) is never the player.
// tough = extra [x, y, vx, vy] at full pressure. slide = how far the whole picture may shift up or down the ice.
(function (root) {
  const C = root.Core, SWAP = { C: 'C', LW: 'RW', RW: 'LW', LD: 'RD', RD: 'LD' }, FITS = { C: ['C'], W: ['LW', 'RW'], D: ['LD', 'RD'] };
  const P = [
    { key: 'breakout', name: 'Breakout', side: 'off', limit: 30, slide: 0, puck: 'us:RD',
      line: 'Your D has the puck deep in your own end with a forechecker closing.', goal: 'Give the puck an easy way out.',
      us: { C: [-71, 4, 4, 6], LW: [-57, -20, 0, 4], RW: [-65, 37], LD: [-86, -11], RD: [-92, 15, 0, 4] },
      them: { C: [-77, 21, -10, -3], LW: [-55, 29], RW: [-54, -5], LD: [-29, 26], RD: [-30, -13] },
      tough: { 'them:C': [-5, -2], 'them:LW': [-4, 3], 'them:RW': [-5, 1] },
      say: { C: ['Your D has the puck deep and a forechecker is closing on him.', 'Swing low through the middle and stay open under the pressure.'],
        RW: ['Your D has the puck in your corner and you are his outlet on the wall.', 'Get open on the boards and see who is pinching before the puck comes.'],
        LW: ['Your D has the puck in the far corner and you are the weak-side wing.', 'Slide toward the middle for support without leaving the zone early.'],
        LD: ['Your partner has the puck in the corner with a forechecker on him.', 'Stay behind the pressure and give him a safe pass across.'] } },
    { key: 'regroup', name: 'Neutral-zone regroup', side: 'off', limit: 30, slide: 4, puck: 'us:RD',
      line: 'Your D has the puck in the neutral zone and they are set up in front of him.', goal: 'Time your route and stay onside.',
      us: { C: [-9, -3, -3, 5], LW: [7, -34, -4, 0], RW: [8, 36, -4, 0], LD: [-33, -13], RD: [-25, 15, 3, 0] },
      them: { C: [-3, 16, -6, 0], LW: [16, 26], RW: [15, -21], LD: [38, 15], RD: [38, -13] },
      tough: { 'them:C': [-7, 0], 'them:LW': [-3, 3], 'them:RW': [-3, -3], 'them:LD': [-4, 0], 'them:RD': [-4, 0] },
      say: { C: ['Your D has turned back with the puck and needs a middle option.', 'Curl under the first forechecker and arrive with speed.'],
        RW: ['Your D has turned back with the puck on your side.', 'Find the gap along your wall and stay onside.'],
        LW: ['Your D has turned back with the puck on the far side.', 'Stretch the ice on your side, then time your cut into space.'],
        LD: ['Your partner has the puck and a forechecker is stepping up on him.', 'Stay a little behind him and open a clear lane across.'] } },
    { key: 'entry', name: 'Rush and zone entry', side: 'off', limit: 20, slide: 5, puck: 'us:RW',
      line: 'Your winger is carrying the puck toward their blue line with speed.', goal: 'Attack in layers and stay onside.',
      us: { C: [0, 3, 19, 0], LW: [4, -27, 18, 0], RW: [6, 28, 19, 0], LD: [-24, -10, 15, 0], RD: [-18, 15, 15, 0] },
      them: { C: [-13, 8, 21, 0], LW: [-11, 28, 21, 0], RW: [-9, -20, 21, 0], LD: [32, 18, 14, 0], RD: [33, -8, 14, 0] },
      tough: { 'them:C': [7, 0], 'them:RW': [6, 0], 'them:LD': [-5, 2], 'them:RD': [-4, 0] },
      say: { C: ['Your winger is carrying wide and you are in the middle of the rush.', 'Read the D, then drive the net or find the soft spot behind it.'],
        LW: ['The puck is coming up the far side and you are the wide winger.', 'Let the puck cross the line first, then attack the far post.'],
        RD: ['Your winger is carrying up your side and you are trailing the rush.', 'Join as the late option but stay ready to get back.'],
        LD: ['The rush is going up the far side and you are behind it.', 'Follow up the middle and keep the play in front of you.'] } },
    { key: 'cycle', name: 'Low cycle', side: 'off', limit: 25, slide: 0, puck: 'us:RW',
      line: 'Your winger has the puck low in the corner with a defender on him.', goal: 'Support the puck, then find open ice.',
      us: { C: [68, 27, 5, 2], LW: [73, -6], RW: [86, 34, -2, 0], LD: [35, -10], RD: [34, 23] },
      them: { C: [73, 17, 0, 3], LW: [49, 20], RW: [55, -8], LD: [81, 25, 2, 4], RD: [79, -3] },
      tough: { 'them:LD': [1, 2], 'them:C': [-1, 2], 'them:LW': [-4, 1] },
      say: { C: ['Your winger has the puck in the corner and you are his closest support.', 'Give him a short option, then roll into space if it closes.'],
        LW: ['Your winger has the puck in the far corner and you are near the net.', 'Be the third man: stay high in the slot with your stick ready.'],
        RD: ['Your winger has the puck in the corner below you.', 'Find a clear lane up top and be first back if the puck turns over.'],
        LD: ['The puck is in the far corner and you are the weak-side D.', 'Look for a seam up top but keep everyone in front of you.'] } },
    { key: 'point', name: 'Puck at the point', side: 'off', limit: 22, slide: 0, puck: 'us:RD',
      line: 'Your D has the puck at the point and a winger is coming out at him.', goal: 'Be useful before the shot or pass comes.',
      us: { C: [75, 5], LW: [68, -20, 2, 2], RW: [61, 36], LD: [36, -13], RD: [35, 20, 0, -3] },
      them: { C: [65, 26, 0, 2], LW: [48, 17, -6, 1], RW: [51, -8], LD: [80, 3], RD: [75, -13] },
      tough: { 'them:LW': [-4, 1], 'them:RW': [-4, -1], 'them:C': [-1, 3], 'them:RD': [-2, -2] },
      say: { C: ['Your D has the puck at the point and you are in front of the net.', 'Take the goalie\'s eyes, then find a spot for a tip or rebound.'],
        RW: ['Your D has the puck at the point above you on the wall.', 'Move off your check so he has an easy pass down.'],
        LW: ['The puck is at the point and you are on the weak side.', 'Sneak into the open ice behind their coverage.'],
        LD: ['Your partner has the puck at the point and a winger is on him.', 'Slide into a clear lane for a pass across and be ready to shoot.'] } },
    { key: 'corner', name: 'D-zone corner battle', side: 'def', limit: 28, slide: 0, puck: 'them:LW',
      line: 'They have the puck in your corner and want to feed the slot.', goal: 'Stay on the net side of your check.',
      us: { C: [-75, 17, 0, 3], LW: [-55, -8], RW: [-50, 19], LD: [-79, -3], RD: [-82, 25, -2, 4] },
      them: { C: [-68, 27, -4, 2], LW: [-86, 34, 2, 0], RW: [-73, -6], LD: [-34, 23], RD: [-35, -11] },
      tough: { 'us:C': [3, -3], 'us:RW': [-3, -5], 'us:LW': [-2, 2], 'them:RD': [-4, 0] },
      say: { C: ['Your D is on the puck in the corner and you are the low support.', 'Stay close enough to help without leaving the slot open.'],
        RW: ['They have the puck in your corner and your check is the near point.', 'Block the lane up to the point while keeping an eye on the slot.'],
        LW: ['They have the puck in the far corner and you are the weak-side wing.', 'Protect the slot and know where the far point is.'],
        RD: ['Their winger has the puck in your corner and you are on him.', 'Stay on the net side and steer him along the boards.'],
        LD: ['The puck is in the far corner and their winger is near your net.', 'Stay between him and the net and check on him often.'] } },
    { key: 'backcheck', name: 'Defending the rush', side: 'def', limit: 22, slide: 6, puck: 'them:LW',
      line: 'They are breaking into your end with speed on the wing.', goal: 'Take away the middle and pick up a check.',
      us: { C: [17, 9, -22, 0], LW: [15, -20, -22, 0], RW: [18, 29, -22, 0], LD: [-28, -7, -14, 0], RD: [-20, 18, -14, 0] },
      them: { C: [6, 2, -19, 0], LW: [0, 28, -19, 0], RW: [3, -27, -18, 0], LD: [28, 15, -15, 0], RD: [33, -10, -15, 0] },
      tough: { 'us:C': [6, 0], 'us:LW': [6, 0], 'us:RW': [6, 0], 'them:LW': [0, 0, -5, 0] },
      say: { C: ['They are rushing up the wing and their center is ahead of you.', 'Skate back through the middle and get to the net side of him.'],
        RW: ['Their winger has beaten you up your side with the puck.', 'Come back from the inside and take away his time.'],
        LW: ['They are rushing up the far side and their other winger is on yours.', 'Get back on the net side of him before the pass comes across.'],
        RD: ['Their winger is carrying the puck at you with speed.', 'Keep a tight gap and steer him wide.'],
        LD: ['The puck is coming up the far side and you are the other D.', 'Hold the middle and take away the pass across.'] } },
    { key: 'forecheck', name: 'Forecheck after a dump-in', side: 'def', limit: 28, slide: 0, puck: 'them:LD',
      line: 'Your team dumped it in and their D has just picked it up in the corner.', goal: 'Pressure in layers and close the way out.',
      us: { C: [55, 8, 17, 3], LW: [46, -15, 14, 3], RW: [67, 25, 19, 4], LD: [27, -10, 6, 0], RD: [30, 20, 7, 0] },
      them: { C: [70, 3, 3, 4], LW: [61, 37, 2, 0], RW: [55, -24, 2, 0], LD: [87, 31, 2, 1], RD: [85, -10] },
      tough: { 'us:RW': [-7, 0], 'us:C': [-5, 0], 'us:LW': [-4, 0], 'them:RW': [-3, 0] },
      say: { C: ['Your winger is first in on their D and you are the second man.', 'Read his angle and close the next pass.'],
        RW: ['Their D has just picked up the dump-in and you are first in.', 'Angle him to the boards and take the middle away.'],
        LW: ['Your winger is first in on the far side and you are the third forward.', 'Stay high in the middle and read the breakout pass.'],
        RD: ['Their D has the puck in the corner on your side.', 'Hold the blue line and step up on the wall only if you have support.'],
        LD: ['Their D has the puck in the far corner and you are the back D.', 'Protect the middle and do not let anyone get behind you.'] } },
    // From the shared play library (src = its id): one frame each, velocities from the frames either side.
    { key: 'over', name: 'Breakout, D-to-D behind the net', side: 'off', limit: 28, slide: 0, puck: 'us:RD', src: 'bo-over-vs-1-2-2',
      line: 'Your D has the puck behind the goal line and their first man is closing the wall.', goal: 'Move it to the side they are not on.',
      us: { C: [-75, 4, -1, -6], LW: [-64, -36, -5, -4], RW: [-66, 38, -3, 1], LD: [-93, -10, -7, -2], RD: [-93, 25, 2, 5] },
      them: { C: [-82, 23, -7, 4], LW: [-59, 32, -3, 1], RW: [-53, -1, -2, -2], LD: [-28, 20, 0, -3], RD: [-28, -15, 0, -2] },
      tough: { 'them:C': [-3, 0], 'them:LW': [-4, 1], 'them:RW': [-4, 0] },
      say: { LD: ['Your partner is drawing a forechecker below the goal line on the far side.', 'Get below the goal line early, open up to the ice and give him a flat pass behind the net.'],
        C: ['Your D has the puck deep and their first man is closing the wall on him.', 'Move across low so whoever gets the puck next has a short middle option.'],
        LW: ['The puck is deep on the far side and your side of the ice is less crowded.', 'Hold the middle for now, and get to your wall as soon as the puck comes across.'],
        RW: ['Your D has the puck below you and one of theirs is sitting on you at the wall.', 'Hold the wall so he has to stay with you, then head through the middle.'] } },
    { key: 'bump', name: 'Breakout, wall bump against a pinch', side: 'off', limit: 26, slide: 0, puck: 'us:RW', src: 'bo-up-bump-vs-pinch',
      line: 'Your winger has the puck on the wall and their D is pinching down on him.', goal: 'Give your winger help inside before the pinch arrives.',
      us: { C: [-65, 15, 16, 5], LW: [-54, -27, 13, 3], RW: [-62, 39, 3, 0], LD: [-87, -13, 4, 1], RD: [-84, 25, 6, -6] },
      them: { C: [-38, 21, 8, 9], LW: [-77, 29, 6, 3], RW: [-78, -5, 4, 3], LD: [-44, 34, -11, 3], RD: [-22, -2, 7, 3] },
      tough: { 'them:LD': [-6, 2], 'them:C': [-4, -2], 'them:LW': [3, 2] },
      say: { C: ['Your winger has the puck on the wall and their D is pinching down on him.', 'Come from under the puck with speed and give him a short pass inside.'],
        LW: ['Your winger has the puck on the far wall with a pinch coming.', 'Go up your lane now and push their last D back.'],
        RD: ['You are behind your winger on the wall and their D is pinching down on him.', 'Follow the play up and stay close enough to help if he gets stuck.'],
        LD: ['Your winger is about to get pinched on the far wall.', 'Stay behind the puck near the net in case the wall play breaks down.'] } },
    { key: 'counter', name: 'Quick counter off a steal', side: 'off', limit: 22, slide: 3, puck: 'us:RD', src: 'nz-quick-up-counter',
      line: 'Your D just stole the puck in the neutral zone and their forwards are caught going the wrong way.', goal: 'Go before they turn around, and stay onside.',
      us: { C: [-3, -1, -6, -7], LW: [1, -26, 0, -5], RW: [-4, 35, -3, 5], LD: [-24, -7, 2, 1], RD: [-15, 21, 6, 2] },
      them: { C: [-14, -2, -11, 6], LW: [-22, 32, -5, -3], RW: [-21, -25, -6, 5], LD: [20, 14, 2, 0], RD: [22, -10, 1, -1] },
      tough: { 'them:C': [2, 4], 'them:LD': [-3, 0], 'them:RD': [-3, 0] },
      say: { C: ['Your D just stole the puck and their forwards are still heading for your net.', 'Turn tight and show him your stick in the middle.'],
        RW: ['Your D just stole the puck on your side of the neutral zone.', 'Open up on the wall as the short pass, then drive wide.'],
        LW: ['Your D just stole the puck on the far side of the neutral zone.', 'Go wide on your side, push their D back and stay onside.'],
        LD: ['Your partner just stepped up and stole the puck.', 'Stay behind him in the middle until the puck is safely up the ice.'] } },
    { key: 'twoonone', name: '2-on-1 rush', side: 'off', limit: 18, slide: 0, puck: 'us:RW', src: 'rush-2v1-read-d',
      line: 'Your winger has the puck on a 2-on-1 and only one D is back.', goal: 'Read the D and give the shooter a second option.',
      us: { C: [7, -14, 25, -3], LW: [-18, -29, 23, 0], RW: [11, 20, 24, 1], LD: [-47, -20, 18, 0], RD: [-43, 21, 18, 1] },
      them: { C: [-8, -4, 22, -1], LW: [-30, 10, 21, 1], RW: [-30, -14, 21, -1], LD: [-4, 28, 20, -2], RD: [32, 2, 13, 1] },
      tough: { 'them:LD': [3, 2], 'them:RD': [3, 0], 'them:C': [6, 0], 'them:RW': [6, 0] },
      say: { C: ['You are the second man on a 2-on-1 and your winger has the puck.', 'Stay a little behind the puck, open up to it and have your stick ready to shoot.'],
        LW: ['Your winger and center are away on a 2-on-1 and you are the next man up.', 'Hurry up as the third man for a rebound or a late pass.'],
        RD: ['Two of your forwards are away on a 2-on-1 on your side.', 'Follow at a distance and stay between the puck and your net.'],
        LD: ['Your forwards are away on a 2-on-1 and you are the last D.', 'Stay back through the middle in case it breaks the other way.'] } },
    { key: 'behindnet', name: 'Puck behind their net', side: 'off', limit: 22, slide: 0, puck: 'us:RW', src: 'oz-behind-net-to-slot',
      line: 'Your winger is carrying behind their net and the D are watching him.', goal: 'Find open ice in front while their heads are turned.',
      us: { C: [78, 7, -5, -3], LW: [72, -25, -3, -6], RW: [95, 10, 3, -16], LD: [37, -20, 3, 6], RD: [38, 22, 5, -3] },
      them: { C: [85, 4, 0, -1], LW: [54, 13, -1, -2], RW: [66, -21, -3, -4], LD: [90, 10, 6, -10], RD: [85, -10, 3, -1] },
      tough: { 'them:LD': [1, 1], 'them:C': [-2, 1], 'them:LW': [4, -1], 'them:RW': [3, 2] },
      say: { C: ['Your winger is going behind their net and your check is watching the puck.', 'Step away from the crease into the slot and show your stick.'],
        LW: ['Your winger is coming around behind the net toward your side.', 'Get open in the slot, high enough to be first back.'],
        RD: ['The puck is behind their net and the ice above it is open on your side.', 'Come in off the wall as a high option but stay above the puck.'],
        LD: ['The puck is behind their net and a turnover could spring them.', 'Stay in the middle near the line in case a pass gets picked off.'] } },
    { key: 'twoonetwo', name: 'Two-deep forecheck', side: 'def', limit: 26, slide: 0, puck: 'them:LD', src: 'fc-212-f3-high',
      line: 'Their D has gone back for the puck in the corner and your first man is right behind him.', goal: 'Two go deep, one stays high.',
      us: { C: [75, -9, 17, -4], LW: [51, -6, 6, 8], RW: [77, 16, 16, 6], LD: [26, -15, 7, 3], RD: [29, 29, 7, 4] },
      them: { C: [75, 5, 9, 5], LW: [60, 37, 9, 5], RW: [54, -30, 4, -1], LD: [92, 27, 6, 8], RD: [89, -15, 7, -4] },
      tough: { 'us:RW': [-5, 0], 'us:C': [-5, -1], 'them:RD': [0, -3], 'them:LW': [-3, 0] },
      say: { RW: ['Their D is digging the puck out of your corner and you are first in on him.', 'Come from the inside, finish on his body and keep your stick in the middle.'],
        C: ['Your winger is on the puck in the corner and you are the second man in.', 'Take away the easy pass up the wall.'],
        LW: ['Two of your forwards are going deep and you are the third.', 'Stop high in the slot, stay above their center and be ready to slide to the wall.'],
        RD: ['Two of your forwards are deep and their winger is on the wall below you.', 'Hold the line, read the pass, and back off if it is a clean one.'],
        LD: ['Your forwards are in deep on the far side and their winger is out on yours.', 'Protect the middle and do not let that winger get behind you.'] } },
    { key: 'trap', name: '1-2-2 in the neutral zone', side: 'def', limit: 26, slide: 2, puck: 'them:LD', src: 'nz-122-trap-vs-regroup',
      line: 'They have regrouped at their blue line and their center is swinging under the puck for speed.', goal: 'Steer them to one wall and find the man with speed.',
      us: { C: [23, 5, 3, 6], LW: [-6, -6, -1, 7], RW: [-5, 19, 0, 3], LD: [-29, -6, 0, 3], RD: [-27, 13, 2, 3] },
      them: { C: [28, 10, -3, 20], LW: [-19, 36, -3, 3], RW: [-15, -31, -7, 1], LD: [36, 18, -4, 3], RD: [38, -10, -1, 4] },
      tough: { 'us:C': [-2, -2], 'them:C': [-3, 2, -4, 0], 'them:LW': [0, 1] },
      say: { C: ['Their D has the puck near their blue line and you are the first forward.', 'Come from the inside, steer him to the wall and take away the pass back.'],
        RW: ['They are coming up your side and their center is building speed under the puck.', 'Find him early, stay inside him and shut off the middle.'],
        LW: ['Their D has the puck across the ice and you are the weak-side forward.', 'Slide to the middle and take away the cross-ice pass instead of chasing to the far wall.'],
        RD: ['Their D is being steered toward your wall and their winger is waiting there.', 'Hold your line and close on the wall when the puck gets there.'],
        LD: ['The play is being pushed to the far wall in front of your partner.', 'Shift over, stay deeper and be first back if they dump it.'] } },
    { key: 'pointshot', name: 'Defend the point shot', side: 'def', limit: 24, slide: 0, puck: 'them:LD', src: 'dz-point-shot-box-out',
      line: 'Their D has the puck at the point with traffic heading to your net.', goal: 'Touch a man before you look at the shooter.',
      us: { C: [-71, 11, 3, -6], LW: [-57, -11, -1, -2], RW: [-50, 21, 6, -5], LD: [-83, -1, -3, 0], RD: [-80, 18, -1, -7] },
      them: { C: [-79, -1, -3, 1], LW: [-75, 26, 2, -11], RW: [-65, -6, -6, -9], LD: [-33, 26, 2, -6], RD: [-34, -15, 0, 2] },
      tough: { 'us:RW': [-4, 1], 'us:C': [2, 2], 'them:RW': [-2, -1], 'them:LW': [2, -2] },
      say: { RW: ['Their D has the puck at your point and you are the closest forward.', 'Go out from the inside and stay between the puck and the net.'],
        C: ['The puck went from the corner up to the point and their far winger is drifting off alone.', 'Drop low through the middle, find him and beat him to the back side.'],
        LW: ['The puck is at the far point and the other point is on your side.', 'Stay in the high slot, watch the far D and be first to loose pucks.'],
        RD: ['The puck went up to the point and your man is heading for the net.', 'Go back with him, stay inside him and lift his stick for the rebound.'],
        LD: ['A shot is coming from the point and their center is in front of your net.', 'Get inside him early, control his stick and clear a sight line.'] } },
    { key: 'sneak', name: 'Weak-side D sneaking in', side: 'def', limit: 24, slide: 0, puck: 'them:LW', src: 'dz-weak-side-d-sneak',
      line: 'They have the puck on the wall and their far D is sneaking down the back side.', goal: 'Know who is behind you.',
      us: { C: [-76, 14, -1, 1], LW: [-58, -7, -4, 3], RW: [-51, 25, -2, -3], LD: [-83, -1, -3, -1], RD: [-77, 31, 4, 1] },
      them: { C: [-79, 2, -3, -1], LW: [-75, 37, 8, 1], RW: [-54, 6, -2, -1], LD: [-31, 27, -3, -2], RD: [-47, -22, -13, -4] },
      tough: { 'them:RD': [-5, 1], 'us:LW': [-1, 2], 'us:RD': [-1, -3] },
      say: { LW: ['The puck is on the far wall and their D on your side is sneaking down behind the play.', 'Look over your shoulder, go with him and stay on the net side.'],
        LD: ['The puck is on the far wall and their center is with you at the net.', 'Hold him, scan the back side and be ready to slide to the far post.'],
        C: ['Their winger is carrying up the wall and there is a man in the slot.', 'Protect the low slot and keep your stick in the pass across.'],
        RD: ['Their winger has the puck on the wall and you are on him.', 'Keep your body on the net side, steer him up the wall and take away his time.'],
        RW: ['Their winger is coming up the wall below you and their point man is above you.', 'Stay inside the point and read the pass back up the wall.'] } },
    { key: 'behindours', name: 'Puck behind your net', side: 'def', limit: 24, slide: 0, puck: 'them:C', src: 'dz-behind-net-slot-threat',
      line: 'Their center is carrying behind your net and they have a man in front.', goal: 'Find the stick in the slot before you find the puck.',
      us: { C: [-91, 13, -7, -8], LW: [-58, -10, -4, -1], RW: [-58, 15, -5, -8], LD: [-86, -2, -1, 1], RD: [-84, 16, 0, -8] },
      them: { C: [-95, 9, -2, -14], LW: [-84, 25, 4, -7], RW: [-79, -5, 2, 1], LD: [-32, 22, -2, -8], RD: [-35, -19, -5, -2] },
      tough: { 'us:C': [2, 3], 'them:RW': [2, 1], 'us:LW': [3, -1], 'us:RW': [3, 2] },
      say: { C: ['Their center is going behind your net with the puck.', 'Do not chase him behind it. Stay on the slot side and help in front.'],
        LD: ['The puck is going behind your net and their winger is in front with you.', 'Face up ice, know where he is and go with him when he steps out.'],
        RD: ['Your center has the man behind the net and their other winger is near you in the corner.', 'Meet the puck from the net side when it comes out your way.'],
        LW: ['The puck is behind your net and their winger in front may step out into the slot.', 'Drop into the slot as the last layer with your stick on the ice.'],
        RW: ['The puck is behind your net and their point man is high on your side.', 'Squeeze into the high slot and keep that point in view.'] } },
    { key: 'threeontwo', name: 'Defend the 3-on-2', side: 'def', limit: 22, slide: 3, puck: 'them:LW', src: 'rush-defend-3v2',
      line: 'They are coming at your two D on a 3-on-2.', goal: 'Hold the middle and find the late man.',
      us: { C: [25, -3, -23, -1], LW: [32, -26, -21, 2], RW: [30, 23, -21, 3], LD: [-24, -3, -14, 3], RD: [-24, 17, -15, 4] },
      them: { C: [-5, 3, -22, 0], LW: [-8, 31, -24, 3], RW: [13, -22, -21, 0], LD: [36, 11, -19, 1], RD: [45, -12, -17, 0] },
      tough: { 'them:LW': [0, 0, -5, 0], 'us:C': [4, 0], 'us:LW': [4, 0], 'us:RW': [4, 0] },
      say: { RD: ['It is a 3-on-2 and their winger is carrying wide on your side.', 'Match his speed, keep the inside and steer him outside the dots.'],
        LD: ['It is a 3-on-2 with their center in the middle and the puck across from you.', 'Hold the middle, then stay net side of the man driving to the net.'],
        C: ['They have a 3-on-2 and you are the first forward back.', 'Come back through the middle and find the late man, not the puck.'],
        RW: ['Their winger has the puck on your side and you are chasing the rush.', 'Come back on the puck side and cut off the pass back up the wall.'],
        LW: ['They have a 3-on-2 and you are behind the play on the far side.', 'Skate hard through the middle and find the next man over the line.'] } }
  ];
  const LIST = P.map(p => ({ key: p.key, name: p.name, roles: ['C', 'W', 'D'], line: p.line, goal: p.goal, side: p.side }));

  function make({ key, role = 'C', level = 1, seed = 1 } = {}) {
    const p = P.find(q => q.key === key) || P[0], R = C.rng((seed ^ 0x51ab3) >>> 0), r = (a, b) => a + (b - a) * R();
    const flip = R() < 0.5, my = flip ? -1 : 1, wide = r(0.92, 1.04), slide = r(-p.slide, p.slide), pace = r(0.85, 1.1);
    const k = C.clamp((level - 1) / 9 * 0.75 + r(-0.1, 0.25), 0, 1);  // pressure 0..1
    const mine = FITS[role] ? FITS[role].filter(b => p.say[b]) : ['C'], base = mine[Math.floor(R() * mine.length)];
    const all = [], own = p.puck.split(':')[0];
    for (const sd of ['us', 'them']) for (const b of C.ROLES) {
      const [x, y, vx = 0, vy = 0] = p[sd][b], t = (p.tough[sd + ':' + b] || []), e = i => (t[i] || 0) * k;
      all.push({ sd, b, x: x + slide + e(0) + r(-2, 2), y: (y + e(1)) * wide + r(-2, 2), vx: vx * pace + e(2), vy: vy * pace + e(3) });
    }
    const car = all.find(o => o.sd + ':' + o.b === p.puck), d = own === 'us' ? 1 : -1, entered = car.x * d > C.BLUE;
    const goalie = sd => { const nx = sd === 'us' ? -C.NET_X : C.NET_X, a = Math.atan2(car.y, Math.max(3, Math.abs(car.x - nx)) * (Math.abs(car.x) > C.NET_X && car.x * nx > 0 ? 0.3 : 1));
      return { x: nx - Math.sign(nx) * Math.max(2, Math.cos(a) * 4.5), y: Math.sin(a) * Math.min(4.5, 2.6 + Math.cos(a) * 2) }; };
    const gs = { us: goalie('us'), them: goalie('them') };
    // settle: nobody touching, everybody on the ice and onside
    for (let i = 0; i < 30; i++) {
      for (const a of all) for (const b of [...all, gs.us, gs.them]) {
        const dd = C.dist(a, b); if (a === b || dd >= 5.5) continue;
        const u = C.ang(b, a), m = (5.6 - dd) * (b.sd ? 0.5 : 1);
        a.x += Math.cos(u) * m; a.y += Math.sin(u) * m; if (b.sd) { b.x -= Math.cos(u) * m; b.y -= Math.sin(u) * m; }
      }
      for (const o of all) { if (o.sd === own && !entered) o.x = d * Math.min(o.x * d, o === car ? C.BLUE - 6 : C.BLUE - 2); Object.assign(o, C.inside(o, 2.5)); }
    }
    const spots = { us: { G: [gs.us.x, gs.us.y * my] }, them: { G: [gs.them.x, gs.them.y * my] } }, nm = b => flip ? SWAP[b] : b;
    for (const o of all) spots[o.sd][nm(o.b)] = [o.x, o.y * my];
    spots.puck = { owner: own + ':' + nm(car.b) };
    const G = C.newGame({ spots, meRole: nm(base), level, seed, situation: p.key, limit: p.limit });
    for (const o of all) {
      const s = G.skaters.find(q => q.team === (o.sd === 'us' ? 0 : 1) && q.role === nm(o.b)); s.vx = o.vx; s.vy = o.vy * my;
      const toPuck = (G.puck.x - s.x) * s.vx + (G.puck.y - s.y) * s.vy; // defenders backing up keep facing the puck
      if (o === car) s.face = Math.hypot(s.vx, s.vy) > 1 ? Math.atan2(s.vy, s.vx) : d > 0 ? 0 : Math.PI;
      else if (Math.hypot(s.vx, s.vy) > 8 && (o.sd === own || toPuck > 0)) s.face = Math.atan2(s.vy, s.vx);
    }
    const c = C.carrier(G); Object.assign(G.puck, C.inside(C.pol(c, c.face, 3), 0.5), { vx: c.vx, vy: c.vy, kind: 'carried' });
    for (const s of G.skaters) s.look = s === c ? s.face : C.ang(s, G.puck);
    G.memory = {}; C.updateVision(G);
    return Object.assign(G, { line: p.say[base][0], goal: p.say[base][1], side: p.side });
  }

  function session({ role = 'All', n = 10, seed = 1 } = {}) {
    const R = C.rng(seed), mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const sides = mix(Array.from({ length: n }, (_, i) => i % 2 ? 'def' : 'off')), bags = { off: [], def: [] }, out = []; let roles = [];
    for (const side of sides) {
      if (!bags[side].length) bags[side] = mix(P.filter(p => p.side === side).map(p => p.key));
      const last = out.length && out[out.length - 1].key, b = bags[side]; let i = b.findIndex(k => k !== last);
      if (i < 0) { b.push(...mix(P.filter(p => p.side === side && p.key !== last).map(p => p.key))); i = 1; }
      if (!roles.length) roles = mix(['C', 'W', 'D']);
      out.push({ key: b.splice(i, 1)[0], role: FITS[role] ? role : roles.pop(), seed: Math.floor(R() * 1e9) + 1 });
    }
    return out;
  }
  function nextLevel(level, scores = []) {
    const s = scores.slice(-3), a = s.reduce((x, y) => x + y, 0) / (s.length || 1);
    return C.clamp(Math.round(level) + (s.length < 3 ? 0 : a >= 70 ? 1 : a < 45 ? -1 : 0), 1, 10);
  }
  root.Plays = { LIST, make, session, nextLevel };
})(typeof window === 'undefined' ? globalThis : window);
