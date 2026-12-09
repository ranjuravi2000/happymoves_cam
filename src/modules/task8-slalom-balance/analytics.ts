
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
 * Calculate horizontal body movement using
 * shoulders and hips together.
 */
export function calculateWeightShift(
  landmarks: Landmark[]
): WeightShiftResult | null {
  if (!landmarks || landmarks.length < 25) {
    return null;
  }

  // Track shoulders and hips.
  const bodyPoints = [
    landmarks[11], // Left shoulder
    landmarks[12], // Right shoulder
    landmarks[23], // Left hip
    landmarks[24], // Right hip
  ];

  // Keep only visible body points.
  const visiblePoints = bodyPoints.filter(
    (point) =>
      point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      (point.visibility ?? 1) >= 0.4
  );

  if (visiblePoints.length < 2) {
    return null;
  }

  // Calculate the average horizontal body position.
  const bodyCenterX =
    visiblePoints.reduce(
      (total, point) => total + point.x,
      0
    ) / visiblePoints.length;

  // Compare body position with camera centre.
  const deltaX = bodyCenterX - 0.5;

  let direction: MovementDirection = 'center';

  if (deltaX < -0.03) {
    direction = 'left';
  } else if (deltaX > 0.03) {
    direction = 'right';
  }

  return {
    hipMidX: bodyCenterX,
    ankleMidX: bodyCenterX,
    deltaX,
    direction,
    smoothedDeltaX: deltaX,
  };
}

/* =========================================
   TASK 08 - BALANCE ANALYTICS TRACKER
========================================= */

export class SlalomAnalyticsTracker {
  private smoothingFactor = 0.8;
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
