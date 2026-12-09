
import { useEffect, useRef, useState } from 'react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
    Play,
    Pause,
    RotateCcw,
    Fish as FishIcon,
    Activity,
    Snowflake,
    Trophy,
    MoveHorizontal,
} from 'lucide-react';

import {
    calculateWeightShift,
    SlalomAnalyticsTracker,
} from './analytics';

import type {
    BalanceAnalytics,
    Fish,
    IceObstacle,
    MovementDirection,
} from './types';

import { INITIAL_ANALYTICS } from './types';

import './slalomBalance.css';

const INITIAL_FISH: Fish[] = [
    { id: 1, x: 20, y: 15, collected: false },
    { id: 2, x: 75, y: -5, collected: false },
    { id: 3, x: 45, y: -25, collected: false },
    { id: 4, x: 85, y: -45, collected: false },
    { id: 5, x: 15, y: -65, collected: false },
];

const INITIAL_OBSTACLES: IceObstacle[] = [
    { id: 1, x: 60, y: -40, width: 9, height: 9 },
    { id: 2, x: 25, y: -90, width: 10, height: 10 },
];

export default function SlalomBalanceModule() {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const analyticsTrackerRef = useRef(
        new SlalomAnalyticsTracker()
    );

    const gameStatusRef = useRef(false);
    const directionRef = useRef<MovementDirection>('center');
    const penguinXRef = useRef(50);
    const scoreRef = useRef(0);

    // Store the player's neutral hip position for calibration.
    const neutralHipXRef = useRef<number | null>(null);
    const latestHipXRef = useRef<number | null>(null);

    const [gameStatus, setGameStatus] = useState<
        'idle' | 'playing' | 'paused' | 'completed'
    >('idle');

    const [score, setScore] = useState(0);
    const [penguinX, setPenguinX] = useState(50);

    const [fish, setFish] = useState<Fish[]>(INITIAL_FISH);
    const [obstacles, setObstacles] =
        useState<IceObstacle[]>(INITIAL_OBSTACLES);

    const [direction, setDirection] =
        useState<MovementDirection>('center');

    const [analytics, setAnalytics] =
        useState<BalanceAnalytics>(INITIAL_ANALYTICS);

    const [feedback, setFeedback] = useState(
        'Position yourself so both hips are visible to the camera.'
    );

    const [elapsedTime, setElapsedTime] = useState(0);

    const [cameraStatus, setCameraStatus] = useState<
        'idle' | 'starting' | 'active' | 'error'
    >('idle');

    const [cameraError, setCameraError] = useState('');

    const [trackerStatus, setTrackerStatus] = useState<
        'loading' | 'active' | 'error'
    >('loading');

    const [trackerError, setTrackerError] = useState('');

    const cameraStreamRef = useRef<MediaStream | null>(null);
    const poseLandmarkerRef = useRef<PoseLandmarker | null>(null);
    const animationFrameRef = useRef<number | null>(null);

    // Process pose landmarks and control penguin movement.
    const handlePoseFrame = (
        landmarks: Parameters<typeof calculateWeightShift>[0]
    ) => {
        if (!landmarks || landmarks.length < 33) {
            return;
        }

        const result = calculateWeightShift(landmarks);

        if (!result) {
            return;
        }

        latestHipXRef.current = result.hipMidX;

        // Compare current body position with calibrated centre.
        const neutralX = neutralHipXRef.current ?? result.hipMidX;
        const calibratedDeltaX = result.hipMidX - neutralX;

        // Keep a small dead zone to prevent camera jitter.
        const movementDeltaX =
            Math.abs(calibratedDeltaX) < 0.015
                ? 0
                : calibratedDeltaX;

        // Smooth movement only for performance analytics.
        const smoothed =
            analyticsTrackerRef.current.smoothMovement(movementDeltaX);

        // Detect direction using actual body movement.
        let currentDirection: MovementDirection = 'center';

        if (movementDeltaX < -0.02) {
            currentDirection = 'left';
        } else if (movementDeltaX > 0.02) {
            currentDirection = 'right';
        }

        directionRef.current = currentDirection;
        setDirection(currentDirection);

        if (gameStatusRef.current) {
            // Calculate penguin position directly from body movement.
            const targetX = Math.max(
                12,
                Math.min(88, 50 + movementDeltaX * 300)
            );

            // Follow the detected position with minimal delay.
            penguinXRef.current +=
                0.9 * (targetX - penguinXRef.current);

            setPenguinX(penguinXRef.current);

            // Keep analytics smooth.
            setAnalytics(
                analyticsTrackerRef.current.update(
                    smoothed,
                    scoreRef.current / 10,
                    16
                )
            );

            setFeedback(
                currentDirection === 'left'
                    ? 'Great! Penguin moving left!'
                    : currentDirection === 'right'
                        ? 'Great! Penguin moving right!'
                        : 'Keep a comfortable centred position.'
            );
        }
    };

    // Initialize camera and MediaPipe pose tracking.
    const startCamera = async () => {
        try {
            if (animationFrameRef.current !== null) {
                cancelAnimationFrame(animationFrameRef.current);
                animationFrameRef.current = null;
            }

            cameraStreamRef.current?.getTracks().forEach((track) => {
                track.stop();
            });

            cameraStreamRef.current = null;

            poseLandmarkerRef.current?.close();
            poseLandmarkerRef.current = null;

            setCameraStatus('starting');
            setCameraError('');
            setTrackerError('');
            setTrackerStatus('loading');

            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error(
                    'Camera access is not supported by this browser. Use HTTPS or localhost.'
                );
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'user',
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                },
                audio: false,
            });

            cameraStreamRef.current = stream;

            const video = videoRef.current;

            if (!video) {
                throw new Error('Camera video element was not found.');
            }

            video.srcObject = stream;
            await video.play();

            setCameraStatus('active');

            const vision = await FilesetResolver.forVisionTasks(
                'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
            );

            let landmarker: PoseLandmarker;

            try {
                // Try GPU for faster real-time tracking.
                landmarker = await PoseLandmarker.createFromOptions(
                    vision,
                    {
                        baseOptions: {
                            modelAssetPath:
                                'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
                            delegate: 'GPU',
                        },
                        runningMode: 'VIDEO',
                        numPoses: 1,
                    }
                );
            } catch {
                // Fall back to CPU if GPU is unavailable.
                landmarker = await PoseLandmarker.createFromOptions(
                    vision,
                    {
                        baseOptions: {
                            modelAssetPath:
                                'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
                            delegate: 'CPU',
                        },
                        runningMode: 'VIDEO',
                        numPoses: 1,
                    }
                );
            }


            poseLandmarkerRef.current = landmarker;

            setTrackerStatus('active');

            let lastVideoTime = -1;

            const detectFrame = () => {
                const currentVideo = videoRef.current;
                const currentLandmarker = poseLandmarkerRef.current;

                if (!currentVideo || !currentLandmarker) {
                    return;
                }

                if (
                    currentVideo.readyState >= 2 &&
                    currentVideo.currentTime !== lastVideoTime
                ) {
                    lastVideoTime = currentVideo.currentTime;

                    try {
                        const result = currentLandmarker.detectForVideo(
                            currentVideo,
                            performance.now()
                        );

                        const pose = result.landmarks?.[0];

                        if (pose) {
                            handlePoseFrame(
                                pose as unknown as Parameters<
                                    typeof calculateWeightShift
                                >[0]
                            );
                        }
                    } catch {
                        setTrackerError(
                            'Pose tracking stopped. Please retry.'
                        );

                        setTrackerStatus('error');
                        return;
                    }
                }

                animationFrameRef.current =
                    requestAnimationFrame(detectFrame);
            };

            animationFrameRef.current =
                requestAnimationFrame(detectFrame);

        } catch (error) {
            const message =
                error instanceof Error
                    ? error.message
                    : 'Unable to start the camera.';

            if (cameraStreamRef.current) {
                cameraStreamRef.current.getTracks().forEach((track) => {
                    track.stop();
                });

                cameraStreamRef.current = null;
            }

            setCameraStatus('error');
            setCameraError(message);

            setTrackerStatus('error');
            setTrackerError(
                'Pose tracking could not be initialized.'
            );
        }
    };

    // Keep the latest score available to the tracking callback.
    useEffect(() => {
        scoreRef.current = score;
    }, [score]);

    // Keep game status available inside MediaPipe callbacks.
    useEffect(() => {
        gameStatusRef.current = gameStatus === 'playing';
    }, [gameStatus]);

    // Start camera and pose detector when the game screen loads.
    useEffect(() => {
        void startCamera();

        return () => {
            if (animationFrameRef.current !== null) {
                cancelAnimationFrame(animationFrameRef.current);
            }

            cameraStreamRef.current?.getTracks().forEach((track) => {
                track.stop();
            });

            poseLandmarkerRef.current?.close();
        };

        // Camera should initialize only once when this component mounts.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Main gameplay loop.
    useEffect(() => {
        if (gameStatus !== 'playing') {
            return;
        }

        const interval = window.setInterval(() => {
            setElapsedTime((previous) => previous + 0.1);

            // Move fish and detect collection.
            setFish((previous) => {
                let nextFish = previous.map((item) => ({
                    ...item,
                    y: item.y + 1.2,
                }));

                nextFish = nextFish.map((item) => {
                    const isCollision =
                        !item.collected &&
                        item.y > 65 &&
                        item.y < 88 &&
                        Math.abs(item.x - penguinXRef.current) < 12;

                    if (isCollision) {
                        setScore((old) => old + 10);

                        setFeedback(
                            'Amazing! Golden fish collected! +10 points'
                        );

                        return {
                            ...item,
                            collected: true,
                        };
                    }

                    return item;
                });

                // Generate another fish after the current set is cleared.
                if (
                    nextFish.every(
                        (item) => item.y > 110 || item.collected
                    )
                ) {
                    const nextId =
                        Math.max(
                            0,
                            ...nextFish.map((item) => item.id)
                        ) + 1;

                    nextFish = [
                        ...nextFish.filter(
                            (item) => !item.collected
                        ),
                        {
                            id: nextId,
                            x: 15 + Math.random() * 70,
                            y: -15,
                            collected: false,
                        },
                    ];
                }

                return nextFish;
            });

            // Move ice obstacles and detect collisions.
            setObstacles((previous) => {
                let next = previous.map((item) => ({
                    ...item,
                    y: item.y + 1,
                }));

                const hitObstacle = next.some(
                    (item) =>
                        item.y > 65 &&
                        item.y < 88 &&
                        Math.abs(item.x - penguinXRef.current) <
                        item.width + 5
                );

                if (hitObstacle) {
                    setFeedback(
                        'Ice obstacle ahead! Shift gently to avoid it.'
                    );
                }

                // Add another obstacle when all obstacles leave the screen.
                if (next.every((item) => item.y > 110)) {
                    const nextId =
                        Math.max(
                            0,
                            ...next.map((item) => item.id)
                        ) + 1;

                    next = [
                        ...next,
                        {
                            id: nextId,
                            x: 15 + Math.random() * 70,
                            y: -25,
                            width: 9,
                            height: 9,
                        },
                    ];
                }

                return next;
            });
        }, 100);

        return () => window.clearInterval(interval);
    }, [gameStatus]);

    // Start or resume the game.
    const startGame = () => {
        if (
            cameraStatus !== 'active' ||
            trackerStatus !== 'active'
        ) {
            void startCamera();
            return;
        }

        if (
            gameStatus === 'idle' ||
            gameStatus === 'completed'
        ) {
            setScore(0);
            scoreRef.current = 0;

            setElapsedTime(0);

            setPenguinX(50);
            penguinXRef.current = 50;

            setFish(INITIAL_FISH);
            setObstacles(INITIAL_OBSTACLES);

            // Calibrate the player's current standing position.
            neutralHipXRef.current =
                latestHipXRef.current ?? 0.5;

            // Reset movement smoothing and analytics.
            analyticsTrackerRef.current.reset();
            setAnalytics(INITIAL_ANALYTICS);

            setDirection('center');
            directionRef.current = 'center';
        }

        setGameStatus('playing');
        gameStatusRef.current = true;

        setFeedback(
            'Game started! Shift your weight gently to move the penguin.'
        );
    };

    // Pause gameplay.
    const pauseGame = () => {
        gameStatusRef.current = false;

        setGameStatus('paused');

        setFeedback(
            'Game paused. Take a comfortable rest.'
        );
    };

    // Save session results and reset the game.
    const resetGame = () => {
        const results = {
            score,
            duration: elapsedTime,
            lateralAmplitude: analytics.lateralAmplitude,
            symmetryScore: analytics.symmetryScore,
            stabilityScore: analytics.stabilityScore,
            completedAt: new Date().toISOString(),
        };

        try {
            const previousResults = JSON.parse(
                localStorage.getItem('task8_results') || '[]'
            );

            const safeResults = Array.isArray(previousResults)
                ? previousResults
                : [];

            localStorage.setItem(
                'task8_results',
                JSON.stringify([...safeResults, results])
            );
        } catch {
            setFeedback('Could not save session results.');
        }

        gameStatusRef.current = false;

        setGameStatus('idle');

        setScore(0);
        scoreRef.current = 0;

        setElapsedTime(0);

        setPenguinX(50);
        penguinXRef.current = 50;

        setFish(INITIAL_FISH);
        setObstacles(INITIAL_OBSTACLES);

        setDirection('center');
        directionRef.current = 'center';

        // Clear the previous calibration.
        neutralHipXRef.current = null;
        latestHipXRef.current = null;

        analyticsTrackerRef.current.reset();
        setAnalytics(INITIAL_ANALYTICS);

        setFeedback('Session reset. Ready to play!');
    };

    const formatTime = (seconds: number) => {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = Math.floor(seconds % 60);

        return `${String(minutes).padStart(2, '0')}:${String(
            remainingSeconds
        ).padStart(2, '0')}`;
    };

    return (
        <div className="slalom-container">

            {/* HEADER */}
            <header className="slalom-header">
                <div>
                    <h2>
                        <Snowflake />
                        Toony Penguin Ice Slide
                    </h2>

                    <p>
                        Balance training through interactive weight shifting
                    </p>
                </div>

                <div className="slalom-header-score">
                    <Trophy />
                    <span>{score} Points</span>
                </div>
            </header>

            {/* MAIN GAME LAYOUT */}
            <div className="slalom-layout">

                {/* GAME PANEL */}
                <section className="slalom-game-panel">

                    <div className="slalom-game-toolbar">
                        <span>
                            {gameStatus === 'playing'
                                ? 'GAME IN PROGRESS'
                                : gameStatus === 'paused'
                                    ? 'GAME PAUSED'
                                    : 'READY TO PLAY'}
                        </span>

                        <span>{formatTime(elapsedTime)}</span>
                    </div>

                    {/* GAME VIEW */}
                    <div className="slalom-game-view">

                        {/* CAMERA */}
                        <video
                            ref={videoRef}
                            className="slalom-video"
                            playsInline
                            muted
                            autoPlay
                        />

                        <canvas
                            ref={canvasRef}
                            className="slalom-canvas"
                        />

                        {/* CAMERA AND TRACKING STATUS */}
                        {(cameraStatus === 'starting' ||
                            trackerStatus === 'loading') && (
                                <div
                                    style={{
                                        position: 'absolute',
                                        inset: 0,
                                        zIndex: 20,
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '10px',
                                        padding: '24px',
                                        textAlign: 'center',
                                        color: '#fff',
                                        background: 'rgba(10, 35, 60, 0.78)',
                                    }}
                                >
                                    <strong>
                                        Starting camera and pose tracking...
                                    </strong>

                                    <span>
                                        Please allow camera access and stand
                                        where your hips are visible.
                                    </span>
                                </div>
                            )}

                        {(cameraStatus === 'error' ||
                            trackerStatus === 'error') && (
                                <div
                                    style={{
                                        position: 'absolute',
                                        inset: 0,
                                        zIndex: 20,
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '12px',
                                        padding: '24px',
                                        textAlign: 'center',
                                        color: '#fff',
                                        background: 'rgba(10, 35, 60, 0.88)',
                                    }}
                                >
                                    <strong>
                                        {cameraStatus === 'error'
                                            ? 'Camera could not start'
                                            : 'Pose tracking error'}
                                    </strong>

                                    <span>
                                        {cameraStatus === 'error'
                                            ? cameraError
                                            : trackerError}
                                    </span>

                                    <button
                                        type="button"
                                        onClick={() => void startCamera()}
                                        style={{
                                            border: 0,
                                            borderRadius: '8px',
                                            padding: '10px 18px',
                                            cursor: 'pointer',
                                            fontWeight: 600,
                                        }}
                                    >
                                        Retry camera
                                    </button>
                                </div>
                            )}

                        {/* ICE SLIDE TRACK */}
                        <div className="slalom-track">

                            <div className="slalom-track-line line-left" />
                            <div className="slalom-track-line line-right" />

                            {/* SNOW PARTICLES */}
                            {Array.from({ length: 25 }).map(
                                (_, index) => (
                                    <span
                                        key={index}
                                        className="slalom-snow"
                                        style={{
                                            left: `${(index * 37) % 100}%`,
                                            animationDelay: `${(index % 8) * 0.5
                                                }s`,
                                        }}
                                    />
                                )
                            )}

                            {/* GOLDEN FISH */}
                            {fish
                                .filter((item) => !item.collected)
                                .map((item) => (
                                    <img
                                        key={item.id}
                                        src="/assets/task8/golden-fish.png"
                                        alt="Golden fish"
                                        className="slalom-fish"
                                        style={{
                                            left: `${item.x}%`,
                                            top: `${item.y}%`,
                                        }}
                                        draggable={false}
                                    />
                                ))}

                            {/* ICE OBSTACLES */}
                            {obstacles.map((item) => (
                                <img
                                    key={item.id}
                                    src="/assets/task8/ice-obstacle.png"
                                    alt="Ice obstacle"
                                    className="slalom-obstacle"
                                    style={{
                                        left: `${item.x}%`,
                                        top: `${item.y}%`,
                                    }}
                                    draggable={false}
                                />
                            ))}

                            {/* PENGUIN CHARACTER */}
                            <img
                                src={
                                    gameStatus === 'playing'
                                        ? '/assets/task8/penguin-slide.png'
                                        : '/assets/task8/penguin.png'
                                }
                                alt="Penguin character"
                                className="slalom-penguin"
                                style={{
                                    left: `${penguinX}%`,
                                }}
                                draggable={false}
                            />

                            {/* START / PAUSE OVERLAY */}
                            {gameStatus !== 'playing' && (
                                <div className="slalom-start-overlay">
                                    <div>
                                        <img
                                            src="/assets/task8/penguin.png"
                                            alt="Penguin"
                                            className="slalom-big-penguin"
                                        />

                                        <h3>
                                            {gameStatus === 'paused'
                                                ? 'Game Paused'
                                                : 'Ready for an Ice Adventure?'}
                                        </h3>

                                        <p>
                                            Shift your body left and right
                                            to steer the penguin!
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* FEEDBACK */}
                    <div className="slalom-feedback">
                        <Activity />
                        <span>{feedback}</span>
                    </div>

                    {/* GAME CONTROLS */}
                    <div className="slalom-controls">

                        {gameStatus !== 'playing' ? (
                            <button
                                className="slalom-btn primary"
                                onClick={startGame}
                            >
                                <Play size={18} />

                                {gameStatus === 'paused'
                                    ? 'Resume Game'
                                    : 'Start Game'}
                            </button>
                        ) : (
                            <button
                                className="slalom-btn primary"
                                onClick={pauseGame}
                            >
                                <Pause size={18} />
                                Pause
                            </button>
                        )}

                        <button
                            className="slalom-btn secondary"
                            onClick={resetGame}
                        >
                            <RotateCcw size={18} />
                            Reset
                        </button>
                    </div>

                    {/* MOVEMENT DIRECTION */}
                    <div className="slalom-direction">

                        <span
                            className={
                                direction === 'left' ? 'active' : ''
                            }
                        >
                            ← LEFT
                        </span>

                        <span
                            className={
                                direction === 'center' ? 'active' : ''
                            }
                        >
                            CENTER
                        </span>

                        <span
                            className={
                                direction === 'right' ? 'active' : ''
                            }
                        >
                            RIGHT →
                        </span>
                    </div>
                </section>

                {/* RIGHT DASHBOARD */}
                <aside className="slalom-dashboard">

                    <h3>
                        <Activity />
                        Balance Performance
                    </h3>

                    {/* LATERAL WEIGHT SHIFT */}
                    <div className="slalom-stat-card">
                        <div className="slalom-stat-icon blue">
                            <MoveHorizontal />
                        </div>

                        <div>
                            <span>Lateral Weight Shift</span>

                            <strong>
                                {analytics.lateralAmplitude.toFixed(3)}
                            </strong>

                            <small>
                                Normalized displacement
                            </small>
                        </div>
                    </div>

                    {/* STABILITY */}
                    <div className="slalom-stat-card">
                        <div className="slalom-stat-icon green">
                            <Activity />
                        </div>

                        <div>
                            <span>Movement Stability</span>

                            <strong>
                                {analytics.stabilityScore}%
                            </strong>

                            <small>
                                Movement smoothness estimate
                            </small>
                        </div>
                    </div>

                    {/* FISH COUNTER */}
                    <div className="slalom-stat-card">
                        <div className="slalom-stat-icon yellow">
                            <FishIcon />
                        </div>

                        <div>
                            <span>Fish Collected</span>

                            <strong>{score / 10}</strong>

                            <small>10 points per fish</small>
                        </div>
                    </div>

                    {/* SYMMETRY */}
                    <div className="slalom-stat-card">
                        <div className="slalom-stat-icon purple">
                            <MoveHorizontal />
                        </div>

                        <div>
                            <span>Slalom Symmetry</span>

                            <strong>
                                {analytics.symmetryScore}%
                            </strong>

                            <small>
                                Left / Right movement balance
                            </small>
                        </div>
                    </div>

                    {/* MOVEMENT SUMMARY */}
                    <div className="slalom-shift-summary">
                        <h4>Movement Summary</h4>

                        <div>
                            <span>Left shifts</span>

                            <strong>
                                {analytics.leftShiftCount}
                            </strong>
                        </div>

                        <div>
                            <span>Right shifts</span>

                            <strong>
                                {analytics.rightShiftCount}
                            </strong>
                        </div>
                    </div>

                    {/* TOTAL SCORE */}
                    <div className="slalom-score-card">
                        <Trophy />

                        <div>
                            <span>Total Game Score</span>
                            <strong>{score}</strong>
                        </div>
                    </div>

                </aside>
            </div>
        </div>
    );
}
