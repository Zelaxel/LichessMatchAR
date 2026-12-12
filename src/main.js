import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';
import * as CHESS from './chessLogic.js';
import chessboardModel from './models/Chess_Board_Collection.fbx'
import whitePiecesModel from './models/White_Chess_Pieces.fbx'
import blackPiecesModel from './models/Black_Chess_Pieces.fbx'
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";


const FILES = "abcdefgh";
const pieces = new Map(); // "e2" -> mesh
const basePieces = new Map();
const spheres = new Map();
let B;                    // métricas del tablero (unidades originales del FBX)
const center = new THREE.Vector3(0, -0.5, -0.5);
const scaleBoard = 0.001;
const scalePiece = 0.09;
let camera, scene, renderer;
let controller0, controller1;
const controllerActionRadius = 0.1;
const squareActionRadius = 0.04;
let showLegalMoves = false;

let fbxLoader = new FBXLoader()

initConfiguration();

async function initConfiguration() {
    const container = document.createElement("div");
    document.body.appendChild(container);
    
    scene = new THREE.Scene()
    
    camera = new THREE.PerspectiveCamera(
        70,
        window.innerWidth / window.innerHeight,
        0.01,
        40
    );
    
    camera.position.set(0, 3, 3);
    camera.rotation.set(-0.4, 0, 0);
    
    await loadBoard();
    await loadPieces();
    
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    
    renderer.xr.enabled = true;
    
    container.appendChild(renderer.domElement);
    
    document.body.appendChild(ARButton.createButton(renderer));
    renderer.setAnimationLoop(render);
    
    // Set controllers.
    controller0 = setUpController(0);
    controller1 = setUpController(1);
    
    controller0.addEventListener('selectstart', () => onGrab(controller0));
    controller1.addEventListener('selectstart', () => onGrab(controller1));
    controller0.addEventListener('selectend', () => onDrop(controller0));
    controller1.addEventListener('selectend', () => onDrop(controller1));
    
    scene.add(controller0);
    scene.add(controller1);   
    
    initScene();
}

function initScene() {
    var light = new THREE.HemisphereLight(
        0xffffbb,       // Sky Color
        0x080820,       // Ground Color
        1               // Intensity
    );
    light.position.set(0.5, 1, 0.25);
    scene.add(light);
    
    CHESS.initChess()
    initSpheres();
    
    refreshBoard();
}

function render() {
    if(controller0.grab) moveObject(controller0);
    if(controller1.grab) moveObject(controller1);

    renderer.render(scene, camera);
}

/* Set up the controller number 'n' (0 or 1)*/
function setUpController(n) {
    const controllerModelFactory = new XRControllerModelFactory();
    const controller = renderer.xr.getControllerGrip(n);

    const material = new THREE.MeshPhongMaterial({
        shininess: 6, transparent: 1, opacity: 0.8,
    });

    const model = controllerModelFactory.createControllerModel(controller, material);
    controller.add(model);

    controller.add(getSphere(controllerActionRadius, 0.3));
    controller.grab = false;
    controller.currentObject = null;
    controller.currentSquare = null;

    return controller;
}

/* Grab event. */
function onGrab(controller) {
    controller.grab = true;
}

/* Drop event. */
function onDrop(controller) {
    controller.grab = false;
    
    // If are being shown hide the spheres.
    if(showLegalMoves) {
        showLegalMoves = false;
        hideSpheres();
    }
    
    // Eliminates the object from currentOcject.
    const obj = controller.currentObject
    const squareObj = controller.currentSquare
    controller.currentObject = null
    controller.currentSquare = null

    // If the object exists then check if there near a legal square to land.
    if(!obj || !squareObj) return;
    
    for(const {squareSphere, sphere} of getLegalSpheres(CHESS.getLegalMoves(squareObj))){
        if (getDistance(obj.position, sphere.position) <= squareActionRadius) {
            CHESS.move(squareObj, squareSphere);
            pieces.set(squareObj, null);
            scene.remove(pieces.get(squareSphere));
            pieces.set(squareSphere, obj);
            obj.position.copy(squareToLocal(squareSphere));
            return;
        }
    }
    obj.position.copy(squareToLocal(squareObj));
}

/*
Move current object 
If there is not a current object then search.
*/
function moveObject(controller) {
    const {squareObj, obj} = getCurrentObject(controller);
    if (obj) {
        obj.position.copy(controller.position);
        if(!showLegalMoves) {
            for(const {squareSphere, sphere} of getLegalSpheres(CHESS.getLegalMoves(squareObj))){
                sphere.visible = true;
            }
            showLegalMoves = true;
        }
    }
}

/* Return the spheres where there is a legal move. */ 
function getLegalSpheres(legalMoves){
    const legalSpheres = [];
    for(const square of legalMoves) {
        legalSpheres.push({squareSphere: square, sphere: spheres.get(square)});
    }
    return legalSpheres;
}

/* Hide all spheres. */
function hideSpheres(){
    for(const [square, sphere] of spheres){
        sphere.visible = false;
    }
}

/* Get the object that the controller is grabbing. */
function getCurrentObject(controller) {
    if (!controller.currentObject) {
        for(const [square, obj] of pieces) {
            if(!obj) continue;
            if(getDistance(obj.position, controller.position) <= controllerActionRadius) {
                controller.currentObject = obj;
                controller.currentSquare = square;
            }
        }
    }
    return {squareObj: controller.currentSquare, obj: controller.currentObject};
}

