import {Chess} from 'chess.js';

let chess;

function initChess() {
    chess = new Chess();
}

function move(from, to) {
    chess.move({from: from, to: to});
}

function getBoardState() {
    return chess.board();
}

function getCurrentTurn() {
    return chess.turn();
}

function isCheck() {
    return chess.isCheck();
}

function isCheckMate() {
    return chess.isCheckMate();
}

function undoMove() {
    chess.undo();
}