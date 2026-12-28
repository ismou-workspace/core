/*
 * Walking a settings answer: fields, actions, links and pictures nest anywhere in one. What an
 * app holds as data (a field's value, the call of an undo) is not part of the description.
 */
const DATA_KEYS = new Set(['value', 'call']);

type Piece = Record<string, unknown>;

const isPiece = (value: unknown): value is Piece => typeof value === 'object' && value !== null;

/**
 * A copy of the answer, every object of it given to `visit` after what it holds: what comes back
 * takes its place, `undefined` leaves it out of its list.
 */
export function mapPieces<Answer>(
  answer: Answer,
  visit: (piece: Piece) => Piece | undefined,
): Answer {
  function map(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(map).filter((entry) => entry !== undefined);
    if (!isPiece(value)) return value;
    return visit(
      Object.fromEntries(
        Object.entries(value).map(([key, held]) => [key, DATA_KEYS.has(key) ? held : map(held)]),
      ),
    );
  }
  return map(answer) as Answer;
}

/** Every object of the answer. */
export function piecesOf(answer: unknown): Piece[] {
  const pieces: Piece[] = [];
  mapPieces(answer, (piece) => {
    pieces.push(piece);
    return piece;
  });
  return pieces;
}
