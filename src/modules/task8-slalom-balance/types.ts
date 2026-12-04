
/* =========================================
   TASK 08 - TOONY PENGUIN ICE SLIDE
   TypeScript Type Definitions
========================================= */

// Game status
export type GameStatus =
  | 'idle'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'completed';

// Movement direction
export type MovementDirection =
  | 'left'
  | 'right'
  | 'center';

// Body landmark coordinates
export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

// Pose tracking data
export interface PoseData {
  leftHip: Landmark;
  rightHip: Landmark;
  leftAnkle: Landmark;
  rightAnkle: Landmark;
}

// Weight shift measurements
export interface WeightShiftData {
  hipMidX: number;
  ankleMidX: number;
  deltaX: number;
  direction: MovementDirection;
}

// Penguin position
export interface PenguinPosition {
  x: number;
  y: number;
  targetX: number;
}

// Fish collectible
export interface Fish {
  id: number;
  x: number;
  y: number;
  collected: boolean;
}

// Ice obstacle
export interface IceObstacle {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

// Snow particle
export interface SnowParticle {
  id: number;
  x: number;
  y: number;
  size: number;
  speed: number;
}

// Game analytics
export interface BalanceAnalytics {
  lateralAmplitude: number;
  stabilityScore: number;
  fishCollected: number;
  totalFish: number;
  symmetryScore: number;
  leftShiftCount: number;
  rightShiftCount: number;
}

// Complete game session result
export interface GameSessionResult {
  duration: number;
  score: number;
  analytics: BalanceAnalytics;
  completedAt: string;
}

// Main game state
export interface SlalomGameState {
  status: GameStatus;
  score: number;
  penguin: PenguinPosition;
  fish: Fish[];
  obstacles: IceObstacle[];
  snowParticles: SnowParticle[];
  analytics: BalanceAnalytics;
  direction: MovementDirection;
}

// Default analytics values
export const INITIAL_ANALYTICS: BalanceAnalytics = {
  lateralAmplitude: 0,
  stabilityScore: 0,
  fishCollected: 0,
  totalFish: 0,
  symmetryScore: 0,
  leftShiftCount: 0,
  rightShiftCount: 0,
};

// Initial penguin position
export const INITIAL_PENGUIN_POSITION: PenguinPosition = {
  x: 50,
  y: 75,
  targetX: 50,
};
