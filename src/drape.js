import * as THREE from 'three';
import { cutTriangles } from './terrain-logic.js';

function checkMesh(mesh) {
  const geometry = mesh.geometry;
  if (geometry.groups.length !== 0) {
    throw new Error(`Mesh ${mesh.name} has geometry groups.`);
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (!(geometry.attributes[name].array instanceof Float32Array)) {
      throw new Error(`Mesh ${mesh.name} has a non-Float32Array attribute.`);
    }
  }
}

function flatBox(box, data) {
  if (box.isEmpty()) return true;
  if (!Number.isFinite(box.min.x) || !Number.isFinite(box.min.z) ||
      !Number.isFinite(box.max.x) || !Number.isFinite(box.max.z)) return false;
  const right = data.x + (data.nx - 1) * data.step;
  const top = data.z + (data.nz - 1) * data.step;
  const minX = Math.max(data.x, Math.min(right, box.min.x));
  const maxX = Math.max(data.x, Math.min(right, box.max.x));
  const minZ = Math.max(data.z, Math.min(top, box.min.z));
  const maxZ = Math.max(data.z, Math.min(top, box.max.z));
  const i0 = Math.max(0, Math.min(data.nx - 2, Math.floor((minX - data.x) / data.step)));
  const i1 = Math.max(0, Math.min(data.nx - 2, Math.floor((maxX - data.x) / data.step)));
  const j0 = Math.max(0, Math.min(data.nz - 2, Math.floor((minZ - data.z) / data.step)));
  const j1 = Math.max(0, Math.min(data.nz - 2, Math.floor((maxZ - data.z) / data.step)));
  for (let j = j0; j <= j1 + 1; j++) {
    for (let i = i0; i <= i1 + 1; i++) {
      if (data.h[j * data.nx + i] !== 0) return false;
    }
  }
  return true;
}

function triangleCount(geometry) {
  return (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
}

function sequentialIndices(count) {
  const ArrayType = count <= 65535 ? Uint16Array : Uint32Array;
  const indices = new ArrayType(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  return indices;
}

function extendAttributes(geometry, originalCount, added) {
  const newCount = originalCount + added.length / 3;
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.attributes[name];
    const size = attribute.itemSize;
    const values = new Float32Array(newCount * size);
    values.set(attribute.array);
    for (let n = 0; n < added.length; n += 3) {
      const a = added[n];
      const b = added[n + 1];
      const t = added[n + 2];
      const target = (originalCount + n / 3) * size;
      for (let component = 0; component < size; component++) {
        const av = values[a * size + component];
        const bv = values[b * size + component];
        values[target + component] = av + (bv - av) * t;
      }
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size, attribute.normalized));
  }
  return newCount;
}

function drapeGeometry(mesh, terrain) {
  const original = mesh.geometry;
  const world = mesh.matrixWorld;
  const geometry = original.clone().applyMatrix4(world);
  geometry.computeBoundingBox();
  const position = geometry.getAttribute('position');
  const positions = position.array;
  let zero = true;
  for (let i = 0; i < positions.length; i += 3) {
    if (terrain.heightAt(positions[i], positions[i + 2]) !== 0) {
      zero = false;
      break;
    }
  }
  if (zero && flatBox(geometry.boundingBox, terrain.data)) {
    original.computeBoundingBox();
    original.computeBoundingSphere();
    return original;
  }

  const originalCount = position.count;
  const indices = original.index ? original.index.array : sequentialIndices(originalCount);
  const cut = cutTriangles(positions, indices, terrain.data);
  const newCount = extendAttributes(geometry, originalCount, cut.added);
  const lifted = geometry.getAttribute('position').array;
  const normalAttribute = geometry.getAttribute('normal');
  const normals = normalAttribute ? normalAttribute.array : null;
  const d = terrain.data.step / 2;
  for (let i = 1; i < lifted.length; i += 3) {
    const x = lifted[i - 1];
    const z = lifted[i + 1];
    lifted[i] += terrain.heightAt(x, z);
    if (normals === null) continue;
    const ny = normals[i];
    if (ny === 0) continue;
    const sx = (terrain.heightAt(x + d, z) - terrain.heightAt(x - d, z)) / (2 * d);
    const sz = (terrain.heightAt(x, z + d) - terrain.heightAt(x, z - d)) / (2 * d);
    const nx = normals[i - 1] - sx * ny;
    const nz = normals[i + 1] - sz * ny;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length === 0) continue;
    normals[i - 1] = nx / length;
    normals[i] = ny / length;
    normals[i + 1] = nz / length;
  }
  geometry.applyMatrix4(world.clone().invert());
  const IndexArray = newCount <= 65535 ? Uint16Array : Uint32Array;
  geometry.setIndex(new THREE.BufferAttribute(new IndexArray(cut.indices), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function drapeInstances(mesh, terrain) {
  const instance = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const inverse = mesh.matrixWorld.clone().invert();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, instance);
    world.multiplyMatrices(mesh.matrixWorld, instance);
    world.elements[13] += terrain.heightAt(world.elements[12], world.elements[14]);
    local.multiplyMatrices(inverse, world);
    mesh.setMatrixAt(i, local);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export function drape(root, terrain) {
  root.updateMatrixWorld(true);
  const meshes = [];
  const oldGeometries = new Set();
  root.traverse(object => {
    if (!object.isMesh) return;
    meshes.push(object);
    oldGeometries.add(object.geometry);
  });

  const cache = new Map();
  let trianglesBefore = 0;
  let trianglesAfter = 0;
  for (const mesh of meshes) {
    // Instanced geometry is left untouched, so it does not enter the cutting path.
    if (!mesh.isInstancedMesh) checkMesh(mesh);
    const before = triangleCount(mesh.geometry);
    trianglesBefore += before;
    if (mesh.isInstancedMesh) {
      drapeInstances(mesh, terrain);
      trianglesAfter += before;
      continue;
    }

    const original = mesh.geometry;
    let byMatrix = cache.get(original);
    if (!byMatrix) {
      byMatrix = new Map();
      cache.set(original, byMatrix);
    }
    const key = mesh.matrixWorld.elements.join(',');
    let geometry = byMatrix.get(key);
    if (!geometry) {
      geometry = drapeGeometry(mesh, terrain);
      byMatrix.set(key, geometry);
    }
    mesh.geometry = geometry;
    trianglesAfter += triangleCount(geometry);
  }

  const remaining = new Set(meshes.map(mesh => mesh.geometry));
  for (const geometry of oldGeometries) {
    if (!remaining.has(geometry)) geometry.dispose();
  }
  return { meshes: meshes.length, trianglesBefore, trianglesAfter };
}
