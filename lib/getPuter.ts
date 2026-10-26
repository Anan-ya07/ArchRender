import type { Puter } from "@heyputer/puter.js";


let puterInstance: Puter;

export const getPuter = async (): Promise<Puter> => {
    if (!puterInstance && typeof window !== "undefined") {
        if (window.puter) {
            puterInstance = window.puter;
        } else {
            const { puter } = await import("@heyputer/puter.js");
            puterInstance = puter;
        }
    }
    return puterInstance;
};
