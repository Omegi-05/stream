import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
// IMPORT DU GUI, LE MENU EN HAUT A DROITE //


// LA SCENE //
const scene = new THREE.Scene();

// HDR //
const hdrLoader = new RGBELoader();
const envMap = await hdrLoader.loadAsync("public/nuitciel.hdr");
envMap.mapping = THREE.EquirectangularReflectionMapping;
scene.environment = envMap;
scene.background = envMap;

// LA CAMERA //
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(2, -0.5, -2);
camera.lookAt(0, 0, 0);

// LE RENDERER //
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

// L'ORBIT CONTROLS //
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.target.set(0, 0, 0);
// limites de zoom / rotation
controls.minDistance = 0.3;
controls.maxDistance = 6;              // à ajuster
controls.maxPolarAngle = Math.PI * 0.95;

//  LUMIERE //
const dirLight = new THREE.DirectionalLight(0xffffff, 1);
const helper = new THREE.DirectionalLightHelper( dirLight,8 );
scene.add( helper );
dirLight.position.set( 2, 0, -2);
dirLight.castShadow = true;
scene.add(dirLight);


// LA VIDEO (pour l'écran de la TV) //
const video = document.createElement("video");
video.src = "public/video.mp4";        // ta vidéo
video.loop = true;
video.playsInline = true;
video.crossOrigin = "anonymous";
video.preload = "auto";

const videoTexture = new THREE.VideoTexture(video);
videoTexture.colorSpace = THREE.SRGBColorSpace;
videoTexture.flipY = false;            // obligatoire pour les UV d'un GLB
// si la vidéo est à l'envers / tournée : videoTexture.flipY, videoTexture.rotation
// (avec videoTexture.center.set(0.5, 0.5)) ou videoTexture.repeat.x = -1

const videoMaterial = new THREE.MeshBasicMaterial({ map: videoTexture, toneMapped: false });


// LE LOADER //
const gltfLoader = new GLTFLoader();

function loadGLB(path) {
    return new Promise((resolve, reject) =>
        gltfLoader.load(path, (gltf) => resolve(gltf.scene), undefined, reject)
    );
}

// MES ÉLÉMENTS FIXES //

//  garage // 
let garageBox = null; // limites de la caméra = boîte englobante du garage

loadGLB("public/garage.glb").then((model) => {
    model.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }});
    scene.add(model);
    garageBox = new THREE.Box3().setFromObject(model).expandByScalar(-0.2); // marge de 0.2, à ajuster
    console.log("garage.glb");
}).catch(e => console.error("❌ ou est mon garage.glb", e)); // au cas ou si iol y une erreur comme ça jvois mieux // 


//  la tv en bois // 
const SCREEN_NAME = "ecran"; // <-- nom du mesh de l'écran dans ton GLB (regarde la console)
let tvModel = null;
let tvScreen = null;
let tvScreenOriginalMaterial = null;

loadGLB("public/tv_bois.glb").then((model) => {
    model.traverse(c => {
        if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
            console.log("mesh de la TV :", c.name); // pour trouver le nom de l'écran
        }
    });
    scene.add(model);
    tvModel = model;
    tvScreen = model.getObjectByName(SCREEN_NAME);
    if (tvScreen) tvScreenOriginalMaterial = tvScreen.material;
    else console.warn("⚠️ écran introuvable, change SCREEN_NAME");
    console.log("tv_bois.glb");
}).catch(e => console.error("❌ ou est mon tv_bois.glb", e)); // au cas ou si iol y une erreur comme ça jvois mieux // 

// les portes / raycastteerrrr // 
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const canvas = renderer.domElement;
const doors = [];

function createDoor({
    path,
    hingeSide = "left",
    front = -1,
    maxOpen = 100,
    openStiffness = 60,
    openDamping = 14,
    slamAccel = 30,
    bounce = 0.3,
    hingeOffsetX = 0,   
    hingeOffsetZ = 0,   
    offsetX = 0,        
    offsetZ = 0,        
}) {
    const door = {
        pivot: new THREE.Group(),
        hitbox: null,
        sign: 1,
        angle: 0,
        velocity: 0,
        hovering: false,
        maxOpen: THREE.MathUtils.degToRad(maxOpen),
        openStiffness, openDamping, slamAccel, bounce,
    };

    loadGLB(path).then((model) => {
        model.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }});

        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        const hinge = new THREE.Vector3(
            (hingeSide === "left" ? box.min.x : box.max.x) + hingeOffsetX,
            0,
            (front > 0 ? box.max.z : box.min.z) + hingeOffsetZ
        );

        door.sign = (hingeSide === "right" ? 1 : -1) * front;

        door.pivot.position.copy(hinge);
        model.position.sub(hinge);
        door.pivot.add(model);

        door.pivot.position.x += offsetX;
        door.pivot.position.z += offsetZ;

        scene.add(door.pivot);

        door.hitbox = new THREE.Mesh(
            new THREE.BoxGeometry(size.x, size.y, size.z),
            new THREE.MeshBasicMaterial({ visible: false })
        );
        door.hitbox.position.copy(center);
        door.hitbox.position.x += offsetX;
        door.hitbox.position.z += offsetZ;
        scene.add(door.hitbox);

        console.log(path);
    }).catch(e => console.error("❌ ou est mon " + path, e));

    doors.push(door);
    return door;
}

