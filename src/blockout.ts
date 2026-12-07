import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/** Deliberately synthetic fixture. OSM will be a separate scene source in stage 02. */
export function createBlockout(world: RAPIER.World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'synthetic-control-test';
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const material = (color: string) => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.93 }));
    return materials.get(color)!;
  };

  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string, solid = false) {
    const mesh = new THREE.Mesh(boxGeometry, material(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (solid) world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, y, z));
    return mesh;
  }

  const ground = box(0, -0.5, 0, 180, 1, 230, '#b6bca3', true);
  ground.castShadow = false;
  const paving = makePavingTexture();
  const pavingMaterial = new THREE.MeshStandardMaterial({ color: '#c8c0ac', map: paving, roughness: 1 });
  const street = new THREE.Mesh(new THREE.PlaneGeometry(18, 190), pavingMaterial);
  street.rotation.x = -Math.PI / 2;
  street.position.y = 0.015;
  street.receiveShadow = true;
  group.add(street);
  const crossStreet = box(0, 0.02, 0, 145, 0.04, 12, '#7e8885');
  crossStreet.castShadow = false;

  for (const side of [-1, 1]) {
    box(side * 11.5, 0.09, 0, 5, 0.18, 190, '#d5cfbd', true);
    box(side * 9.1, 0.12, 0, 0.2, 0.24, 190, '#ece1cb', true);
    // A low step across each pavement at the intersection is walkable with autostep.
    box(side * 24, 0.09, 0, 20, 0.18, 12, '#c5c4b5', true);
  }

  const windowFrames: THREE.Matrix4[] = [];
  const windowGlass: THREE.Matrix4[] = [];
  const sills: THREE.Matrix4[] = [];
  const temp = new THREE.Object3D();
  const colors = ['#d2b697', '#ded0ad', '#b6c6b7', '#d3a494', '#c3bdae'];
  const positions = [-66, -31, 27, 63];

  for (const side of [-1, 1]) {
    positions.forEach((z, index) => {
      const floors = 2 + ((index + (side > 0 ? 1 : 0)) % 2);
      const height = floors * 3.5 + 0.6;
      const x = side * 24;
      const depth = 26;
      box(x, height / 2, z, 20, height, depth, colors[(index + (side > 0 ? 2 : 0)) % colors.length], true);
      box(x, 0.3, z, 20.16, 0.6, depth + 0.16, '#a59d8c');
      box(x, height + 0.12, z, 20.8, 0.24, depth + 0.8, '#eee2c8');
      box(x, height + 0.48, z, 20.4, 0.5, depth + 0.4, '#606f72');
      for (let floor = 1; floor < floors; floor++) box(x, floor * 3.5 + 0.3, z, 20.25, 0.13, depth + 0.25, '#e9ddc3');

      const rotation = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      for (let floor = 0; floor < floors; floor++) {
        for (let column = -3; column <= 3; column++) {
          const y = 2.05 + floor * 3.5;
          temp.position.set(side * 13.93, y, z + column * 3.5);
          temp.rotation.set(0, rotation, 0);
          temp.scale.set(1.5, 1.9, 0.18);
          temp.updateMatrix();
          windowFrames.push(temp.matrix.clone());
          temp.position.x = side * 13.81;
          temp.scale.set(1.18, 1.56, 0.12);
          temp.updateMatrix();
          windowGlass.push(temp.matrix.clone());
          temp.position.set(side * 13.73, y - 1.02, z + column * 3.5);
          temp.scale.set(1.78, 0.14, 0.4);
          temp.updateMatrix();
          sills.push(temp.matrix.clone());
        }
      }
      // Recessed entrances and modest canopies break up the repeated facade.
      box(side * 13.68, 1.25, z + 1.7, 0.22, 2.5, 1.4, '#4c6669');
      box(side * 13.3, 2.82, z + 1.7, 1.7, 0.14, 2.3, index % 2 ? '#8d6c5c' : '#60786d');
    });
  }
  addInstances(boxGeometry, material('#eee2c9'), windowFrames);
  addInstances(boxGeometry, material('#4c6c77'), windowGlass);
  addInstances(boxGeometry, material('#e1d6bc'), sills);

  const trunks: THREE.Matrix4[] = [];
  const leaves: THREE.Matrix4[] = [];
  const crowns = [-80, -46, -12, 12, 46, 81];
  for (const side of [-1, 1]) {
    crowns.forEach((z, index) => {
      const x = side * 11.1;
      temp.position.set(x, 1.55, z);
      temp.rotation.set(0, 0, 0);
      temp.scale.set(0.24, 2.75, 0.24);
      temp.updateMatrix();
      trunks.push(temp.matrix.clone());
      world.createCollider(RAPIER.ColliderDesc.cylinder(1.45, 0.24).setTranslation(x, 1.6, z));
      for (let cluster = 0; cluster < 3; cluster++) {
        const offset = cluster - 1;
        temp.position.set(x + offset * 0.65, 4.15 + (cluster === 1 ? 0.7 : 0), z + offset * 0.55);
        temp.rotation.set(0.1 * index, index * 0.7, 0.15 * offset);
        temp.scale.set(1.8, 2.0, 1.8);
        temp.updateMatrix();
        leaves.push(temp.matrix.clone());
      }
      box(x, 0.18, z, 1.8, 0.08, 1.8, '#8c997e');
    });
    for (const z of [-60, -25, 21, 67]) {
      box(side * 9.65, 2.6, z, 0.1, 5.2, 0.1, '#45595b', true);
      box(side * 9.65, 5.22, z, 0.6, 0.15, 0.6, '#f0d6a1');
    }
    for (const z of [-18, 37, 78]) {
      box(side * 12.7, 0.5, z, 0.65, 1, 2.0, '#866f55', true);
      box(side * 12.95, 0.95, z, 0.12, 0.5, 2.0, '#a68c65');
    }
  }
  addInstances(new THREE.CylinderGeometry(1, 1, 1, 7), material('#766957'), trunks);
  addInstances(new THREE.IcosahedronGeometry(1, 1), material('#84996a'), leaves);

  // Visible perimeter hedges keep the fixture bounded without invisible walls.
  box(-83, 1, 0, 2, 2, 205, '#81916e', true);
  box(83, 1, 0, 2, 2, 205, '#81916e', true);
  box(0, 1, -102, 168, 2, 2, '#81916e', true);
  box(0, 1, 102, 168, 2, 2, '#81916e', true);

  for (let index = 0; index < 9; index++) {
    const height = 38 + Math.sin(index * 2.1) * 15 + (index % 2) * 12;
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(42 + index % 3 * 8, height, 5), material(index % 2 ? '#91aeb0' : '#77969b'));
    mountain.position.set((index - 4) * 57, height / 2 - 6, -205 - (index % 2) * 35);
    mountain.rotation.y = index * 0.65;
    group.add(mountain);
  }
  return group;

  function addInstances(geometry: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[]) {
    const mesh = new THREE.InstancedMesh(geometry, mat, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function makePavingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b3b0a2';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    for (let col = -1; col < 8; col++) {
      const tone = 179 + ((row * 31 + col * 17 + 97) % 23);
      ctx.fillStyle = `rgb(${tone + 8},${tone + 6},${tone})`;
      ctx.fillRect(col * 34 + (row % 2) * 17 + 1, row * 16 + 1, 32, 14);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 74);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
