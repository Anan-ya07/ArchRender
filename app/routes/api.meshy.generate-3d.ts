import type { ActionFunctionArgs } from "react-router";
import { createMeshyTask } from "../../lib/meshy.service";

export async function action({ request }: ActionFunctionArgs) {
    if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    try {
        const body = await request.json();
        const { imageUrl } = body || {};

        if (!imageUrl || typeof imageUrl !== "string") {
            return Response.json({ error: "Invalid or missing imageUrl parameter" }, { status: 400 });
        }

        const result = await createMeshyTask(imageUrl);
        return Response.json({ taskId: result.taskId, status: "PENDING" });
    } catch (error: any) {
        console.error("[API /api/meshy/generate-3d] Internal Error:", error?.message || error);
        return Response.json(
            { error: error?.message || "Failed to create 3D model generation task" },
            { status: 500 }
        );
    }
}