// HOVVERRRR // 
canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    let best = null, bestDist = Infinity;
    for (const d of doors) {
        d.hovering = false;
        if (!d.hitbox) continue;
        const hit = raycaster.intersectObject(d.hitbox, false)[0];
        if (hit && hit.distance < bestDist) { best = d; bestDist = hit.distance; }
    }
    if (best) best.hovering = true;
    canvas.style.cursor = best ? "pointer" : "";
});

canvas.addEventListener("pointerleave", () => {
    doors.forEach(d => d.hovering = false);
    canvas.style.cursor = "";
});

// Animation ouverture , fermeture//
let last = performance.now();
function updateDoors(now) {
    const dt = Math.min((now - last) / 1000, 0.033);
    last = now;

    for (const d of doors) {
        if (d.hovering) {
            const acc = d.openStiffness * (d.maxOpen - d.angle) - d.openDamping * d.velocity;
            d.velocity += acc * dt;
            d.angle += d.velocity * dt;
            d.angle = Math.min(d.angle, d.maxOpen);
        } else if (d.angle > 0 || d.velocity !== 0) {
            d.velocity -= d.slamAccel * dt;
            d.angle += d.velocity * dt;

            if (d.angle <= 0) {
                d.angle = 0;
                d.velocity = Math.abs(d.velocity) > 0.5 ? -d.velocity * d.bounce : 0;
            }
        }
        d.pivot.rotation.y = d.angle * d.sign;
    }
    requestAnimationFrame(updateDoors);
}
requestAnimationFrame(updateDoors);

// mes 2 portes du frigo //
createDoor({ path: "public/porte_haut.glb", hingeSide: "left", front: -1, offsetZ: 0.02 });
createDoor({ path: "public/porte_bas.glb",  hingeSide: "left", front: -1, offsetZ: 0.02 });


// CLIC SUR LA TV : ZOOM + VIDEO //
const clock = new THREE.Clock();
let zoomed = false;
const flight = {
    active: false, t: 0, duration: 1.2,
    fromPos: new THREE.Vector3(), toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(), toTarget: new THREE.Vector3(),
};
const savedView = { pos: new THREE.Vector3(), target: new THREE.Vector3() };

function flyTo(pos, target, duration = 1.2) {
    flight.fromPos.copy(camera.position);
    flight.fromTarget.copy(controls.target);
    flight.toPos.copy(pos);
    flight.toTarget.copy(target);
    flight.duration = duration;
    flight.t = 0;
    flight.active = true;
    controls.enabled = false;
}

function zoomOnTv() {
    if (!tvModel || zoomed) return;
    zoomed = true;

    savedView.pos.copy(camera.position);
    savedView.target.copy(controls.target);

    const box = new THREE.Box3().setFromObject(tvScreen || tvModel);
    const center = box.getCenter(new THREE.Vector3());

    // la caméra se place devant l'écran, dans la direction d'où on regarde actuellement
    const dir = camera.position.clone().sub(center);
    dir.y = 0;
    dir.normalize();
    const dist = 0.8; // distance de zoom, à ajuster
    const dest = center.clone().addScaledVector(dir, dist);

    flyTo(dest, center);

    if (tvScreen) tvScreen.material = videoMaterial;
    video.play(); // autorisé car déclenché par un clic
}

function leaveTv() {
    if (!zoomed) return;
    zoomed = false;
    flyTo(savedView.pos, savedView.target);
    video.pause();
    if (tvScreen) tvScreen.material = tvScreenOriginalMaterial;
}

// clic (en ignorant les drags de l'OrbitControls)
let downPos = null;
canvas.addEventListener("pointerdown", (e) => { downPos = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointerup", (e) => {
    if (!downPos || Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);

    const onTv = tvModel && raycaster.intersectObject(tvModel, true).length > 0;
    if (onTv && !zoomed) zoomOnTv();
    else if (!onTv && zoomed) leaveTv(); // clic ailleurs = on dézoome
});
window.addEventListener("keydown", (e) => { if (e.key === "Escape") leaveTv(); });


// EN BOUCLE DE RENDU //
function animate() {
    const dt = clock.getDelta();

    // animation de zoom / dézoom
    if (flight.active) {
        flight.t = Math.min(flight.t + dt / flight.duration, 1);
        const k = flight.t < 0.5
            ? 2 * flight.t * flight.t
            : 1 - Math.pow(-2 * flight.t + 2, 2) / 2; // easeInOut
        camera.position.lerpVectors(flight.fromPos, flight.toPos, k);
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, k);
        if (flight.t >= 1) {
            flight.active = false;
            if (!zoomed) controls.enabled = true; // on rend la main seulement quand on a dézoomé
        }
    }

    controls.update();

    // la caméra reste dans le garage
    if (garageBox && !zoomed && !flight.active) {
        camera.position.clamp(garageBox.min, garageBox.max);
        controls.target.clamp(garageBox.min, garageBox.max);
    }

    renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);
//IL EST 22:45 JPP ET LA SEMAINE TT LES SOIRS DESSUS//