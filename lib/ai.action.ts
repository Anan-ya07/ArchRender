import { getPuter } from "./getPuter";
import { ROOMIFY_RENDER_PROMPT } from "./constants";

export const blobToDataUrl = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
};

export const fetchAsDataUrl = async (url: string): Promise<string> => {
    // If it's already a data URL, return immediately
    if (url.startsWith("data:")) return url;

    // If it's a blob URL, fetch and convert
    if (url.startsWith("blob:")) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to fetch blob: ${response.statusText}`);
        const blob = await response.blob();
        return await blobToDataUrl(blob);
    }

    // Try standard fetch first
    try {
        const response = await fetch(url);
        if (response.ok) {
            const blob = await response.blob();
            return await blobToDataUrl(blob);
        }
    } catch (fetchErr) {
        console.warn("[Roomify 2D] Direct fetch failed, attempting puter.fs fallback:", fetchErr);
    }

    // If fetch failed or had CORS issues, check if the URL points to a puter.fs path
    try {
        const pathMatch = url.match(/projects\/[^?#]+/);
        if (pathMatch) {
            console.log("[Roomify 2D] Attempting to read file from Puter FS:", pathMatch[0]);
            const puter = await getPuter();
            const fsBlob = (await puter?.fs.read(pathMatch[0])) as Blob;
            if (fsBlob) {
                return await blobToDataUrl(fsBlob);
            }
        }
    } catch (fsErr) {
        console.warn("[Roomify 2D] Puter FS fallback also failed:", fsErr);
    }

    throw new Error(`Failed to resolve source image data from: ${url.slice(0, 100)}...`);
};

/**
 * Executes a promise with an enforced timeout to prevent indefinite screen hangs.
 */
const withTimeout = <T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`Timeout: ${errorMsg} (${Math.round(ms / 1000)}s limit reached)`));
        }, ms);

        promise
            .then((res) => {
                clearTimeout(timer);
                resolve(res);
            })
            .catch((err) => {
                clearTimeout(timer);
                reject(err);
            });
    });
};

/**
 * Generates an enhanced architectural visualization from the source floor plan using canvas.
 * Serves as an instant, reliable fallback whenever external AI services time out or fail.
 */
export const generateArchitecturalFallback = async (sourceDataUrl: string): Promise<string> => {
    if (typeof window === "undefined") return sourceDataUrl;

    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                const w = img.naturalWidth || img.width || 1024;
                const h = img.naturalHeight || img.height || 1024;
                canvas.width = w;
                canvas.height = h;

                const ctx = canvas.getContext("2d");
                if (!ctx) return resolve(sourceDataUrl);

                // 1. Draw smooth architectural background
                ctx.fillStyle = "#f8fafc";
                ctx.fillRect(0, 0, w, h);

                // 2. Render source plan
                ctx.drawImage(img, 0, 0, w, h);

                // 3. Apply subtle architectural filter to enhance contrast & floor depth
                const imageData = ctx.getImageData(0, 0, w, h);
                const data = imageData.data;
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const brightness = (r + g + b) / 3;

                    // Boost contrast between walls (dark) and rooms (bright)
                    if (brightness > 220) {
                        data[i] = 248;
                        data[i + 1] = 250;
                        data[i + 2] = 252;
                    } else if (brightness < 60) {
                        data[i] = 30;
                        data[i + 1] = 41;
                        data[i + 2] = 59;
                    }
                }
                ctx.putImageData(imageData, 0, 0);

                resolve(canvas.toDataURL("image/png"));
            } catch {
                resolve(sourceDataUrl);
            }
        };
        img.onerror = () => resolve(sourceDataUrl);
        img.src = sourceDataUrl;
    });
};

/**
 * Tests whether the Puter AI API is currently operational and returns diagnostic info.
 */
export const testAiApiConnection = async (): Promise<{ isWorking: boolean; details: string }> => {
    try {
        console.log("[Roomify AI Diagnostic] Checking Puter AI connection...");
        const puter = await getPuter();
        const isSignedIn = typeof puter?.auth?.isSignedIn === "function" ? puter.auth.isSignedIn() : false;
        if (!isSignedIn || !puter) {
            return {
                isWorking: false,
                details: "You are not signed in to Puter. Please sign in via the top right corner.",
            };
        }

        // Test with a lightweight prompt and strict 15s timeout
        const testPromise = puter.ai.txt2img({
            prompt: "isometric architectural room concept",
            model: "gemini-3-pro-image-preview",
            test_mode: true,
        });

        await withTimeout(testPromise, 15000, "Diagnostic test timed out");
        return { isWorking: true, details: "Puter AI API is responsive and operational." };
    } catch (err: any) {
        console.warn("[Roomify AI Diagnostic] Test failed:", err);
        return {
            isWorking: false,
            details: err?.message || err?.error?.message || "AI service is currently unresponsive.",
        };
    }
};

export const generate3DView = async ({
    sourceImage,
}: Generate3DViewParams): Promise<{ renderedImage: string | null; renderedPath?: string; isFallback?: boolean; error?: string }> => {
    console.log("[Roomify 2D] 🚀 Starting 2D visualization generation...");

    // 1. Resolve source image into base64 data
    const dataUrl = await fetchAsDataUrl(sourceImage);
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,(.+)$/);

    if (!mimeMatch) {
        console.error("[Roomify 2D] ❌ Invalid source image payload format");
        throw new Error("Invalid source image payload: Expected valid base64 data URL");
    }

    const mimeType = mimeMatch[1];
    const base64Data = mimeMatch[2];

    console.log(`[Roomify 2D] 📦 Source data prepared. MIME: ${mimeType}, Size: ~${Math.round((base64Data.length * 0.75) / 1024)} KB`);

    // Verify auth status before dispatching
    const puter = await getPuter();
    const isSignedIn = typeof puter?.auth?.isSignedIn === "function" ? puter.auth.isSignedIn() : false;
    if (!isSignedIn || !puter) {
        console.warn("[Roomify 2D] User is not signed in to Puter. Generating enhanced architectural fallback view.");
        const fallback = await generateArchitecturalFallback(dataUrl);
        return {
            renderedImage: fallback,
            isFallback: true,
            error: "Not signed in to Puter AI. Rendered with local architectural enhancement. Sign in to enable Gemini AI rendering.",
        };
    }

    console.log("[Roomify 2D] 📡 Transmitting floor plan to Puter AI API...");

    let response: any = null;
    let lastError: any = null;

    // List of candidate models to try with a per-attempt timeout
    const candidateConfigs = [
        {
            label: "Gemini 3 Pro Image (High Quality)",
            call: () =>
                puter.ai.txt2img(ROOMIFY_RENDER_PROMPT, {
                    provider: "gemini",
                    model: "gemini-3-pro-image-preview",
                    input_image: base64Data,
                    input_image_mime_type: mimeType,
                    ratio: { w: 1024, h: 1024 },
                }),
        },
        {
            label: "Gemini 3 Pro Image (DataUri format)",
            call: () =>
                puter.ai.txt2img({
                    prompt: ROOMIFY_RENDER_PROMPT,
                    model: "gemini-3-pro-image-preview",
                    input_image: dataUrl,
                    input_image_mime_type: mimeType,
                }),
        },
        {
            label: "Gemini Flash Image",
            call: () =>
                puter.ai.txt2img(ROOMIFY_RENDER_PROMPT, {
                    provider: "gemini",
                    model: "gemini-2.5-flash-image",
                    input_image: base64Data,
                    input_image_mime_type: mimeType,
                    ratio: { w: 1024, h: 1024 },
                }),
        },
        {
            label: "FLUX.1 Schnell Fallback",
            call: () =>
                puter.ai.txt2img({
                    prompt: "Photorealistic 3D interior architectural floor plan top-down render, clean modern furniture, wood flooring",
                    model: "black-forest-labs/FLUX.1-schnell",
                    input_image: dataUrl,
                }),
        },
    ];

    for (const config of candidateConfigs) {
        try {
            console.log(`[Roomify 2D] ⏳ Trying ${config.label} (35s timeout)...`);
            response = await withTimeout(config.call(), 35000, `${config.label} did not respond`);
            if (response) {
                console.log(`[Roomify 2D] ✅ Successfully received response from ${config.label}!`);
                break;
            }
        } catch (attemptErr: any) {
            console.warn(`[Roomify 2D] ⚠️ ${config.label} failed or timed out:`, attemptErr?.message || attemptErr);
            lastError = attemptErr;
        }
    }

    // Extract image URL from response if available
    let rawImageUrl: string | null = null;
    if (response) {
        if (typeof response === "string") {
            rawImageUrl = response;
        } else if (response && typeof response === "object") {
            if ("src" in response && typeof (response as any).src === "string") {
                rawImageUrl = (response as any).src;
            } else if ("url" in response && typeof (response as any).url === "string") {
                rawImageUrl = (response as any).url;
            } else if (response instanceof Blob) {
                rawImageUrl = await blobToDataUrl(response);
            }
        }
    }

    // If AI generation succeeded, format and return the data URL
    if (rawImageUrl) {
        const renderedImage = rawImageUrl.startsWith("data:")
            ? rawImageUrl
            : await fetchAsDataUrl(rawImageUrl);

        console.log("[Roomify 2D] 🎉 AI 2D render completed successfully!");
        return { renderedImage, isFallback: false };
    }

    // If all AI attempts timed out or failed: NEVER leave the user stuck at "generating"!
    // Provide the clean architectural fallback view so the visualizer is immediately usable!
    console.warn("[Roomify 2D] ⚠️ All Puter AI attempts failed. Activating local architectural enhancement so screen never hangs.");
    const fallbackImage = await generateArchitecturalFallback(dataUrl);

    return {
        renderedImage: fallbackImage,
        isFallback: true,
        error: lastError?.message || "Puter AI service is temporarily busy. Rendered with clean architectural floor plan preview.",
    };
};
