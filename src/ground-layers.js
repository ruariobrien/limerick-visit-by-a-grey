import * as THREE from 'three';

const BASE_GROUND_NAMES = new Set([
  'ground-paving',
  'surrounding-grass',
  'quay-walls-and-kerbs'
]);

const depthMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });
const depthMeshes = new WeakMap();

function copyLocalTransform(source, target) {
  target.position.copy(source.position);
  target.rotation.copy(source.rotation);
  target.scale.copy(source.scale);
  target.matrix.copy(source.matrix);
  target.matrixAutoUpdate = source.matrixAutoUpdate;
}

export function orderGroundLayers(root) {
  const meshes = [];
  root.traverse(object => {
    if (object.isMesh) meshes.push(object);
  });

  const additions = [];
  for (const mesh of meshes) {
    const material = mesh.material;
    if (material && material.polygonOffset) {
      material.depthWrite = false;
      mesh.renderOrder = -20 - material.polygonOffsetFactor;

      const existing = depthMeshes.get(mesh);
      if (mesh.parent && (!existing || existing.parent !== mesh.parent)) {
        const depthMesh = new THREE.Mesh(mesh.geometry, depthMaterial);
        depthMesh.name = `${mesh.name}-depth`;
        copyLocalTransform(mesh, depthMesh);
        depthMesh.renderOrder = -5;
        depthMesh.castShadow = false;
        depthMesh.receiveShadow = false;
        additions.push({ parent: mesh.parent, mesh: depthMesh });
        depthMeshes.set(mesh, depthMesh);
      }
    }

    if (BASE_GROUND_NAMES.has(mesh.name)) mesh.renderOrder = -30;
  }

  for (const addition of additions) addition.parent.add(addition.mesh);
}
