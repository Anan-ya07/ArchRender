import type { LoaderFunctionArgs } from "react-router";
import { getMeshyTaskStatus } from "../../lib/meshy.service";

export async function loader({ params }: LoaderFunctionArgs) {
    const { taskId } = params;

    if (!taskId) {
        return Response.json({ error: "Task ID parameter is required" }, { status: 400 });
    }

    try {
        const result = await getMeshyTaskStatus(taskId);
        return Response.json(result);
    } catch (error: any) {
        console.error(`[API /api/meshy/status/${taskId}] Internal Error:`, error?.message || error);
        return Response.json(
            { error: error?.message || "Failed to fetch Meshy task status" },
            { status: 500 }
        );
    }
}
