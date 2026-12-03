// Every tuning number, colour and the track shape in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. Sunset Grand Prix is a top-down circuit racer: 4 cars, 3 laps.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race, and the checkpoint gates per lap (8 sectors: a lap only counts when the car
 *  has visited every sector, so cutting across the infield cannot bank a lap). */
export const TOTAL_LAPS = 3;
export const CHECKPOINTS = 8;

/** The circuit, as control points for a closed Catmull-Rom spline (clockwise, y down). The
 *  start/finish straight is the top straight, heading east. The shape is the race's signature:
 *  a long top straight, a fast right-hand kink, then the Sunset Hairpin — a tight 180-degree
 *  loop at the bottom-right that the cars brake hard for — a bottom sweeper and a climbing
 *  left side. No two legs run closer than the track is wide, so the loop never overlaps. */
export const TRACK_WIDTH = 110;
export const TRACK_POINTS = [
  [560, 118],
  [850, 108],
  [1020, 148],
  [1108, 258],
  [1102, 420],
  [1042, 556],
  [922, 612],
  [828, 522],
  [856, 428],
  [700, 438],
  [522, 472],
  [362, 542],
  [198, 518],
  [142, 378],
  [172, 218],
  [360, 132],
];

export const CAR = {
  length: 36,
  width: 20,
  /** Collision radius (a circle around the car's centre). */
  radius: 17,
  /** Top speed on the asphalt, in px/s. */
  maxSpeed: 460,
  /** Top speed on the grass/dirt: off-track is slow, never a shortcut. */
  offTrackMax: 175,
  accel: 330,
  brake: 640,
  reverseAccel: 260,
  reverseMax: 130,
  /** Plain drag, per second, on the racing line. */
  drag: 0.32,
  /** Extra drag on the grass. */
  offDrag: 0.9,
  /** Steering rate, rad/s, at full steering authority. */
  steerRate: 2.55,
  /** How fast sideways slide dies: high grip on asphalt, low while drifting. */
  grip: 7.5,
  driftGrip: 1.4,
};

/** px/s to km/h on the speedometer. */
export const KMH_PER_PX = 0.5;

/** Countdown lights: one lights every 0.8 s, then GO. */
export const COUNTDOWN_TIME = 2.4;
export const COUNTDOWN_STEP = 0.8;
/** How long the green GO! stays on screen after the lights go out. */
export const GO_FLASH = 0.9;

/** How far ahead, in px along the track, a driver aims; and how far ahead it reads a corner. */
export const AI = { lookahead: 130, cornerLookahead: 230 };

/** The four cars: the player starts 3rd on the grid, behind the two quicker rivals. Each car
 *  has its own silhouette (`shape`) so the field is told apart by outline, not just colour:
 *  the player's open-wheeler, AZURA's sleek GT, VIOLET's rounded coupe, MOSS's boxy stocker. */
export const CARS = [
  { name: 'AZURA', color: '#2fd4c4', dark: '#0f7d74', lane: -26, speedFactor: 1.0, shape: 'sleek' },
  { name: 'VIOLET', color: '#b678f2', dark: '#6b3aa8', lane: 26, speedFactor: 0.95, shape: 'round' },
  { name: 'YOU', color: '#ffb020', dark: '#b97a06', lane: -26, speedFactor: 1.0, shape: 'f1' },
  { name: 'MOSS', color: '#7ddc4f', dark: '#4a8f2a', lane: 26, speedFactor: 0.9, shape: 'boxy' },
];
export const PLAYER_INDEX = 2;

export const PALETTE = {
  backdrop: '#1c1430',
  grassTop: '#33502e',
  grassBottom: '#243d24',
  asphalt: '#33363f',
  asphaltEdge: '#e8e2d0',
  centreLine: '#cfd2d8',
  kerbRed: '#d84a3a',
  kerbWhite: '#f2ede0',
  panel: 'rgba(16, 12, 28, 0.82)',
  panelBorder: '#ffb020',
  text: '#f5efe2',
  muted: '#b9b2a4',
  gold: '#ffb020',
  green: '#7ddc4f',
  red: '#e5534b',
  sun: '#ff9a3d',
  tree: '#1e3a20',
  treeLight: '#2f5a2e',
  dust: '#c9b18a',
  smoke: '#cfd2d8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-grand-prix.best';
