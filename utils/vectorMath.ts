export type Vector3 = [number, number, number];

export const scalarMultiply = (s: number, v: Vector3): Vector3 => {
  return [v[0] * s, v[1] * s, v[2] * s];
};

export const vectorAdd = (v1: Vector3, v2: Vector3): Vector3 => {
  return [v2[0] + v1[0], v2[1] + v1[1], v2[2] + v1[2]];
};

export const vectorSubtract = (v2: Vector3, v1: Vector3): Vector3 => {
  return [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]];
};

export const vectorMagnitude = (v: Vector3): number => {
  return Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
};

export const vectorNormalize = (v: Vector3): Vector3 => {
  const len = vectorMagnitude(v);
  if (len === 0) return [0, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
};

export const eulerAngles = (v: Vector3): [number, number] => {
  // Rotation about Z axis (Yaw)
  const th = Math.atan2(v[1], v[0]) - Math.PI / 2;
  // Rotation about X axis (Pitch) - based on length in XY plane
  const phi = Math.atan2(v[2], Math.sqrt(v[0] ** 2 + v[1] ** 2));
  return [th, phi];
};

// --- FABRIK LOGIC ---

export interface Bone {
  direction: Vector3;
  length: number;
}

// Forwards and Backwards Reaching Inverse Kinematics
const FABRIK = (
  armature: Bone[],
  target: Vector3,
  base: Vector3,
  backwardsArmature: Bone[]
): Bone[] => {
  let vectorTips: Vector3[] = [];
  let prevArrowTip = base;
  let currentTarget = target;

  // Forward pass setup
  for (let i = 0; i < armature.length; i++) {
    let v = scalarMultiply(armature[i].length, armature[i].direction);
    let vTip = vectorAdd(prevArrowTip, v);
    prevArrowTip = vTip;
    vectorTips.push(vTip);
  }

  // Backward reach
  for (let i = vectorTips.length - 2; i > -1; i--) {
    let d = vectorNormalize(vectorSubtract(vectorTips[i], currentTarget));
    let l = armature[i + 1].length;
    let v = scalarMultiply(l, d);
    backwardsArmature.push({
      direction: d,
      length: l,
    });
    currentTarget = vectorAdd(currentTarget, v);
  }

  // Handle base constraint
  let d = vectorNormalize(vectorSubtract(base, currentTarget));
  let l = armature[0].length;
  // let v = scalarMultiply(l, d); // Unused in this logic block but part of original thought
  backwardsArmature.push({
    direction: d,
    length: l,
  });

  return backwardsArmature;
};

export const twoPassFabrik = (
  armature: Bone[],
  target: Vector3,
  root: Vector3
): Bone[] => {
  // Pass 1: Forward from target
  let pass1 = FABRIK(armature, target, root, []);
  // Pass 2: Backward from root
  let pass2 = FABRIK(pass1, root, target, pass1);

  // The algorithm flips the array effectively during pushing, so we slice the second half
  // which represents the corrected chain from root to target
  return pass2.slice(pass2.length / 2, pass2.length);
};
