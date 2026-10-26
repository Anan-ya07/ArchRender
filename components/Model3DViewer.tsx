import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Loader2, RefreshCw, AlertTriangle } from "lucide-react";
import Button from "./ui/Button";

export interface Model3DViewerHandle {
    resetView: () => void;
}

interface Model3DViewerProps {
    modelUrl: string;
    className?: string;
    onLoadComplete?: () => void;
    onError?: (message: string) => void;
}

const Model3DViewer = forwardRef<Model3DViewerHandle, Model3DViewerProps>(
    ({ modelUrl, className = "", onLoadComplete, onError }, ref) => {
        const containerRef = useRef<HTMLDivElement>(null);
        const controlsRef = useRef<OrbitControls | null>(null);
        const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
        const initialCameraPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 5, 10));
        const initialTarget = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));

        const [loading, setLoading] = useState(true);
        const [progress, setProgress] = useState(0);
        const [error, setError] = useState<string | null>(null);

        const resetView = () => {
            if (controlsRef.current && cameraRef.current) {
                cameraRef.current.position.copy(initialCameraPos.current);
                controlsRef.current.target.copy(initialTarget.current);
                controlsRef.current.update();
            }
        };

        useImperativeHandle(ref, () => ({
            resetView,
        }));

        useEffect(() => {
            if (!containerRef.current || !modelUrl) return;

            const container = containerRef.current;
            setLoading(true);
            setProgress(0);
            setError(null);

            // 1. Scene setup
            const scene = new THREE.Scene();
            scene.background = new THREE.Color(0xf4f4f5); // Tailwind zinc-100 neutral light background

            // 2. Camera setup
            const width = container.clientWidth || 800;
            const height = container.clientHeight || 500;
            const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
            camera.position.set(0, 5, 10);
            cameraRef.current = camera;

            // 3. Renderer setup
            const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
            renderer.setSize(width, height);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            renderer.outputColorSpace = THREE.SRGBColorSpace;

            // Clear existing canvas children if any
            while (container.firstChild) {
                container.removeChild(container.firstChild);
            }
            container.appendChild(renderer.domElement);

            // 4. Lighting setup for architectural visualization
            const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
            scene.add(ambientLight);

            const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.8);
            dirLight1.position.set(10, 20, 15);
            dirLight1.castShadow = true;
            dirLight1.shadow.mapSize.width = 2048;
            dirLight1.shadow.mapSize.height = 2048;
            dirLight1.shadow.bias = -0.0001;
            scene.add(dirLight1);

            const dirLight2 = new THREE.DirectionalLight(0x90b0ff, 0.6);
            dirLight2.position.set(-10, 10, -10);
            scene.add(dirLight2);

            const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
            hemiLight.position.set(0, 20, 0);
            scene.add(hemiLight);

            // Grid helper ground plane for spatial orientation
            const gridHelper = new THREE.GridHelper(20, 20, 0xd1d5db, 0xe5e7eb);
            gridHelper.position.y = -0.01;
            scene.add(gridHelper);

            // 5. Controls setup
            const controls = new OrbitControls(camera, renderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.05;
            controls.maxPolarAngle = Math.PI / 2 + 0.05; // Slightly below horizon
            controls.minDistance = 0.5;
            controls.maxDistance = 100;
            controlsRef.current = controls;

            // 6. Setup GLTFLoader with DRACOLoader for compressed Meshy models
            const loader = new GLTFLoader();
            const dracoLoader = new DRACOLoader();
            dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
            loader.setDRACOLoader(dracoLoader);

            let loadedModel: THREE.Group | null = null;

            // Use proxied model URL to bypass browser CORS / token restrictions
            const fetchUrl = modelUrl.startsWith("http")
                ? `/api/meshy/proxy-model?url=${encodeURIComponent(modelUrl)}`
                : modelUrl;

            loader.load(
                fetchUrl,
                (gltf) => {
                    loadedModel = gltf.scene;

                    // Compute bounding box to center and scale camera
                    const box = new THREE.Box3().setFromObject(loadedModel);
                    const center = box.getCenter(new THREE.Vector3());
                    const size = box.getSize(new THREE.Vector3());

                    // Center model geometry
                    loadedModel.position.x -= center.x;
                    loadedModel.position.y -= box.min.y; // Sit flat on grid floor
                    loadedModel.position.z -= center.z;

                    // Calculate ideal camera position
                    const maxDim = Math.max(size.x, size.y, size.z);
                    const fov = camera.fov * (Math.PI / 180);
                    let cameraDistance = Math.abs(maxDim / Math.sin(fov / 2)) * 1.3;
                    cameraDistance = Math.max(cameraDistance, 3);

                    initialCameraPos.current.set(cameraDistance * 0.7, cameraDistance * 0.7, cameraDistance);
                    initialTarget.current.set(0, size.y / 2, 0);

                    camera.position.copy(initialCameraPos.current);
                    controls.target.copy(initialTarget.current);
                    controls.update();

                    // Enable shadow casting & receiving on meshes
                    loadedModel.traverse((child) => {
                        if ((child as THREE.Mesh).isMesh) {
                            child.castShadow = true;
                            child.receiveShadow = true;
                        }
                    });

                    scene.add(loadedModel);
                    setLoading(false);
                    if (onLoadComplete) onLoadComplete();
                },
                (xhr) => {
                    if (xhr.lengthComputable && xhr.total > 0) {
                        const pct = Math.round((xhr.loaded / xhr.total) * 100);
                        setProgress(pct);
                    }
                },
                (err) => {
                    console.error("[Model3DViewer] Error loading GLB model:", err);
                    const errMsg = err instanceof Error ? err.message : "Failed to load 3D model asset from proxy.";
                    setError(errMsg);
                    setLoading(false);
                    if (onError) onError(errMsg);
                }
            );

            // 7. Animation Loop
            let animationFrameId: number;
            const animate = () => {
                animationFrameId = requestAnimationFrame(animate);
                controls.update();
                renderer.render(scene, camera);
            };
            animate();

            // 8. Resize Observer
            const resizeObserver = new ResizeObserver(() => {
                if (!container) return;
                const newWidth = container.clientWidth;
                const newHeight = container.clientHeight;
                if (newWidth > 0 && newHeight > 0) {
                    camera.aspect = newWidth / newHeight;
                    camera.updateProjectionMatrix();
                    renderer.setSize(newWidth, newHeight);
                }
            });
            resizeObserver.observe(container);

            // 9. Clean up resources
            return () => {
                cancelAnimationFrame(animationFrameId);
                resizeObserver.disconnect();
                controls.dispose();
                dracoLoader.dispose();

                if (loadedModel) {
                    loadedModel.traverse((child) => {
                        if ((child as THREE.Mesh).isMesh) {
                            const mesh = child as THREE.Mesh;
                            mesh.geometry?.dispose();
                            if (Array.isArray(mesh.material)) {
                                mesh.material.forEach((m) => m.dispose());
                            } else if (mesh.material) {
                                mesh.material.dispose();
                            }
                        }
                    });
                }

                renderer.dispose();
                if (container.contains(renderer.domElement)) {
                    container.removeChild(renderer.domElement);
                }
            };
        }, [modelUrl]);

        return (
            <div className={`relative w-full h-[480px] bg-zinc-100 rounded-xl overflow-hidden border border-zinc-200 ${className}`}>
                {/* Canvas Container */}
                <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

                {/* Overlay Controls */}
                {!loading && !error && (
                    <div className="absolute top-4 right-4 flex items-center gap-2 bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-zinc-200/80 shadow-sm z-10">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={resetView}
                            className="text-xs text-zinc-700 hover:text-black flex items-center gap-1.5 h-8 px-2"
                            title="Reset camera orientation"
                        >
                            <RefreshCw className="w-3.5 h-3.5" /> Reset View
                        </Button>
                    </div>
                )}

                {/* Helper hint */}
                {!loading && !error && (
                    <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md text-white px-3 py-1.5 rounded-full text-xs font-medium tracking-wide z-10 pointer-events-none">
                        Rotate: Drag • Zoom: Scroll • Pan: Right-Click Drag
                    </div>
                )}

                {/* Loading State Overlay */}
                {loading && (
                    <div className="absolute inset-0 bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center z-20 gap-3">
                        <div className="relative flex items-center justify-center">
                            <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
                        </div>
                        <div className="flex flex-col items-center gap-1">
                            <span className="text-sm font-semibold text-zinc-800">
                                Loading 3D Model...
                            </span>
                            {progress > 0 && (
                                <span className="text-xs text-zinc-500 font-mono">
                                    {progress}%
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* Error State Overlay */}
                {error && (
                    <div className="absolute inset-0 bg-zinc-50 flex flex-col items-center justify-center p-6 text-center z-20">
                        <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3">
                            <AlertTriangle className="w-6 h-6" />
                        </div>
                        <h4 className="text-base font-bold text-zinc-900 mb-1">
                            3D Model Display Error
                        </h4>
                        <p className="text-sm text-zinc-600 max-w-md mb-4 font-mono text-xs bg-zinc-100 p-2 rounded border border-zinc-200">
                            {error}
                        </p>
                    </div>
                )}
            </div>
        );
    }
);

Model3DViewer.displayName = "Model3DViewer";

export default Model3DViewer;
