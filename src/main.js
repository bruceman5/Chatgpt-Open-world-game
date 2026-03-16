import * as THREE from 'https://unpkg.com/three@0.171.0/build/three.module.js';

const canvas = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f15);
scene.fog = new THREE.FogExp2(0x0b0f15, 0.008);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1500
);
camera.position.set(0, 6, 0);

const worldRoot = new THREE.Group();
scene.add(worldRoot);

const hemi = new THREE.HemisphereLight(0x6478a2, 0x1b1810, 0.45);
scene.add(hemi);

const moon = new THREE.DirectionalLight(0xa8bddf, 1.05);
moon.position.set(120, 180, -80);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.near = 10;
moon.shadow.camera.far = 400;
moon.shadow.camera.left = -260;
moon.shadow.camera.right = 260;
moon.shadow.camera.top = 260;
moon.shadow.camera.bottom = -260;
scene.add(moon);

const movement = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
  jump: false,
};

const player = {
  yaw: 0,
  pitch: 0,
  velocity: new THREE.Vector3(),
  onGround: false,
  height: 2.2,
};

const WORLD_SIZE = 320;
const SEGMENTS = 200;
const TREE_COUNT = 1800;
const TREE_CLEAR_RADIUS = 8;
let groundGeometry;
let groundHeights;
let terrainSeed = Math.random() * 1000;

const terrainMaterial = new THREE.MeshStandardMaterial({
  color: 0x2a3327,
  roughness: 0.97,
  metalness: 0.02,
  flatShading: true,
});

const trunkMaterial = new THREE.MeshStandardMaterial({
  color: 0x3a2b24,
  roughness: 1,
  metalness: 0,
  flatShading: true,
});

const deadBranchMaterial = new THREE.MeshStandardMaterial({
  color: 0x514037,
  roughness: 0.96,
  flatShading: true,
});

function fract(x) {
  return x - Math.floor(x);
}

function hash2(x, y, seed) {
  return fract(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const h00 = hash2(xi, yi, seed);
  const h10 = hash2(xi + 1, yi, seed);
  const h01 = hash2(xi, yi + 1, seed);
  const h11 = hash2(xi + 1, yi + 1, seed);

  const u = smoothstep(xf);
  const v = smoothstep(yf);

  const nx0 = THREE.MathUtils.lerp(h00, h10, u);
  const nx1 = THREE.MathUtils.lerp(h01, h11, u);

  return THREE.MathUtils.lerp(nx0, nx1, v);
}

function fbm2D(x, y, seed, octaves = 5) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    value += valueNoise2D(x * frequency, y * frequency, seed + i * 13.11) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  return value / norm;
}

function getTerrainHeight(x, z, seed = terrainSeed) {
  const major = fbm2D(x * 0.0035, z * 0.0035, seed, 6);
  const detail = fbm2D(x * 0.018, z * 0.018, seed + 83, 4);
  const ridge = Math.abs(fbm2D(x * 0.007, z * 0.007, seed + 222, 5) - 0.5);
  const base = (major - 0.45) * 45;
  const fine = (detail - 0.5) * 9;
  const ridgeBoost = ridge * 13;
  return base + fine + ridgeBoost;
}

function getTerrainNormal(x, z) {
  const eps = 0.8;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  const normal = new THREE.Vector3(hL - hR, 2 * eps, hD - hU);
  return normal.normalize();
}

function randomInRange(min, max) {
  return min + Math.random() * (max - min);
}

function createDeadTree(seed) {
  const tree = new THREE.Group();

  const trunkHeight = randomInRange(3.5, 11.5);
  const trunkRadiusBottom = randomInRange(0.22, 0.75);
  const trunkRadiusTop = trunkRadiusBottom * randomInRange(0.1, 0.35);
  const trunkSegments = 7;
  const trunkGeom = new THREE.CylinderGeometry(
    trunkRadiusTop,
    trunkRadiusBottom,
    trunkHeight,
    6,
    trunkSegments
  );

  const p = trunkGeom.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const yNorm = (v.y + trunkHeight * 0.5) / trunkHeight;
    const sway = Math.sin(yNorm * Math.PI * 1.5 + seed * 0.1) * 0.18;
    const twist = Math.cos(yNorm * Math.PI * 1.2 + seed * 0.2) * 0.12;
    const noise = (Math.sin(v.y * 3.7 + seed) + Math.cos(v.x * 7.1 + seed * 2.3)) * 0.04;

    v.x += sway + noise;
    v.z += twist + noise;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  trunkGeom.computeVertexNormals();

  const trunk = new THREE.Mesh(trunkGeom, trunkMaterial);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  trunk.position.y = trunkHeight * 0.5;
  tree.add(trunk);

  const branchCount = Math.floor(randomInRange(4, 10));
  for (let i = 0; i < branchCount; i += 1) {
    const len = randomInRange(1.1, 3.8);
    const radius = randomInRange(0.04, 0.16);
    const branchGeom = new THREE.CylinderGeometry(radius * 0.5, radius, len, 4, 1);
    const branch = new THREE.Mesh(branchGeom, deadBranchMaterial);

    const y = randomInRange(trunkHeight * 0.25, trunkHeight * 0.95);
    const yaw = randomInRange(0, Math.PI * 2);
    const pitch = randomInRange(-0.2, 0.75);

    branch.position.set(Math.cos(yaw) * 0.2, y, Math.sin(yaw) * 0.2);
    branch.rotation.set(pitch, yaw, randomInRange(-0.4, 0.4));
    branch.position.add(
      new THREE.Vector3(Math.cos(yaw) * len * 0.3, len * 0.45, Math.sin(yaw) * len * 0.3)
    );

    branch.castShadow = true;
    tree.add(branch);
  }

  return tree;
}

