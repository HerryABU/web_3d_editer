export const threeSampleSnapshot = `import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';

const FIXED_DT = 1 / 240;
const N_BODY_COLLIDER_RADIUS = 0.5;
const N_BODY_MASS = 1;
const N_ORBIT_RADIUS = 8;
const N_ORBIT_SPEED = 0.6;
const N_SPHERE_HEIGHT_SEGMENTS = 16;
const N_SPHERE_RADIUS = 1;
const N_SPHERE_WIDTH_SEGMENTS = 32;

const renderCanvas = document.getElementById('render-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f111a);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 3, 10);
camera.lookAt(0, 0, 0);
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const frameCallbacks: Array<(dt: number) => void> = [];
let t = 0;
await RAPIER.init();
const physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
physicsWorld.timestep = FIXED_DT;
const physicsSyncPairs: Array<{ mesh: THREE.Mesh; body: RAPIER.RigidBody }> = [];
// @node:n_sphere
const n_sphere_geometry = new THREE.SphereGeometry(
  N_SPHERE_RADIUS,
  N_SPHERE_WIDTH_SEGMENTS,
  N_SPHERE_HEIGHT_SEGMENTS
);
const n_sphere_mesh = new THREE.Mesh(
  n_sphere_geometry,
  new THREE.MeshStandardMaterial({ color: 0x7aa2f7 })
);
scene.add(n_sphere_mesh);
// @node:n_body
const n_body_body = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
physicsWorld.createCollider(
  RAPIER.ColliderDesc.ball(N_BODY_COLLIDER_RADIUS).setMass(N_BODY_MASS),
  n_body_body
);
physicsSyncPairs.push({ mesh: n_sphere_mesh, body: n_body_body });
// @node:n_force
frameCallbacks.push(() => {
  n_body_body.addForce({ x: 0, y: Math.sin(t) * 2, z: 0 }, true);
});
// @node:n_orbit
camera.position.set(0, N_ORBIT_RADIUS * 0.4, N_ORBIT_RADIUS);
const n_orbit_controls = new OrbitControls(camera, renderer.domElement);
n_orbit_controls.target.copy(n_sphere_mesh.position);
n_orbit_controls.enableDamping = true;
n_orbit_controls.autoRotate = true;
n_orbit_controls.autoRotateSpeed = N_ORBIT_SPEED;
frameCallbacks.push(() => {
  n_orbit_controls.update();
});
const n_orbit_motion = n_orbit_controls;
// @node:n_step
let n_step_accumulator = 0;
frameCallbacks.push((dt) => {
  n_step_accumulator += dt;
  while (n_step_accumulator >= FIXED_DT) {
    physicsWorld.step();
    n_step_accumulator -= FIXED_DT;
  }
  for (const pair of physicsSyncPairs) {
    pair.mesh.position.set(
      pair.body.translation().x,
      pair.body.translation().y,
      pair.body.translation().z
    );
    pair.mesh.quaternion.set(
      pair.body.rotation().x,
      pair.body.rotation().y,
      pair.body.rotation().z,
      pair.body.rotation().w
    );
  }
});
const n_step_world = physicsWorld;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  t += dt;
  for (const callback of frameCallbacks) callback(dt);
  renderer.render(scene, camera);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
`;
