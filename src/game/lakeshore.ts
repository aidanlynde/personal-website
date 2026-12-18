// Stellisee trail samples in world metres. Place the pennant just beside the path.
export const SHORE = { x: 34, z: -63, radius: 8 };
export const shoreDistance = (x: number, z: number) => Math.hypot(x - SHORE.x, z - SHORE.z);
