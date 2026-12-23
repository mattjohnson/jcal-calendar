// The chess computer thinks here, off the page's thread, so the board keeps moving meanwhile.
import { computerMove } from './chess-rules.js';
onmessage = ({ data: { id, game, level } }) => postMessage({ id, move: computerMove(game, level) });
