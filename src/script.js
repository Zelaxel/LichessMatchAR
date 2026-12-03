import {Chess} from 'chess.js';

const chess = new Chess();
const chessLabel = document.getElementById("chess-label");
const moveInputFromRow = document.getElementById("move-input-from-row");
const moveInputFromColumn = document.getElementById("move-input-from-column");
const moveInputToRow = document.getElementById("move-input-to-row");
const moveInputToColumn = document.getElementById("move-input-to-column");
const moveButton = document.getElementById("move-button");
const turnLabel = document.getElementById("turn-label");
updateChessLabel();

moveButton.addEventListener("click", () => {
    chess.move(getMove());
    updateChessLabel();
});

function getMove() {
    return {
        from: moveInputFromColumn.value + moveInputFromRow.value,
        to: moveInputToColumn.value + moveInputToRow.value,
        promotion: 'q'
    };
}

function updateChessLabel() {
    chessLabel.textContent = chess.ascii();
    turnLabel.textContent = `${getTurn()}'s turn`;
}

function getTurn() {
    return chess.turn() === 'w' ? 'White' : 'Black';
}