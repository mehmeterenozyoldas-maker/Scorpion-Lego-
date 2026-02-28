import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';

const plasticMaterial = new THREE.MeshPhysicalMaterial({
  color: '#D97706',
  metalness: 0.1,
  roughness: 0.2,
  clearcoat: 0.8,
  clearcoatRoughness: 0.2,
});

export const getPlasticMaterial = (color: string) => {
  return new THREE.MeshPhysicalMaterial({
    color: color,
    metalness: 0.1,
    roughness: 0.2,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
  });
};

export const LegoBrick = ({
  width = 1,
  length = 1,
  height = 1, // 1 = standard brick, 1/3 = plate
  color = '#D97706',
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: {
  width?: number;
  length?: number;
  height?: number;
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) => {
  const material = useMemo(() => getPlasticMaterial(color), [color]);
  const w = width * 8;
  const l = length * 8;
  const h = height * 9.6;

  return (
    <group position={position as any} rotation={rotation as any}>
      <RoundedBox args={[w - 0.2, h - 0.2, l - 0.2]} radius={0.5} smoothness={4} material={material} castShadow receiveShadow />
      {/* Studs */}
      {Array.from({ length: width }).map((_, x) =>
        Array.from({ length: length }).map((_, z) => (
          <mesh
            key={`${x}-${z}`}
            position={[-w / 2 + 4 + x * 8, h / 2 + 0.8, -l / 2 + 4 + z * 8]}
            castShadow
            receiveShadow
            material={material}
          >
            <cylinderGeometry args={[2.4, 2.4, 1.6, 16]} />
          </mesh>
        ))
      )}
    </group>
  );
};

export const TechnicBeam = ({
  length = 1,
  color = '#374151',
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: {
  length?: number;
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) => {
  const material = useMemo(() => getPlasticMaterial(color), [color]);
  const w = 7.8;
  const h = 7.8;
  const l = length * 8;

  return (
    <group position={position as any} rotation={rotation as any}>
      <RoundedBox args={[w, h, l]} radius={1} smoothness={4} material={material} castShadow receiveShadow />
      {/* Holes */}
      {Array.from({ length }).map((_, z) => (
        <mesh
          key={z}
          position={[0, 0, -l / 2 + 4 + z * 8]}
          rotation={[0, 0, Math.PI / 2]}
          material={new THREE.MeshBasicMaterial({ color: '#111' })}
        >
          <cylinderGeometry args={[2.5, 2.5, w + 0.2, 16]} />
        </mesh>
      ))}
    </group>
  );
};

export const TechnicPin = ({
  color = '#2563EB',
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: {
  color?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) => {
  const material = useMemo(() => getPlasticMaterial(color), [color]);
  return (
    <mesh position={position as any} rotation={rotation as any} material={material} castShadow receiveShadow>
      <cylinderGeometry args={[2.4, 2.4, 16, 16]} />
    </mesh>
  );
};
