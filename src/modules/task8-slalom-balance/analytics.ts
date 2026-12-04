
import type {
  Landmark,
  WeightShiftData,
  MovementDirection,
  BalanceAnalytics,
} from './types';

/* =========================================
   TASK 08 - WEIGHT SHIFT CALCULATIONS
========================================= */

export interface WeightShiftResult extends WeightShiftData {
  smoothedDeltaX: number;
}

/**
 * Calculate lateral weight shifting using
 * the midpoint of the left and right hips.
 *
 * Ankle landmarks are not required because
 * they have low visibility in the camera.
 */
export function calculateWeightShift(
  landmarks: Landmark[]
): WeightShiftResult | null {
  if (!landmarks || landmarks.length < 25) {
    return null;
  }

  const leftHip = landmarks[23];
  const rightHip = landmarks[24];

  const requiredLandmarks = [leftHip, rightHip];

  const isVisible = requiredLandmarks.every(
    (point) =>
      point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      (point.visibility ?? 1) >= 0.4
  );

  if (!isVisible) {
    return null;
  }

  // Calculate the midpoint between both hips.
  const hipMidX = (leftHip.x + rightHip.x) / 2;

  // Compare hip position with camera centre.
  const deltaX = hipMidX - 0.5;

  // Keep the existing WeightShiftData structure.
  const ankleMidX = 0.5;

  let direction: MovementDirection = 'center';

  if (deltaX < -0.03) {
    direction = 'left';
  } else if (deltaX > 0.03) {
    direction = 'right';
  }

  return {
    hipMidX,
    ankleMidX,
    deltaX,
    direction,
    smoothedDeltaX: deltaX,
  };
}

/* =========================================
   TASK 08 - BALANCE ANALYTICS TRACKER
========================================= */

export class SlalomAnalyticsTracker {
  private smoothingFactor = 0.45;
  private smoothedDeltaX = 0;
  private isInitialized = false;

  private movementHistory: number[] = [];

  private maxDeltaX = -Infinity;
  private minDeltaX = Infinity;

  private leftShiftCount = 0;
  private rightShiftCount = 0;

  private previousDirection: MovementDirection = 'center';

  private readonly maxHistory = 100;

  /**
   * Smooth movement to avoid sudden jumps.
   */
  public smoothMovement(deltaX: number): number {
    if (!this.isInitialized) {
      this.smoothedDeltaX = deltaX;
      this.isInitialized = true;
    } else {
      this.smoothedDeltaX +=
        this.smoothingFactor *
        (deltaX - this.smoothedDeltaX);
    }

    return this.smoothedDeltaX;
  }

  /**
   * Update balance analytics.
   */
  public update(
    deltaX: number,
    fishCollected: number,
    totalFish: number
  ): BalanceAnalytics {
    let currentDirection: MovementDirection = 'center';

    if (deltaX < -0.03) {
      currentDirection = 'left';
    } else if (deltaX > 0.03) {
      currentDirection = 'right';
    }

    // Count directional transitions.
    if (
      currentDirection !== 'center' &&
      currentDirection !== this.previousDirection
    ) {
      if (currentDirection === 'left') {
        this.leftShiftCount++;
      } else {
        this.rightShiftCount++;
      }
    }

    this.previousDirection = currentDirection;

    // Maintain movement history.
    this.movementHistory.push(deltaX);

    if (this.movementHistory.length > this.maxHistory) {
      this.movementHistory.shift();
    }

    // Track movement range.
    this.maxDeltaX = Math.max(this.maxDeltaX, deltaX);
    this.minDeltaX = Math.min(this.minDeltaX, deltaX);

    const lateralAmplitude =
      this.maxDeltaX - this.minDeltaX;

    return {
      lateralAmplitude: Number(
        lateralAmplitude.toFixed(4)
      ),

      stabilityScore: this.calculateStability(),

      fishCollected,
      totalFish,

      symmetryScore: this.calculateSymmetry(),

      leftShiftCount: this.leftShiftCount,
      rightShiftCount: this.rightShiftCount,
    };
  }

  /**
   * Estimate movement smoothness.
   */
  private calculateStability(): number {
    if (this.movementHistory.length < 2) {
      return 0;
    }

    let totalVariation = 0;

    for (
      let i = 1;
      i < this.movementHistory.length;
      i++
    ) {
      totalVariation += Math.abs(
        this.movementHistory[i] -
          this.movementHistory[i - 1]
      );
    }

    const averageVariation =
      totalVariation /
      (this.movementHistory.length - 1);

    return Math.max(
      0,
      Math.min(
        100,
        Math.round(100 - averageVariation * 1000)
      )
    );
  }

  /**
   * Calculate left/right movement symmetry.
   */
  private calculateSymmetry(): number {
    const total =
      this.leftShiftCount + this.rightShiftCount;

    if (total === 0) {
      return 0;
    }

    const difference = Math.abs(
      this.leftShiftCount - this.rightShiftCount
    );

    return Math.round(
      (1 - difference / total) * 100
    );
  }

  /**
   * Reset all analytics.
   */
  public reset(): void {
    this.smoothedDeltaX = 0;
    this.isInitialized = false;

    this.movementHistory = [];

    this.maxDeltaX = -Infinity;
    this.minDeltaX = Infinity;

    this.leftShiftCount = 0;
    this.rightShiftCount = 0;

    this.previousDirection = 'center';
  }
}
