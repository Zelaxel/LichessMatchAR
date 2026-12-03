import * as THREE from 'three'
import { ARButton } from "three/examples/jsm/webxr/ARButton.js";

let camera, scene, renderer;

initConfiguration()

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

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    
    renderer.xr.enabled = true;

    container.appendChild(renderer.domElement);

    document.body.appendChild(ARButton.createButton(renderer));
    renderer.setAnimationLoop(render);
}

function render() {
    renderer.render(scene, camera);
}