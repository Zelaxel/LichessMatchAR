import * as THREE from 'three'
import { ARButton } from "three/examples/jsm/webxr/ARButton.js";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";

let camera, scene, renderer;

let controller0, controller1;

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
    scene.add(controller0);
    scene.add(controller1);

    setObjects();
    
}

/* The pourpose of this function is to place test object for the grabbing feature.*/
function setObjects() {
    AddObjects();
    
    function AddObjects() {
        const material = new THREE.MeshPhongMaterial({
            shininess: 6, flatShading: true, transparent: 1, opacity: 0.8,
        });

        SetObject(new THREE.CylinderGeometry(0.2, 0.2, 1, 32), material.clone(), [-0.5, 0.5, 0], new THREE.Color("rgb(226,35,0)"));
        SetObject(new THREE.BoxGeometry(1, 1, 1), material.clone(),[0.5, 0.5, 0], new THREE.Color("rgb(100,100, 255)"));
        SetObject(new THREE.SphereGeometry(0.6, 20, 20), material.clone(),[0, 0.5, -0.5], new THREE.Color("rgb(0,255,0)"));
        
        function SetObject(geometry, mat, position, color) {
            mat.color = color;
            let mesh = new THREE.Mesh(geometry, mat.clone());
            mesh.position.set(position[0], position[1], position[2]);
            mesh.scale.set(0.1, 0.1, 0.1);
            scene.add(mesh);
        }
    }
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

    const controllerActionRadius = 0.1;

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

    return controller;
}

function render() {
    renderer.render(scene, camera);
}