// Otter Dash's beaches, put together from pieces 16 squares wide and 8 high.
// # sand, = a plank you can jump up through, ~ water, s a shell, o a shell under water, * a pearl, O a pearl under water,
// c crab, g gull, b puffer to bounce on, u urchin, j jellyfish, m a raft, f the finish.
const S = '################', _ = '................';
export const PIECES = {
  plain: [_, _, '.....sss........', '..........c.....', S, S, S, S],
  steps: ['...........*....', '..........===...', '.....ss.........', '....====....c...', S, S, S, S],
  pool: [_, _, '......sss.......', '............c...', '###~~~~~~~~~####', '###~~o~o~o~~####', '###~~~~u~~~~####', S],
  raft: [_, '.......s.s......', _, '.....m..........', '##~~~~~~~~~~~~##', '##~~~~~j~~~~~~##', '##~~u~~~~~O~~~##', S],
  cliff: ['...........sss..', '..........####..', '......s...####..', '.....#########..', S, S, S, S],
  bounce: ['.......*........', '......===.......', _, '..b.........c...', S, S, S, S],
  gulls: [_, '....ss...ss.....', '..........g.....', '...==......==...', S, S, S, S],
  cave: [_, '......ssss......', _, '.......c........', '##~~########~~##', '##~~~~u~~~~~~~##', '##~~o~o~O~o~~~##', S],
  crabs: [_, _, '......ss........', '..c..####..c..c.', S, S, S, S],
  lagoon: [_, '...s...s...s....', _, '...==..==..==...', '#~~~~~~~~~~~~~~#', '#~~j~~~j~~~j~~~#', '#~o~~o~~~o~~~o~#', S],
  tower: ['.......*........', '.....====.......', '..........s.....', '.........====...', S, S, S, S],
  finish: [_, _, _, '..........f.....', S, S, S, S],
};
export const BEACHES = [
  ['Sandy Start', 'plain steps pool bounce cliff cave finish'],
  ['Raft Bay', 'steps raft gulls pool tower crabs raft finish'],
  ['Pearl Caves', 'pool cave cliff lagoon bounce cave gulls finish'],
  ['Crab Hill', 'crabs cliff tower raft crabs gulls lagoon steps finish'],
  ['Moonlight Lagoon', 'lagoon gulls cave tower raft crabs lagoon cliff cave finish'],
].map(([name, pieces]) => ({ name, pieces: pieces.split(' ') }));
// The whole beach as 10 rows; the top two are open sky.
export const layout = ({ pieces }) => [_, _].map((row) => row.repeat(pieces.length)).concat(PIECES.plain.map((x, r) => pieces.map((p) => PIECES[p][r]).join('')));
