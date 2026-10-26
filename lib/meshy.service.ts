const MESHY_BASE_URL = "https://api.meshy.ai/openapi/v1/image-to-3d";

export interface MeshyCreateTaskResult {
    taskId: string;
}

export interface MeshyStatusResult {
    id: string;
    status: "PENDING" | "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "EXPIRED";
    progress: number;
    modelUrl?: string;
    thumbnailUrl?: string;
    error?: string;
}

/**
 * Creates an Image-to-3D task using Meshy API (Server-side only).
 * Ensures MESHY_API_KEY is kept secure on the backend.
 */
export async function createMeshyTask(imageUrl: string): Promise<MeshyCreateTaskResult> {
    const apiKey = process.env.MESHY_API_KEY;
    if (!apiKey || apiKey === "your_meshy_api_key_here") {
        console.error("[Meshy Service] MESHY_API_KEY environment variable is not configured.");
        throw new Error("Meshy API key is not configured on the server.");
    }

    if (!imageUrl) {
        throw new Error("Image URL or base64 data is required for 3D generation.");
    }

    const payload = {
        image_url: imageUrl,
        enable_pbr: true,
        surface_mode: "hard",
    };

    let response = await fetch(MESHY_BASE_URL, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    // Fallback if OpenAPI route prefix differs
    if (!response.ok && response.status === 404) {
        const fallbackUrl = "https://api.meshy.ai/v1/image-to-3d";
        response = await fetch(fallbackUrl, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });
    }

    if (!response.ok) {
        const errorText = await response.text();
        console.error("[Meshy Service] API error creating task:", response.status, errorText);
        throw new Error(`Meshy API returned status ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const taskId = data.result || data.id || data.task_id;

    if (!taskId) {
        console.error("[Meshy Service] No task ID in response:", data);
        throw new Error("Meshy API did not return a valid task ID.");
    }

    return { taskId };
}

/**
 * Fetches current task status from Meshy API (Server-side only).
 */
export async function getMeshyTaskStatus(taskId: string): Promise<MeshyStatusResult> {
    const apiKey = process.env.MESHY_API_KEY;
    if (!apiKey || apiKey === "your_meshy_api_key_here") {
        console.error("[Meshy Service] MESHY_API_KEY environment variable is not configured.");
        throw new Error("Meshy API key is not configured on the server.");
    }

    let response = await fetch(`${MESHY_BASE_URL}/${taskId}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
        },
    });

    if (!response.ok && response.status === 404) {
        const fallbackUrl = `https://api.meshy.ai/v1/image-to-3d/${taskId}`;
        response = await fetch(fallbackUrl, {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
            },
        });
    }

    if (!response.ok) {
        const errorText = await response.text();
        console.error("[Meshy Service] API error checking status:", response.status, errorText);
        throw new Error(`Meshy API returned status ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    const rawStatus = (data.status || "PENDING").toUpperCase();
    let status: MeshyStatusResult["status"] = "PENDING";

    if (rawStatus === "SUCCEEDED" || rawStatus === "SUCCESS" || rawStatus === "COMPLETED") {
        status = "SUCCEEDED";
    } else if (rawStatus === "FAILED" || rawStatus === "ERROR") {
        status = "FAILED";
    } else if (rawStatus === "EXPIRED") {
        status = "EXPIRED";
    } else if (rawStatus === "IN_PROGRESS" || rawStatus === "PROCESSING") {
        status = "IN_PROGRESS";
    } else {
        status = "PENDING";
    }

    const progress = typeof data.progress === "number" ? data.progress : (status === "SUCCEEDED" ? 100 : 0);

    const modelUrl = data.model_urls?.glb || data.model_url || data.model_urls?.obj || undefined;
    const thumbnailUrl = data.thumbnail_url || undefined;
    const errorMsg = data.task_error?.message || data.message || undefined;

    return {
        id: data.id || taskId,
        status,
        progress,
        modelUrl,
        thumbnailUrl,
        error: errorMsg,
    };
}