function clearWorld() {
  while (worldRoot.children.length > 0) {
    const obj = worldRoot.children.pop();
    obj.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
      }
    });
  }
}

function buildWorld() {
  clearWorld();
  terrainSeed = Math.random() * 2000;

  groundGeometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEGMENTS, SEGMENTS);
  groundGeometry.rotateX(-Math.PI / 2);
  const pos = groundGeometry.attributes.position;
  groundHeights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);
    groundHeights[i] = y;
  }

  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry, terrainMaterial);
  ground.receiveShadow = true;
  ground.castShadow = false;
  worldRoot.add(ground);

  for (let i = 0; i < TREE_COUNT; i += 1) {
    const x = randomInRange(-WORLD_SIZE * 0.48, WORLD_SIZE * 0.48);
    const z = randomInRange(-WORLD_SIZE * 0.48, WORLD_SIZE * 0.48);

    if (Math.hypot(x, z) < TREE_CLEAR_RADIUS) {
      continue;
    }

    const y = getTerrainHeight(x, z);
    const normal = getTerrainNormal(x, z);

    const tree = createDeadTree(i * 1.333 + terrainSeed);
    tree.position.set(x, y, z);

    const up = new THREE.Vector3(0, 1, 0);
    const tiltAxis = new THREE.Vector3().crossVectors(up, normal).normalize();
    const tiltAngle = Math.acos(THREE.MathUtils.clamp(up.dot(normal), -1, 1));
    if (tiltAxis.lengthSq() > 0.0001) {
      tree.quaternion.setFromAxisAngle(tiltAxis, tiltAngle * 0.85);
    }

    tree.rotateY(randomInRange(0, Math.PI * 2));
    worldRoot.add(tree);
  }

  player.velocity.set(0, 0, 0);
  const spawnY = getTerrainHeight(0, 0) + player.height;
  camera.position.set(0, spawnY, 0);
}

function clampPitch() {
  const limit = Math.PI / 2 - 0.01;
  player.pitch = THREE.MathUtils.clamp(player.pitch, -limit, limit);
}

const keyMap = {
  KeyW: 'forward',
  KeyS: 'backward',
  KeyA: 'left',
  KeyD: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
};

document.addEventListener('click', () => {
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock();
  }
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas) {
    return;
  }

  const sensitivity = 0.0023;
  player.yaw -= event.movementX * sensitivity;
  player.pitch -= event.movementY * sensitivity;
  clampPitch();
});

document.addEventListener('keydown', (event) => {
  if (event.code in keyMap) {
    movement[keyMap[event.code]] = true;
  }

  if (event.code === 'Space' && player.onGround) {
    movement.jump = true;
  }

  if (event.code === 'KeyR') {
    buildWorld();
  }
});

document.addEventListener('keyup', (event) => {
  if (event.code in keyMap) {
    movement[keyMap[event.code]] = false;
  }

  if (event.code === 'Space') {
    movement.jump = false;
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

function updatePlayer(delta) {
  const gravity = 30;
  const walkSpeed = movement.sprint ? 18 : 10;
  const accel = 34;
  const damping = 8;

  const forward = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const right = new THREE.Vector3(forward.z, 0, -forward.x);

  const desired = new THREE.Vector3();
  if (movement.forward) desired.add(forward);
  if (movement.backward) desired.sub(forward);
  if (movement.right) desired.add(right);
  if (movement.left) desired.sub(right);

  if (desired.lengthSq() > 0) {
    desired.normalize().multiplyScalar(walkSpeed);
    player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, desired.x, accel * delta);
    player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, desired.z, accel * delta);
  } else {
    player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, 0, damping * delta);
    player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, 0, damping * delta);
  }

  if (movement.jump) {
    player.velocity.y = 10.5;
    player.onGround = false;
    movement.jump = false;
  }

  player.velocity.y -= gravity * delta;

  camera.position.x += player.velocity.x * delta;
  camera.position.z += player.velocity.z * delta;
  camera.position.y += player.velocity.y * delta;

  const floorY = getTerrainHeight(camera.position.x, camera.position.z) + player.height;

  if (camera.position.y <= floorY) {
    camera.position.y = floorY;
    player.velocity.y = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
}

function animate() {
  const delta = Math.min(clock.getDelta(), 0.05);
  updatePlayer(delta);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

buildWorld();
animate();
