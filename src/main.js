import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';

import chessboardModel from './models/Chess_Board_Collection.fbx'
import whitePiecesModel from './models/White_Chess_Pieces.fbx'
import blackPiecesModel from './models/Black_Chess_Pieces.fbx'
import { ARButton } from "three/examples/jsm/webxr/ARButton.js";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";

let camera, scene, renderer;
let controller0, controller1;
let textureLoader = new THREE.TextureLoader();
const objects = [];
const controllerActionRadius = 0.1;

let fbxLoader = new FBXLoader()

initConfiguration();
initScene();

function initConfiguration() {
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

    loadModel();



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
}

/* Set up the controller number 'n' (0 or 1)*/
function setUpController(n) {
    const controllerModelFactory = new XRControllerModelFactory();
    const controller = renderer.xr.getControllerGrip(n);

    const material = new THREE.MeshPhongMaterial({
        shininess: 6, shading: true, transparent: 1, opacity: 0.8,
    });

    const model = controllerModelFactory.createControllerModel(controller, material);
    controller.add(model);

    const materialSphereHand = new THREE.MeshPhongMaterial({
        color: new THREE.Color("rgb(240,112,112)"),
        shininess: 1,
        shading: true,
        transparent: true,
        opacity: 0.3,
    });

    const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(controllerActionRadius, 20, 20),
        materialSphereHand
    );
    controller.add(sphere);
    controller.grab = false;
    controller.currentObject = null;

    return controller;
}

/* Grab event. */
function onGrab(controller) {
    controller.grab = true;
    console.log(controller.currentObject)
}

/* Drop event. */
function onDrop(controller) {
    controller.grab = false;
    controller.currentObject = null;
}

/*
Move current object 
If there is not a current object then search.
*/
function moveObject(controller) {
    let obj = getCurrentObject(controller)
    if (obj) obj.position.copy(controller.position);
}

/* Get the object that the controller is grabbing. */
function getCurrentObject(controller) {
    if (!controller.currentObject) {
        for(let i=0; i<objects.length; i++) {
            if(getDistance(objects[i].position, controller.position) <= controllerActionRadius) {
                controller.currentObject = objects[i];
            }
        }
    }
    return controller.currentObject;
}

/* Returns de distance between 2 positions. */
function getDistance(p0, p1) {
    const dx = p0.x - p1.x
    const dy = p0.y - p1.y
    const dz = p0.z - p1.z
    return Math.sqrt(Math.pow(dx,2) + Math.pow(dy,2) + Math.pow(dz,2))
}

function render() {
    if(controller0.grab) moveObject(controller0);
    if(controller1.grab) moveObject(controller1);

    renderer.render(scene, camera);
}

function initScene() {
    var light = new THREE.HemisphereLight(
        0xffffbb,       // Sky Color
        0x080820,       // Ground Color
        1               // Intensity
    );
    light.position.set(0.5, 1, 0.25);
    scene.add(light);
}


const FILES = "abcdefgh";
const pieces = new Map(); // "e2" -> mesh
let B;                    // métricas del tablero (unidades originales del FBX)
let anchor;

async function loadModel() {
    const [board, white, black] = await Promise.all([
        fbxLoader.loadAsync(chessboardModel),
        fbxLoader.loadAsync(whitePiecesModel),
        fbxLoader.loadAsync(blackPiecesModel),
    ]);

    const chess = new THREE.Group(); // todo en unidades originales
    chess.add(board, white, black);

    // 1) Medir ANTES de escalar o mover nada
    const playable = new THREE.Box3().setFromObject(board.getObjectByName("Chess_Board"));
    const c = playable.getCenter(new THREE.Vector3());
    const s = playable.getSize(new THREE.Vector3());
    B = { cx: c.x, cz: c.z, sq: s.x / 8, half: s.x / 2 };

    const frame = new THREE.Box3().setFromObject(board.getObjectByName("Chess_Board_Frame"));
    const frameSize = frame.getSize(new THREE.Vector3());

    // 2) Registrar qué pieza hay en cada casilla, según su posición real
    for (const group of [white, black]) {
        group.traverse((m) => {
            if (!m.isMesh) return;
            const p = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
            const rank = Math.floor((p.x - (B.cx - B.half)) / B.sq);
            const file = Math.floor((p.z - (B.cz - B.half)) / B.sq);
            pieces.set(FILES[file] + (rank + 1), m);
        });
    }
    console.log("Piezas:", pieces.size, [...pieces.keys()].sort().join(" "));
    // esperado: 32 piezas, solo en filas 1, 2, 7 y 8

    // 3) Centrar, apoyar sobre y=0, escalar a 0.5 m y poner las blancas hacia ti
    chess.position.set(-B.cx, -frame.min.y, -B.cz);
    anchor = new THREE.Group();
    anchor.add(chess);
    anchor.scale.setScalar(0.5 / Math.max(frameSize.x, frameSize.z));
    anchor.rotation.y = Math.PI / 2; // blancas en el lado de la cámara (+z)
    scene.add(anchor);
}

// Coordenadas locales (unidades originales) del centro de una casilla
function squareToLocal(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]) - 1;
    return {
        x: B.cx - B.half + (r + 0.5) * B.sq,
        z: B.cz - B.half + (f + 0.5) * B.sq,
    };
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