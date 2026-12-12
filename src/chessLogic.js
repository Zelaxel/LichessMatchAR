import {Chess} from 'chess.js';

let chess;

export function initChess() {
    chess = new Chess();
}

export function move(from, to) {
    chess.move({from: from, to: to, promotion: 'q'});
}

export function getBoardState() {
    return chess.board();
}

export function getCurrentTurn() {
    return chess.turn();
}

export function isCheck() {
    return chess.isCheck();
}

export function isCheckMate() {
    return chess.isCheckMate();
}

export function undoMove() {
    chess.undo();
}

export function getLegalMoves(square) {
const moves = chess.moves({ square: square, verbose: true });
return moves.map(m => m.to)
}