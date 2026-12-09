import * as THREE from 'three'
import { ARButton } from "three/examples/jsm/webxr/ARButton.js";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";

let camera, scene, renderer;
let controller0, controller1;
let textureLoader = new THREE.TextureLoader();
const objects = [];
const controllerActionRadius = 0.1;

initConfiguration()

function initConfiguration() {
    const container = document.createElement("div");
    document.body.appendChild(container);

    scene = new THREE.Scene()

    // Light placeholder
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    camera = new THREE.PerspectiveCamera(
        70,
        window.innerWidth / window.innerHeight,
        0.01,
        40
    );

    camera.position.set(0, 3, 3);
    camera.rotation.set(-0.4, 0, 0);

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