/* Returns de distance between 2 positions. */
function getDistance(p0, p1) {
    const dx = p0.x - p1.x
    const dy = p0.y - p1.y
    const dz = p0.z - p1.z
    return Math.sqrt(Math.pow(dx,2) + Math.pow(dy,2) + Math.pow(dz,2))
}


/* Load the board model. */
async function loadBoard() {
    const board = await fbxLoader.loadAsync(chessboardModel);
    
    // Set board.
    board.scale.setScalar(scaleBoard);
    board.position.copy(center);
    board.rotation.y = Math.PI / 2;
    scene.add(board);

    // Check distances.
    board.updateMatrixWorld(true);
    const playable = new THREE.Box3().setFromObject(board.getObjectByName("Chess_Board"));
    const s = playable.getSize(new THREE.Vector3());
    B = { cx: center.x, cy: center.y, cz: center.z, sq: s.x / 8, half: s.x / 2 };
}

/* Load the pieces base models. */
async function loadPieces() {
    const [white, black] = await Promise.all([
        fbxLoader.loadAsync(whitePiecesModel),
        fbxLoader.loadAsync(blackPiecesModel)
    ]);

    for (const group of [white, black]) {
        group.traverse((m) => {
            if (!m.isMesh) return;
            m.scale.setScalar(scalePiece);
            basePieces.set(parseName(m.name), m);
        });
    }
}

/* Init pieces map */
function initPiecesMap() {
    for(let i=0; i<8; i++){
        for(let j=0; j<8; j++) {
            pieces.set(parseSquare(i, j), null);
        }
    }
}

/* Init the spheres that indiques legal moves. */
function initSpheres() {
    for(let i=0; i<8; i++){
        for(let j=0; j<8; j++) {
            const sphere = getSphere(squareActionRadius, 0.7);
            sphere.position.copy(parsePosition(i, j));
            scene.add(sphere);
            sphere.visible = false;
            const square = parseSquare(i, j);
            spheres.set(square, sphere);
        }
    }
}

/* Copies the distribution of the chess game into the 3D board. */ 
function refreshBoard() {
    const status = CHESS.getBoardState();

    initPiecesMap();

    for(let i=0; i<8; i++){
        for(let j=0; j<8; j++) {
            const piece = status[i][j];
            if(!piece) continue
            const mesh = basePieces.get(piece.type + piece.color).clone();
            mesh.position.copy(squareToLocal(piece.square));
            scene.add(mesh);
            pieces.set(piece.square, mesh);
        }
    }
}

/* Transform the names of the 3D model of the pieces in to chess notation. Example: 'Pawn_White_0' -> 'pw'*/
function parseName(name) {
    const nameMap = new Map([
        ["Pawn", "p"],
        ["King", "k"],
        ["Queen", "q"],
        ["Rook", "r"],
        ["Bishop", "b"],
        ["Knight", "n"]
    ]);
    const splitName = name.split("_");
    return nameMap.get(splitName[0]) + splitName[1][0].toLowerCase();
}

// Coordenadas locales (unidades originales) del centro de una casilla
function squareToLocal(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]) - 1;
    return parsePosition(f, r);
}

/* Transform the square file and row into chess notation. Example: (0, 0) -> 'a0'*/
function parseSquare(file, row) {
    return FILES[file] + (row + 1);
}

/* Transform the square file and row into ·D coordinates. */
function parsePosition(file, row) {
    return new THREE.Vector3(
        B.cx + B.half - (file + 0.5) * B.sq,
        B.cy,
        B.cz + B.half - (row + 0.5) * B.sq
    );
}

function movePiece(from, to) {
    const m = pieces.get(from);
    if (!m) return console.warn("No hay pieza en", from);
    
    const captured = pieces.get(to);
    if (captured) captured.visible = false;

    const a = squareToLocal(from), b = squareToLocal(to);
    m.position.x += b.x - a.x;
    m.position.z += b.z - a.z;

    pieces.delete(from);
    pieces.set(to, m);
}

// Recibe un movimiento en formato UCI, el que da Lichess: "e2e4", "e1g1"...
function applyMove(uci) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4);
    const m = pieces.get(from);
    if (!m) return console.warn("No hay pieza en", from);

    // Enroque: el rey se mueve dos columnas, hay que mover también la torre
    if (m.name.startsWith("King") &&
        Math.abs(FILES.indexOf(to[0]) - FILES.indexOf(from[0])) === 2) {
        const short = to[0] === "g";
        movePiece((short ? "h" : "a") + from[1], (short ? "f" : "d") + from[1]);
    }

    // Captura al paso: el peón va en diagonal a una casilla vacía
    if (m.name.startsWith("Pawn") && from[0] !== to[0] && !pieces.has(to)) {
        const victimSq = to[0] + from[1];
        pieces.get(victimSq).visible = false;
        pieces.delete(victimSq);
    }

    movePiece(from, to);
}

/* Returns an orange sphere. */
function getSphere(radius, opacity){
    const material = new THREE.MeshPhongMaterial({
        color: new THREE.Color("rgb(240,112,112)"),
        shininess: 1,
        transparent: true,
        opacity: opacity,
    });

    return  new THREE.Mesh(
        new THREE.SphereGeometry(radius, 20, 20),
        material
    );
}