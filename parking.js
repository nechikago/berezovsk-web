import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const specs = [
  // Front is aligned with -Z after the rotation. Lengths are in metres.
  { file: 'logan', angle: Math.PI / 2, length: 4.35, axle: 2.64, track: 1.47 },
  { file: 'niva', angle: Math.PI / 2, length: 3.74, axle: 2.24, track: 1.43 },
  { file: 'vaz', angle: Math.PI, length: 4.15, axle: 2.43, track: 1.35 }
];

function contactShadow({ length, axle, track }) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 320;
  const ctx = c.getContext('2d');
  const w = 3.3, h = length + 1.45;
  ctx.scale(c.width / w, c.height / h);
  ctx.translate(w / 2, h / 2);
  function patch(x, z, width, depth, opacity) {
    ctx.save();
    ctx.translate(x, z);
    ctx.scale(width, depth);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(0,0,0,' + opacity + ')');
    g.addColorStop(.52, 'rgba(0,0,0,' + opacity * .77 + ')');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  patch(0, 0, 1.54, length * .64, .62);
  for (const s of [-1, 1]) {
    patch(0, s * length * .25, 1.23, length * .34, .54);
    for (const r of [-1, 1]) patch(track * r / 2, s * axle / 2, .245, .39, .87);
  }
  const tex = new T.CanvasTexture(c);
  const shadow = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .008;
  return shadow;
}

// All three models use their rest poses. Flatten static transforms once, then
// share the buffers between cars. This also removes the Logan's unused rig.
function prepare(source, spec) {
  const car = new T.Group();
  const align = new T.Group();
  align.add(source);
  align.rotation.y = spec.angle;
  align.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(align, true);
  const center = bounds.getCenter(new T.Vector3());
  const scale = spec.length / (bounds.max.z - bounds.min.z);
  align.scale.setScalar(scale);
  align.position.set(-center.x, -bounds.min.y, -center.z).multiplyScalar(scale);
  align.updateMatrixWorld(true);
  const groups = new Map();
  const trim = new T.MeshStandardMaterial({ vertexColors: true, roughness: .48, metalness: .19, side: T.DoubleSide });
  source.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    geo.deleteAttribute('skinWeight');
    geo.deleteAttribute('skinIndex');
    let m = o.material;
    if (spec.file === 'niva') {
      if (o.name === 'Object_4') {
        m = m.clone();
        m.name = 'paint';
        m.roughness = .33;
        m.metalness = .35;
      } else if (m.name === '.004') {
        m.color.setHex(0x435467);
        m.roughness = .135;
      } else {
        const color = m.color.clone();
        if (m.name === '.014') color.setHex(0x9d180f);
        if (m.name === '.012') color.setHex(0xe59a33);
        const col = new Float32Array(geo.attributes.position.count * 3);
        for (let j = 0; j < col.length; j += 3) color.toArray(col, j);
        geo.setAttribute('color', new T.BufferAttribute(col, 3));
        m = trim;
      }
    }
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m).push(geo);
  });
  for (const [material, parts] of groups) {
    const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts);
    if (material.transparent) {
      material.forceSinglePass = true;
      material.depthWrite = false;
    }
    const mesh = new T.Mesh(geo, material);
    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;
    car.add(mesh);
  }
  car.add(contactShadow(spec));
  return car;
}

export async function parking(scene, spots) {
  const loader = new GLTFLoader();
  const patterns = [1, 0, 2, 1, 0, 2, 0, 1, 2];
  const library = await Promise.all(specs.map(async spec => {
    try {
      const { scene: source } = await loader.loadAsync('./park/' + spec.file + '.glb');
      return prepare(source, spec);
    } catch (e) {
      console.warn('Не загружена модель ' + spec.file, e);
      return null;
    }
  }));
  const fallback = library.find(Boolean);
  if (!fallback) return;
  const tints = {
    paint: [0xd3cdbf, 0x53624c, 0x6a2f27, 0x484f5e],
    CarBody: [0xffffff, 0x9cb8c0, 0xcda98b],
    exterior: [0xffffff, 0xb7c4cc, 0xc3b7ab]
  };
  const amounts = {};
  spots.forEach(([x, z, yaw], i) => {
    const car = (library[patterns[i % patterns.length]] || fallback).clone();
    car.position.set(x, 0, z);
    car.rotation.y = yaw;
    for (const part of car.children) {
      const name = part.material.name;
      const palette = tints[name];
      if (!palette) continue;
      const index = amounts[name] || 0;
      amounts[name] = index + 1;
      part.material = part.material.clone();
      part.material.color.setHex(palette[index % palette.length]);
    }
    scene.add(car);
    // Keep shadow casters active even when the entire car is behind a wall.
    const bounds = new T.Box3().setFromObject(car, true);
    const occluded = scene.userData.cityOccludes;
    if (occluded) for (const part of car.children) {
      let saved;
      part.onBeforeRender = (renderer, world, camera, geometry) => {
        saved = geometry.drawRange.count;
        if (occluded(bounds, camera.position)) geometry.drawRange.count = 0;
      };
      part.onAfterRender = (renderer, world, camera, geometry) => {
        geometry.drawRange.count = saved;
      };
    }
  });
  scene.traverse(o => { if (o.isDirectionalLight && o.castShadow) o.shadow.needsUpdate = true; });
}
