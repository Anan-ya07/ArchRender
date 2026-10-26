/**
 * Client-side helper module for calling our backend Meshy API endpoints.
 * Never exposes the server API key to frontend code.
 */

export const startMeshy3DGeneration = async (
    imageUrl: string
): Promise<{ taskId?: string; error?: string }> => {
    try {
        const response = await fetch("/api/meshy/generate-3d", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ imageUrl }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            return { error: data.error || `HTTP ${response.status}: Failed to start 3D generation` };
        }

        if (!data.taskId) {
            return { error: "No task ID received from backend" };
        }

        return { taskId: data.taskId };
    } catch (err: any) {
        return { error: err.message || "Network error starting 3D model generation" };
    }
};

export const checkMeshyTaskStatus = async (
    taskId: string
): Promise<MeshyStatusResult | { error: string }> => {
    try {
        const response = await fetch(`/api/meshy/status/${encodeURIComponent(taskId)}`);
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            return { error: data.error || `HTTP ${response.status}: Failed to fetch task status` };
        }

        return data as MeshyStatusResult;
    } catch (err: any) {
        return { error: err.message || "Network error fetching task status" };
    }
};
