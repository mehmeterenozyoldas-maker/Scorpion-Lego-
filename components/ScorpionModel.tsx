import React, { useRef, useState, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LegoBrick, TechnicBeam, TechnicPin, getPlasticMaterial } from './LegoParts';
import { twoPassFabrik, Bone, Vector3 } from '../utils/vectorMath';

export const ScorpionModel = ({
  baseColor = '#D97706',
  accentColor = '#1F2937',
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  isAttacking = false,
  isDefending = false,
  movementIntensity = 0,
  walkCycle = 0,
  targetPos = [0, 0, 0], // The target for the tail
}: {
  baseColor?: string;
  accentColor?: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  isAttacking?: boolean;
  isDefending?: boolean;
  movementIntensity?: number;
  walkCycle?: number;
  targetPos?: [number, number, number];
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);

  // IK State
  const [currentTailTarget, setCurrentTailTarget] = useState<Vector3>([0, 150, 100]);
  const tailAnchor: Vector3 = [0, 20, -40];
  
  const rig = useMemo(() => ({
    segments: [
      { len: 50, dir: [0, 1, 0] as Vector3 },
      { len: 45, dir: [0, 1, 0] as Vector3 },
      { len: 40, dir: [0, 1, 0] as Vector3 },
      { len: 35, dir: [0, 1, 0] as Vector3 },
      { len: 30, dir: [0, 1, 0] as Vector3 },
    ]
  }), []);

  const [armature, setArmature] = useState<Bone[]>(() =>
    rig.segments.map(s => ({ direction: s.dir, length: s.len }))
  );

  const [smoothArmAngle, setSmoothArmAngle] = useState(Math.PI / 6);
  const [smoothClawOpen, setSmoothClawOpen] = useState(0.2);

  useFrame((state, delta) => {
    // IK update
    const lerpSpeed = isAttacking ? 10 * delta : 5 * delta;
    setCurrentTailTarget(prev => [
      THREE.MathUtils.lerp(prev[0], targetPos[0], lerpSpeed),
      THREE.MathUtils.lerp(prev[1], targetPos[1], lerpSpeed),
      THREE.MathUtils.lerp(prev[2], targetPos[2], lerpSpeed),
    ]);

    const newArmature = twoPassFabrik(
      rig.segments.map(s => ({ direction: s.dir, length: s.len })),
      currentTailTarget,
      tailAnchor
    );
    setArmature(newArmature);

    // Arm animation
    let targetArmAngle = Math.PI / 6;
    let targetClawOpen = 0.2;

    if (isDefending) {
      targetArmAngle = Math.PI / 1.5;
      targetClawOpen = 0.0;
    } else if (isAttacking) {
      targetArmAngle = -Math.PI / 8;
      targetClawOpen = 0.8;
    }

    setSmoothArmAngle(THREE.MathUtils.lerp(smoothArmAngle, targetArmAngle, 5 * delta));
    setSmoothClawOpen(THREE.MathUtils.lerp(smoothClawOpen, targetClawOpen, 5 * delta));
  });

  const renderLeg = (side: number, zOff: number, i: number) => {
    let strideScale = 0.4 * movementIntensity;
    if (isDefending) strideScale = 0.2 * movementIntensity;
    if (isAttacking) strideScale = 0.6 * movementIntensity;

    const time = performance.now() * 0.001;
    const idleOffset = (1 - movementIntensity) * Math.sin(time * 2 + zOff) * 0.05;

    const stride = Math.sin(walkCycle + zOff * 0.1) * strideScale;
    const lift = Math.max(0, Math.cos(walkCycle + zOff * 0.1)) * strideScale;

    let stanceSpread = isDefending ? 0.5 : 0;
    const hipRotZ = (-lift * side) + (side * -0.3) - (side * stanceSpread) + idleOffset;
    const hipRotY = stride * side * 0.8;

    let baseKneeBend = isDefending ? 3.0 : 2.5;
    let dynamicBend = lift * 1.5;
    let idleKnee = (1 - movementIntensity) * Math.cos(time * 2 + zOff) * 0.1;
    const kneeRotZ = (side * baseKneeBend) + (stride * 0.2 * side) + (side * dynamicBend) + (side * idleKnee);

    const footFlex = ((stride * 0.5 - lift * 1.2) * side) * movementIntensity;
    const idleAnkle = (1 - movementIntensity) * Math.sin(time * 3 + zOff) * 0.05;
    const ankleRotZ = side * 0.3 + footFlex + idleAnkle;

    return (
      <group key={`leg-${i}`} position={[25 * side, 5, zOff]}>
        <TechnicPin rotation={[0, 0, Math.PI / 2]} />
        <group rotation={[0, hipRotY, hipRotZ]}>
          <group rotation={[0, 0, side * -0.8]}>
            <TechnicBeam length={5} color="#374151" position={[0, -20, 0]} />
            <group position={[0, -40, 0]}>
              <TechnicPin rotation={[0, 0, Math.PI / 2]} />
              <group rotation={[0, 0, kneeRotZ]}>
                <TechnicBeam length={6} color="#374151" position={[0, -24, 0]} />
                <group position={[0, -48, 0]}>
                  <TechnicPin rotation={[0, 0, Math.PI / 2]} />
                  <group rotation={[0, 0, ankleRotZ]}>
                    <mesh position={[0, -4, 0]} material={getPlasticMaterial('#1F2937')}>
                      <cylinderGeometry args={[4, 4, 8]} />
                    </mesh>
                    <mesh position={[0, -12, 0]} material={getPlasticMaterial('#1F2937')}>
                      <coneGeometry args={[3, 10]} />
                    </mesh>
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    );
  };

  const renderClaw = (side: number) => {
    const time = performance.now() * 0.001;
    const pinch = isAttacking ? Math.abs(Math.sin(time * 30)) * 0.4 : Math.sin(time * 3) * 0.05;

    return (
      <group position={[35 * side, 0, 55]}>
        <mesh material={getPlasticMaterial('#4b5563')}>
          <sphereGeometry args={[8]} />
        </mesh>
        <group rotation={[0, (smoothArmAngle + Math.sin(time) * 0.05) * -side, 0]}>
          <TechnicBeam length={4} color="#374151" position={[0, 0, 16]} rotation={[Math.PI / 2, 0, 0]} />
          <group position={[0, 0, 32]}>
            <TechnicPin rotation={[0, Math.PI / 2, 0]} />
            <group rotation={[0, (Math.PI / 2) * side, 0]}>
              <TechnicBeam length={4} color="#374151" position={[0, 0, 16]} rotation={[Math.PI / 2, 0, 0]} />
              <group position={[0, 0, 32]} rotation={[0, (-Math.PI / 2) * side, 0]}>
                <LegoBrick width={2} length={3} height={1.2} color={baseColor} />
                <group position={[0, 0, 15]}>
                  <group rotation={[0, smoothClawOpen + pinch, 0]}>
                    <LegoBrick width={1} length={3} height={1} color="#e5e5e5" position={[-4, 0, 12]} />
                  </group>
                  <group rotation={[0, -(smoothClawOpen + pinch), 0]}>
                    <LegoBrick width={1} length={3} height={1} color="#e5e5e5" position={[4, 0, 12]} />
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    );
  };

  return (
    <group ref={groupRef} position={position as any} rotation={rotation as any}>
      {/* Body */}
      <group position={[0, 20, 0]}>
        {/* Central Spine */}
        <TechnicBeam length={12} color="#4b5563" position={[0, -5, 10]} rotation={[Math.PI / 2, 0, 0]} />
        
        {/* Main Body Block */}
        <LegoBrick width={5} length={5} height={2} color={baseColor} position={[0, -10, -20]} />
        
        {/* Side Armor */}
        <LegoBrick width={2} length={8} height={1} color={accentColor} position={[-25, 5, 40]} rotation={[0, -0.2, 0]} />
        <LegoBrick width={2} length={8} height={1} color={accentColor} position={[25, 5, 40]} rotation={[0, 0.2, 0]} />
        
        {/* Head */}
        <LegoBrick width={4} length={3} height={1.5} color={baseColor} position={[0, 5, 30]} />
        
        {/* Eyes */}
        <mesh position={[0, 0, 40]} material={new THREE.MeshPhysicalMaterial({ color: isAttacking ? '#ef4444' : '#fbbf24', emissive: isAttacking ? '#ef4444' : '#fbbf24', emissiveIntensity: 2 })}>
          <boxGeometry args={[10, 5, 5]} />
        </mesh>

        {/* Legs */}
        {[-20, -20, 0, 0, 20, 20, 40, 40].map((zOff, i) => renderLeg(i % 2 === 0 ? 1 : -1, zOff, i))}

        {/* Claws */}
        {renderClaw(1)}
        {renderClaw(-1)}

        {/* Tail */}
        <group ref={tailRef}>
          {(() => {
            let prevTip = tailAnchor;
            return armature.map((bone, i) => {
              const v = [bone.direction[0] * bone.length, bone.direction[1] * bone.length, bone.direction[2] * bone.length];
              const vTip: Vector3 = [prevTip[0] + v[0], prevTip[1] + v[1], prevTip[2] + v[2]];
              
              const vec = [vTip[0] - prevTip[0], vTip[1] - prevTip[1], vTip[2] - prevTip[2]];
              const len = Math.sqrt(vec[0]**2 + vec[1]**2 + vec[2]**2);
              
              const th = Math.atan2(vec[1], vec[0]) - Math.PI / 2;
              const phi = Math.atan2(vec[2], Math.sqrt(vec[0] ** 2 + vec[1] ** 2));
              
              const currentTip = prevTip;
              prevTip = vTip;

              return (
                <group key={`tail-${i}`} position={currentTip as any} rotation={[phi, 0, th]}>
                  <mesh material={getPlasticMaterial('#4b5563')}>
                    <sphereGeometry args={[9]} />
                  </mesh>
                  <group position={[0, len / 2, 0]}>
                    {i === armature.length - 1 ? (
                      <group>
                        <mesh position={[0, -len / 4, 0]} material={getPlasticMaterial(accentColor)}>
                          <coneGeometry args={[10, len / 2]} />
                        </mesh>
                        <mesh position={[0, len / 2, 0]} material={new THREE.MeshPhysicalMaterial({ color: isAttacking ? '#ef4444' : '#a3e635', emissive: isAttacking ? '#ef4444' : '#a3e635', emissiveIntensity: 2 })}>
                          <sphereGeometry args={[6]} />
                        </mesh>
                        <mesh position={[0, len / 2 + 8, 0]} material={getPlasticMaterial('#111827')}>
                          <coneGeometry args={[3, 15]} />
                        </mesh>
                      </group>
                    ) : (
                      <TechnicBeam length={Math.floor((len - 10) / 8)} color="#374151" />
                    )}
                  </group>
                </group>
              );
            });
          })()}
        </group>
      </group>
    </group>
  );
};
