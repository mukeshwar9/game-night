// @ts-check
const WINNING_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function getWinner(board) {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every(cell => cell)) return { winner: 'draw', line: [] };
  return null;
}

// The alphabet of friend codes and new room codes: no 0/O, 1/I/L, which get
// misread when a code is said aloud or typed from another screen. Older room
// codes may hold them, so nothing that reads a code may filter by this.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
// Bytes from here up would make the first letters of the alphabet likelier.
const BYTE_LIMIT = 256 - (256 % CODE_ALPHABET.length);

export function generateGameId() {
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH))) {
      if (byte < BYTE_LIMIT && code.length < ROOM_CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
  }
  return code;
}

export function normalizeBoard(raw, size = 9) {
  const board = Array(size).fill('');
  if (!raw) return board;
  const entries = Array.isArray(raw)
    ? raw.map((v, i) => [i, v])
    : Object.entries(raw).map(([k, v]) => [parseInt(k), v]);
  entries.forEach(([i, v]) => { if (i < size) board[i] = v == null ? '' : v; });
  return board;
}
