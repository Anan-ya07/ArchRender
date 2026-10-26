import type { LoaderFunctionArgs } from "react-router";

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url).searchParams.get("url");

    if (!url) {
        return new Response("Missing url parameter", { status: 400 });
    }

    try {
        const apiKey = process.env.MESHY_API_KEY;
        const headers: Record<string, string> = {};
        if (apiKey && apiKey !== "your_meshy_api_key_here") {
            headers["Authorization"] = `Bearer ${apiKey}`;
        }

        const response = await fetch(url, { headers });

        if (!response.ok) {
            console.error("[Proxy Model] Failed to fetch GLB asset:", response.status, response.statusText);
            return new Response(`Failed to fetch model asset: ${response.status} ${response.statusText}`, {
                status: response.status,
            });
        }

        const arrayBuffer = await response.arrayBuffer();

        return new Response(arrayBuffer, {
            status: 200,
            headers: {
                "Content-Type": response.headers.get("Content-Type") || "model/gltf-binary",
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "public, max-age=86400",
            },
        });
    } catch (err: any) {
        console.error("[Proxy Model] Error proxying GLB model:", err);
        return new Response(err?.message || "Internal Proxy Error", { status: 500 });
    }
}
