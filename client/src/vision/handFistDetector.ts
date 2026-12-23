/**
 * Pure closed-fist detector over MediaPipe HandLandmarker's 21 landmarks.
 * Uses curl ratio = avg(dist(tip, wrist) / dist(mcp, wrist)) across the 4 main
 * fingers (index, middle, ring, pinky) with per-hand hysteresis.
 */

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface PoseWristRef {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface SingleHandState {
  detected: boolean;
  isFist: boolean;
  curlRatio: number;
  wrist: HandLandmark | null;
  landmarks: HandLandmark[] | null;
}

export interface TwoHandsFistState {
  left: SingleHandState;
  right: SingleHandState;
  detectedCount: number;
  fistsEngaged: boolean;
}

const FINGER_PAIRS: Array<[mcpIdx: number, tipIdx: number]> = [
  [5, 8],   // Index
  [9, 12],  // Middle
  [13, 16], // Ring
  [17, 20], // Pinky
];

const POSE_LEFT_WRIST = 15;
const POSE_RIGHT_WRIST = 16;

function dist3(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);
}

/**
 * Computes average finger extension ratio for a 21-point hand.
 * Open palm is typically ~1.65..2.1; closed fist is typically ~0.75..1.18.
 */
export function computeHandCurlRatio(hand: HandLandmark[]): number {
  if (!hand || hand.length < 21) return 2.0;
  const wrist = hand[0];
  let sum = 0;
  for (const [mcpIdx, tipIdx] of FINGER_PAIRS) {
    const mcpDist = Math.max(1e-4, dist3(hand[mcpIdx], wrist));
    const tipDist = dist3(hand[tipIdx], wrist);
    sum += tipDist / mcpDist;
  }
  return sum / FINGER_PAIRS.length;
}

function emptyHand(): SingleHandState {
  return {
    detected: false,
    isFist: false,
    curlRatio: 2.0,
    wrist: null,
    landmarks: null,
  };
}

export class HandFistTracker {
  private prevLeftFist = false;
  private prevRightFist = false;

  reset(): void {
    this.prevLeftFist = false;
    this.prevRightFist = false;
  }

  update(
    hands: HandLandmark[][] | null | undefined,
    handedness: Array<Array<{ categoryName?: string }>> | null | undefined,
    poseLandmarks: PoseWristRef[] | null | undefined,
    threshold = 1.22,
  ): TwoHandsFistState {
    if (!hands || hands.length === 0) {
      this.prevLeftFist = false;
      this.prevRightFist = false;
      return {
        left: emptyHand(),
        right: emptyHand(),
        detectedCount: 0,
        fistsEngaged: false,
      };
    }

    const releaseThreshold = threshold * 1.12;
    const pLeft = poseLandmarks?.[POSE_LEFT_WRIST];
    const pRight = poseLandmarks?.[POSE_RIGHT_WRIST];
    const hasPoseLeft = Boolean(pLeft && (pLeft.visibility ?? 1) >= 0.25);
    const hasPoseRight = Boolean(pRight && (pRight.visibility ?? 1) >= 0.25);

    let assignedLeft: HandLandmark[] | null = null;
    let assignedRight: HandLandmark[] | null = null;

    // Assign each detected hand to subject 'left' or 'right'
    const candidates = hands.slice(0, 2).map((lm, idx) => {
      const wrist = lm[0];
      const cat = handedness?.[idx]?.[0]?.categoryName?.toLowerCase();
      const dLeft = hasPoseLeft && pLeft ? Math.hypot(wrist.x - pLeft.x, wrist.y - pLeft.y) : Infinity;
      const dRight = hasPoseRight && pRight ? Math.hypot(wrist.x - pRight.x, wrist.y - pRight.y) : Infinity;
      return { lm, wrist, cat, dLeft, dRight };
    });

    if (candidates.length === 2 && (hasPoseLeft || hasPoseRight)) {
      const c0 = candidates[0];
      const c1 = candidates[1];
      const directCost = c0.dLeft + c1.dRight;
      const swappedCost = c0.dRight + c1.dLeft;
      if (Number.isFinite(directCost) && Number.isFinite(swappedCost)) {
        if (directCost <= swappedCost) {
          assignedLeft = c0.lm;
          assignedRight = c1.lm;
        } else {
          assignedLeft = c1.lm;
          assignedRight = c0.lm;
        }
      }
    }

    if (!assignedLeft && !assignedRight) {
      for (const c of candidates) {
        let side: 'left' | 'right';
        if (Number.isFinite(c.dLeft) || Number.isFinite(c.dRight)) {
          side = c.dLeft <= c.dRight ? 'left' : 'right';
        } else if (c.cat === 'left' || c.cat === 'right') {
          side = c.cat;
        } else {
          // Fallback: subject left appears on right side of unmirrored frame (higher x)
          side = c.wrist.x >= 0.5 ? 'left' : 'right';
        }

        if (side === 'left' && !assignedLeft) {
          assignedLeft = c.lm;
        } else if (side === 'right' && !assignedRight) {
          assignedRight = c.lm;
        } else if (!assignedLeft) {
          assignedLeft = c.lm;
        } else if (!assignedRight) {
          assignedRight = c.lm;
        }
      }
    }

    const evaluateHand = (lm: HandLandmark[] | null, wasFist: boolean): SingleHandState => {
      if (!lm || lm.length < 21) return emptyHand();
      const curlRatio = computeHandCurlRatio(lm);
      const isFist = wasFist ? curlRatio <= releaseThreshold : curlRatio <= threshold;
      return {
        detected: true,
        isFist,
        curlRatio,
        wrist: lm[0],
        landmarks: lm,
      };
    };

    const left = evaluateHand(assignedLeft, this.prevLeftFist);
    const right = evaluateHand(assignedRight, this.prevRightFist);

    this.prevLeftFist = left.isFist;
    this.prevRightFist = right.isFist;

    const detectedCount = (left.detected ? 1 : 0) + (right.detected ? 1 : 0);
    const fistsEngaged =
      detectedCount >= 2 ? left.isFist && right.isFist : left.isFist || right.isFist;

    return {
      left,
      right,
      detectedCount,
      fistsEngaged,
    };
  }
}
