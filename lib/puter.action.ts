import { getPuter } from "./getPuter";
import { getOrCreateHostingConfig, uploadImageToHosting } from "./puter.hosting";
import { isHostedUrl } from "./utils";
import { PUTER_WORKER_URL } from "./constants";

export const signIn = async () => {
    const puter = await getPuter();
    return await puter?.auth.signIn();
};

export const signOut = async () => {
    const puter = await getPuter();
    return puter?.auth.signOut();
};

export const getCurrentUser = async () => {
    try {
        const puter = await getPuter();
        return (await puter?.auth.getUser()) || null;
    } catch {
        return null;
    }
};

export const createProject = async ({ item, visibility = "private" }: CreateProjectParams): Promise<DesignItem | null | undefined> => {
    const projectId = item.id;

    // Try hosting source & rendered images if available
    let hostedSource: { url: string } | null = null;
    let hostedRender: { url: string } | null = null;

    try {
        const hosting = await getOrCreateHostingConfig();
        if (hosting && projectId) {
            hostedSource = await uploadImageToHosting({ hosting, url: item.sourceImage, projectId, label: 'source' });
            if (item.renderedImage) {
                hostedRender = await uploadImageToHosting({ hosting, url: item.renderedImage, projectId, label: 'rendered' });
            }
        }
    } catch (hostingErr) {
        console.warn("[Roomify Project] Hosting upload had issue, preserving original image data:", hostingErr);
    }

    // Crucial: Fall back to original image data if hosting url is not available! Never discard user data!
    const resolvedSource = hostedSource?.url || item.sourceImage;
    const resolvedRender = hostedRender?.url || item.renderedImage;

    const {
        sourcePath: _sourcePath,
        renderedPath: _renderedPath,
        publicPath: _publicPath,
        ...rest
    } = item;

    const payload: DesignItem = {
        ...rest,
        sourceImage: resolvedSource,
        renderedImage: resolvedRender,
    };

    const puter = await getPuter();
    if (!puter) return payload;

    // 1. Try saving via Puter Worker if configured
    if (PUTER_WORKER_URL) {
        try {
            const response = await puter.workers.exec(`${PUTER_WORKER_URL}/api/projects/save`, {
                method: 'POST',
                body: JSON.stringify({
                    project: payload,
                    visibility
                })
            });

            if (response.ok) {
                const data = (await response.json()) as { project?: DesignItem | null };
                if (data?.project) return data.project;
            } else {
                console.warn("[Roomify Project] Worker save returned non-200, falling back to direct KV:", await response.text());
            }
        } catch (workerErr) {
            console.warn("[Roomify Project] Worker save failed, falling back to direct KV:", workerErr);
        }
    }

    // 2. Fallback to direct Puter KV storage
    try {
        await puter.kv.set(`roomify_project_${projectId}`, payload);
        console.log(`[Roomify Project] Saved project ${projectId} directly into Puter KV`);
        return payload;
    } catch (kvErr) {
        console.error("[Roomify Project] Failed to save project to KV:", kvErr);
        return payload; // Return payload in memory so UI still works smoothly
    }
};

export const getProjects = async (): Promise<DesignItem[]> => {
    const puter = await getPuter();
    if (!puter) return [];

    const sortByLatest = (list: DesignItem[]) => {
        return [...list].sort((a, b) => {
            const timeA = a.timestamp || Number(a.id) || 0;
            const timeB = b.timestamp || Number(b.id) || 0;
            return timeB - timeA;
        });
    };

    // 1. Try fetching via Puter Worker
    if (PUTER_WORKER_URL) {
        try {
            const response = await puter.workers.exec(`${PUTER_WORKER_URL}/api/projects/list`, { method: 'GET' });
            if (response.ok) {
                const data = (await response.json()) as { projects?: DesignItem[] | null };
                if (Array.isArray(data?.projects)) return sortByLatest(data.projects);
            }
        } catch (workerErr) {
            console.warn("[Roomify Project] Worker list failed, falling back to direct KV list:", workerErr);
        }
    }

    // 2. Direct Puter KV list fallback
    try {
        const items = await puter.kv.list('roomify_project_', true);
        if (Array.isArray(items)) {
            const list = items.map((entry: any) => entry.value || entry) as DesignItem[];
            return sortByLatest(list);
        }
    } catch (kvErr) {
        console.error("[Roomify Project] Direct KV list failed:", kvErr);
    }

    return [];
};

export const getProjectById = async ({ id }: { id: string }): Promise<DesignItem | null> => {
    console.log("[Roomify Project] Fetching project with ID:", id);
    const puter = await getPuter();
    if (!puter) return null;

    // 1. Try fetching via Puter Worker
    if (PUTER_WORKER_URL) {
        try {
            const response = await puter.workers.exec(
                `${PUTER_WORKER_URL}/api/projects/get?id=${encodeURIComponent(id)}`,
                { method: "GET" },
            );

            if (response.ok) {
                const data = (await response.json()) as { project?: DesignItem | null };
                if (data?.project) {
                    console.log("[Roomify Project] Fetched project from worker:", data.project);
                    return data.project;
                }
            } else {
                console.warn("[Roomify Project] Worker fetch returned non-200, trying direct KV:", await response.text());
            }
        } catch (workerErr) {
            console.warn("[Roomify Project] Worker fetch failed, trying direct KV:", workerErr);
        }
    }

    // 2. Fallback to direct Puter KV
    try {
        const item = (await puter.kv.get(`roomify_project_${id}`)) as DesignItem | null;
        if (item) {
            console.log("[Roomify Project] Fetched project from direct KV:", item);
            return item;
        }
    } catch (kvErr) {
        console.error("[Roomify Project] Direct KV fetch failed:", kvErr);
    }

    return null;
};

export const deleteProject = async ({ id }: { id: string }): Promise<boolean> => {
    const puter = await getPuter();
    if (!puter) return false;

    if (PUTER_WORKER_URL) {
        try {
            const response = await puter.workers.exec(
                `${PUTER_WORKER_URL}/api/projects/delete?id=${encodeURIComponent(id)}`,
                { method: "POST" }
            );

            if (response.ok) return true;
        } catch (workerErr) {
            console.warn("[Roomify Project] Worker delete failed, falling back to direct KV del:", workerErr);
        }
    }

    try {
        await puter.kv.del(`roomify_project_${id}`);
        return true;
    } catch {
        return false;
    }
};
