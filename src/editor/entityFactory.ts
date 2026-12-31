import * as THREE from 'three';
import {
  createBambooCluster,
  createBananaCluster,
  createBusStand,
  createCoconutPalm,
  createFuelStation,
  createHospitalBuilding,
  createMangoTree,
  createMarketStall,
  createPond,
  createResidentialBuilding,
  createRoadsideSign,
  createUrbanBuilding,
  createVillageHouse,
} from '../game/models';
import { ProceduralTexturePack } from '../game/textures';
import { WorldEntity } from './worldTypes';

function seededRngFromId(id: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h |= 0;
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a real Three.js Group for any WorldEntity using the project's
 * existing procedural Bangladeshi 3D model builders.
 */
export function buildEntityObject(
  entity: WorldEntity,
  textures: ProceduralTexturePack,
  allowShadows: boolean
): THREE.Group {
  const rng = seededRngFromId(entity.id);
  let group: THREE.Group;

  switch (entity.type) {
    case 'urban_building':
      group = createUrbanBuilding(
        textures,
        entity.props.floors ?? 4,
        entity.props.width ?? 13,
        entity.props.depth ?? 10,
        rng,
        allowShadows
      );
      break;
    case 'residential_house':
      group = createResidentialBuilding(textures, rng);
      break;
    case 'village_tin_house':
      group = createVillageHouse(textures, 'tin');
      break;
    case 'village_brick_house':
      group = createVillageHouse(textures, 'brick');
      break;
    case 'market_stall':
      group = createMarketStall(textures, rng);
      break;
    case 'bus_stand':
      group = createBusStand();
      break;
    case 'hospital':
      group = createHospitalBuilding(textures);
      break;
    case 'fuel_station':
      group = createFuelStation(textures);
      break;
    case 'road_sign':
      group = createRoadsideSign(textures, [
        {
          bn: entity.props.signBn || 'মানিকগঞ্জ',
          en: entity.props.signEn || 'Manikganj',
          arrow: '↑',
        },
      ]);
      break;
    case 'mango_tree':
      group = createMangoTree(rng);
      break;
    case 'coconut_palm':
      group = createCoconutPalm(rng);
      break;
    case 'banana_cluster':
      group = createBananaCluster(rng);
      break;
    case 'bamboo_cluster':
      group = createBambooCluster(rng);
      break;
    case 'pond':
      group = createPond(entity.props.width ?? 18, entity.props.depth ?? 14, textures.water);
      break;
    case 'group':
    default: {
      group = new THREE.Group();
      // Subtle small diamond helper marker in center (hidden in gameplay via tag if needed)
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true })
      );
      marker.position.y = 1.6;
      marker.userData.editorHelperOnly = true;
      group.add(marker);
      break;
    }
  }

  group.name = entity.name;
  group.position.set(entity.position[0], entity.position[1], entity.position[2]);
  group.rotation.set(entity.rotation[0], entity.rotation[1], entity.rotation[2]);
  group.scale.set(entity.scale[0], entity.scale[1], entity.scale[2]);
  group.visible = entity.visible;
  group.userData.entityId = entity.id;

  // Apply optional material tint & tag every child mesh for reliable Raycaster hit testing
  const tintColor = entity.colorTint ? new THREE.Color(entity.colorTint) : null;
  group.traverse((child) => {
    child.userData.entityId = entity.id;
    if (child instanceof THREE.Mesh && tintColor && child.material instanceof THREE.MeshStandardMaterial) {
      child.material = child.material.clone();
      child.material.color.lerp(tintColor, 0.55);
    }
  });

  return group;
}

export function disposeEntityObject(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else if (obj.material) {
        obj.material.dispose();
      }
    }
  });
}
