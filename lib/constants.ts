export const PUTER_WORKER_URL = import.meta.env.VITE_PUTER_WORKER_URL || "";

// Storage Paths
export const STORAGE_PATHS = {
    ROOT: "roomify",
    SOURCES: "roomify/sources",
    RENDERS: "roomify/renders",
} as const;

// Timing Constants (in milliseconds)
export const SHARE_STATUS_RESET_DELAY_MS = 1500;
export const PROGRESS_INCREMENT = 15;
export const REDIRECT_DELAY_MS = 600;
export const PROGRESS_INTERVAL_MS = 100;
export const PROGRESS_STEP = 5;

// UI Constants
export const GRID_OVERLAY_SIZE = "60px 60px";
export const GRID_COLOR = "#3B82F6";

// HTTP Status Codes
export const UNAUTHORIZED_STATUSES = [401, 403];

// Image Dimensions
export const IMAGE_RENDER_DIMENSION = 1024;

export const ROOMIFY_RENDER_PROMPT = `
CRITICAL INSTRUCTION - ABSOLUTE ZERO TEXT / NO LABELS:
1) **COMPLETELY ERASE ALL TEXT**: Do not render ANY letters, numbers, room labels (e.g. BEDROOM, KITCHEN, LIVING), dimensions, scale markers, watermarks, or annotations anywhere in the image.
2) **CONTINUOUS SURFACES**: Floors, walls, and grounds must be completely smooth and continuous where text or numbers existed in the original plan. Fill all text areas seamlessly with matching flooring materials.
3) **NO TYPOGRAPHY OR SYMBOLS**: Zero text, zero digits, zero alphabet characters anywhere in the final render.

TASK: Convert the input 2D floor plan into a photorealistic, top-down architectural render.

STRICT GEOMETRY & STRUCTURE:
- **GEOMETRY MATCH**: Extrude walls, doors, and windows strictly along the exact plan lines. Do not alter wall positions or room shapes.
- **TOP-DOWN ORTHOGRAPHIC**: Clean 90-degree straight top-down view. No tilted perspective angles.
- **MATERIALS & LIGHTING**: Realistic wooden/tiled floors, smooth painted walls, crisp edges, soft natural daylighting.
- **FURNITURE**: Place realistic 3D interior furniture strictly where icons/fixtures appear in the floor plan.
`.trim();

