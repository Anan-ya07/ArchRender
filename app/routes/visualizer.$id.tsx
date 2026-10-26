import { useLocation, useNavigate, useOutletContext, useParams } from "react-router";
import { useEffect, useRef, useState } from "react";
import { generate3DView, testAiApiConnection } from "../../lib/ai.action";
import { Box, Download, RefreshCcw, X, RotateCcw, AlertCircle, Loader2, Sparkles, Edit2, Check, Trash2, Activity, ShieldAlert } from "lucide-react";
import Button from "../../components/ui/Button";
import { createProject, getProjectById, deleteProject } from "../../lib/puter.action";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { startMeshy3DGeneration, checkMeshyTaskStatus } from "../../lib/meshy.action";
import Model3DViewer, { type Model3DViewerHandle } from "../../components/Model3DViewer";

const VisualizerId = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const locationState = location.state as {
        initialImage?: string;
        initialRendered?: string | null;
        name?: string;
        project?: DesignItem;
    } | null;

    const { userId, isSignedIn, signIn } = useOutletContext<AuthContext>();

    const hasInitialGenerated = useRef(false);
    const modelViewerRef = useRef<Model3DViewerHandle>(null);

    // Initialize project immediately from locationState if available to prevent blank screen delays
    const [project, setProject] = useState<DesignItem | null>(() => {
        if (locationState?.project) return locationState.project;
        if (locationState?.initialImage && id) {
            return {
                id,
                name: locationState.name || `Residence ${id}`,
                sourceImage: locationState.initialImage,
                renderedImage: locationState.initialRendered || undefined,
                timestamp: Date.now()
            };
        }
        return null;
    });

    const [isProjectLoading, setIsProjectLoading] = useState(() => !locationState?.project && !locationState?.initialImage);

    // 2D Generation State
    const [isProcessing, setIsProcessing] = useState(false);
    const [generationStep, setGenerationStep] = useState<string>("Analyzing floor plan layout...");
    const [generationError, setGenerationError] = useState<string | null>(null);
    const [currentImage, setCurrentImage] = useState<string | null>(() => locationState?.initialRendered || locationState?.project?.renderedImage || null);

    // API Diagnostics State
    const [diagResult, setDiagResult] = useState<{ isWorking: boolean; details: string } | null>(null);
    const [isTestingApi, setIsTestingApi] = useState(false);

    // Project Name Editing State
    const [projectName, setProjectName] = useState<string>(() => locationState?.name || locationState?.project?.name || (id ? `Residence ${id}` : ""));
    const [isEditingName, setIsEditingName] = useState(false);
    const [tempName, setTempName] = useState<string>(() => locationState?.name || locationState?.project?.name || (id ? `Residence ${id}` : ""));

    // 3D Meshy state
    const [is3DGenerating, setIs3DGenerating] = useState(false);
    const [meshyProgress, setMeshyProgress] = useState(0);
    const [meshyStatus, setMeshyStatus] = useState<"IDLE" | "GENERATING" | "SUCCEEDED" | "FAILED">("IDLE");
    const [meshyError, setMeshyError] = useState<string | null>(null);
    const [model3dUrl, setModel3dUrl] = useState<string | null>(null);
    const [viewerKey, setViewerKey] = useState(0);

    const handleBack = () => navigate('/');

    const handleExport = () => {
        const imageToExport = currentImage || project?.sourceImage;
        if (!imageToExport) return;

        const link = document.createElement('a');
        link.href = imageToExport;
        const safeTitle = (projectName || project?.name || `roomify-${id || 'design'}`)
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "-");
        link.download = `${safeTitle}-2d.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleDownload3DModel = async () => {
        if (!model3dUrl) return;

        try {
            const fetchUrl = model3dUrl.startsWith("http")
                ? `/api/meshy/proxy-model?url=${encodeURIComponent(model3dUrl)}`
                : model3dUrl;

            const response = await fetch(fetchUrl);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            const safeTitle = (projectName || project?.name || `roomify-${id || 'design'}`)
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "-");
            link.download = `${safeTitle}-3d.glb`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error("Failed to download 3D model:", err);
        }
    };

    const handleReload3DViewer = () => {
        if (modelViewerRef.current) {
            modelViewerRef.current.resetView();
        }
        setViewerKey((prev) => prev + 1);
    };

    const handleSaveProjectName = async () => {
        const trimmed = tempName.trim();
        if (!trimmed) {
            setIsEditingName(false);
            return;
        }

        setProjectName(trimmed);
        setIsEditingName(false);

        if (project) {
            const updatedItem: DesignItem = {
                ...project,
                name: trimmed,
            };
            setProject(updatedItem);
            await createProject({ item: updatedItem, visibility: "private" });
        }
    };

    const handleDeleteProject = async () => {
        if (!id) return;
        if (window.confirm(`Are you sure you want to delete "${projectName || project?.name || 'this project'}"?`)) {
            await deleteProject({ id });
            navigate('/');
        }
    };

    const handleTestApi = async () => {
        setIsTestingApi(true);
        try {
            const result = await testAiApiConnection();
            setDiagResult(result);
        } finally {
            setIsTestingApi(false);
        }
    };

    const runGeneration = async (item: DesignItem) => {
        if (!id || !item.sourceImage) {
            console.warn("[Visualizer] runGeneration called with missing source image or ID");
            return;
        }

        try {
            setIsProcessing(true);
            setGenerationError(null);


            console.log(`[Visualizer] Initiating 2D generation with source image (${item.sourceImage.slice(0, 50)}...)`);

            const result = await generate3DView({ sourceImage: item.sourceImage });

            if (result.renderedImage) {
                setCurrentImage(result.renderedImage);

                if (result.isFallback && result.error) {
                    setGenerationError(`Notice: ${result.error}`);
                } else {
                    setGenerationError(null);
                }

                const updatedItem: DesignItem = {
                    ...item,
                    name: projectName || item.name || `Residence ${id}`,
                    renderedImage: result.renderedImage,
                    renderedPath: result.renderedPath,
                    timestamp: Date.now(),
                    ownerId: item.ownerId ?? userId ?? null,
                    isPublic: item.isPublic ?? false,
                };

                setProject(updatedItem);

                // Save updated project asynchronously to Puter storage
                createProject({ item: updatedItem, visibility: "private" })
                    .then((saved) => {
                        if (saved) {
                            setProject(saved);
                            if (saved.renderedImage) setCurrentImage(saved.renderedImage);
                        }
                    })
                    .catch((err) => console.warn("[Visualizer] Non-critical save error:", err));
            } else {
                setGenerationError("The AI model did not return a rendered image. Please check Puter AI status and retry.");
            }
        } catch (error: any) {
            console.error('[Visualizer] 2D Generation failed:', error);
            const msg = error?.message || "Generation failed. Please try again.";
            setGenerationError(msg);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleGenerate3DModel = async () => {
        const imageToConvert = currentImage || project?.sourceImage;
        if (!imageToConvert || is3DGenerating) return;

        setIs3DGenerating(true);
        setMeshyStatus("GENERATING");
        setMeshyProgress(0);
        setMeshyError(null);

        const startRes = await startMeshy3DGeneration(imageToConvert);

        if (startRes.error || !startRes.taskId) {
            setMeshyError("3D generation failed. Please try again.");
            setMeshyStatus("FAILED");
            setIs3DGenerating(false);
            return;
        }

        const taskId = startRes.taskId;
        let attempts = 0;
        const maxAttempts = 120; // 6 minutes maximum polling window (3s interval)

        const pollInterval = setInterval(async () => {
            attempts++;
            const statusRes = await checkMeshyTaskStatus(taskId);

            if ("error" in statusRes && statusRes.error) {
                console.error("[Visualizer] 3D Status check error:", statusRes.error);
            } else if (!("error" in statusRes)) {
                if (statusRes.progress) {
                    setMeshyProgress(statusRes.progress);
                }

                if (statusRes.status === "SUCCEEDED" && statusRes.modelUrl) {
                    clearInterval(pollInterval);
                    setModel3dUrl(statusRes.modelUrl);
                    setMeshyStatus("SUCCEEDED");
                    setIs3DGenerating(false);

                    // Save model3dUrl into project record
                    if (project) {
                        const updatedItem: DesignItem = {
                            ...project,
                            name: projectName || project.name,
                            model3dUrl: statusRes.modelUrl,
                        };
                        setProject(updatedItem);
                        createProject({ item: updatedItem, visibility: "private" }).catch(console.error);
                    }
                    return;
                }

                if (statusRes.status === "FAILED" || statusRes.status === "EXPIRED") {
                    clearInterval(pollInterval);
                    setMeshyError("3D generation failed. Please try again.");
                    setMeshyStatus("FAILED");
                    setIs3DGenerating(false);
                    return;
                }
            }

            if (attempts >= maxAttempts) {
                clearInterval(pollInterval);
                setMeshyError("3D generation timed out. Please try again.");
                setMeshyStatus("FAILED");
                setIs3DGenerating(false);
            }
        }, 3000);
    };

    // Load project from backend / storage
    useEffect(() => {
        let isMounted = true;

        const loadProject = async () => {
            if (!id) {
                setIsProjectLoading(false);
                return;
            }

            // If we already have the sourceImage from router state, we can display immediately
            if (!project) {
                setIsProjectLoading(true);
            }

            const fetchedProject = await getProjectById({ id });

            if (!isMounted) return;

            if (fetchedProject) {
                setProject(fetchedProject);
                const defaultTitle = fetchedProject.name || `Residence ${id}`;
                setProjectName(defaultTitle);
                setTempName(defaultTitle);

                if (fetchedProject.renderedImage) {
                    setCurrentImage(fetchedProject.renderedImage);
                }
                if (fetchedProject.model3dUrl) {
                    setModel3dUrl(fetchedProject.model3dUrl);
                    setMeshyStatus("SUCCEEDED");
                }
            }
            setIsProjectLoading(false);
        };

        loadProject();

        return () => {
            isMounted = false;
        };
    }, [id]);

    // Automatically trigger initial generation if not already rendered
    useEffect(() => {
        if (
            isProjectLoading ||
            hasInitialGenerated.current ||
            !project?.sourceImage
        ) {
            return;
        }

        if (project.renderedImage) {
            setCurrentImage(project.renderedImage);
            hasInitialGenerated.current = true;
            return;
        }

        hasInitialGenerated.current = true;
        void runGeneration(project);
    }, [project, isProjectLoading]);

    return (
        <div className="visualizer">
            <nav className="topbar">
                <div className="brand">
                    <Box className="logo" />
                    <span className="name">ArchRender</span>
                </div>
                <div className="flex items-center gap-3">
                    {!isSignedIn && (
                        <Button variant="outline" size="sm" onClick={() => signIn()} className="text-xs border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100">
                            <ShieldAlert className="w-3.5 h-3.5 mr-1 text-amber-600" /> Sign In to enable Puter AI
                        </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={handleBack} className="exit">
                        <X className="icon" /> Exit Project
                    </Button>
                </div>
            </nav>

            <section className="content">
                {/* 2D Visualization Panel */}
                <div className="panel">
                    <div className="panel-header">
                        <div className="panel-meta">
                            <p>Project</p>
                            {isEditingName ? (
                                <div className="flex items-center gap-2 mt-1">
                                    <input
                                        type="text"
                                        value={tempName}
                                        onChange={(e) => setTempName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") handleSaveProjectName();
                                            if (e.key === "Escape") setIsEditingName(false);
                                        }}
                                        className="text-xl md:text-2xl font-serif font-bold text-black border-b-2 border-indigo-600 outline-none bg-zinc-50 px-2 py-0.5 rounded shadow-inner"
                                        autoFocus
                                    />
                                    <button
                                        onClick={handleSaveProjectName}
                                        className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm"
                                        title="Save name"
                                    >
                                        <Check className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => setIsEditingName(false)}
                                        className="p-1.5 rounded-lg bg-zinc-200 text-zinc-700 hover:bg-zinc-300 transition-colors"
                                        title="Cancel"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <div
                                    className="flex items-center gap-2 group cursor-pointer mt-0.5"
                                    onClick={() => {
                                        setTempName(projectName || project?.name || `Residence ${id}`);
                                        setIsEditingName(true);
                                    }}
                                    title="Click to rename project"
                                >
                                    <h2 className="group-hover:text-indigo-600 transition-colors">
                                        {projectName || project?.name || `Residence ${id}`}
                                    </h2>
                                    <Edit2 className="w-4 h-4 text-zinc-400 group-hover:text-indigo-600 transition-colors" />
                                </div>
                            )}
                            <p className="note">Created by You</p>
                        </div>

                        <div className="panel-actions flex items-center flex-wrap gap-2">
                            <Button
                                size="sm"
                                onClick={handleExport}
                                className="export"
                                disabled={!currentImage && !project?.sourceImage}
                            >
                                <Download className="w-4 h-4 mr-2" /> Export 2D
                            </Button>

                            <Button
                                size="sm"
                                onClick={handleGenerate3DModel}
                                disabled={(!currentImage && !project?.sourceImage) || is3DGenerating}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white border-none shadow-sm transition-all font-medium"
                            >
                                {is3DGenerating ? (
                                    <>
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                        Generating 3D model... {meshyProgress > 0 ? `${meshyProgress}%` : ''}
                                    </>
                                ) : (
                                    <>
                                        <Box className="w-4 h-4 mr-2" />
                                        {model3dUrl ? "Regenerate 3D Model" : "Generate 3D Model"}
                                    </>
                                )}
                            </Button>

                            <Button
                                size="sm"
                                variant="outline"
                                onClick={handleDeleteProject}
                                className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 shadow-sm transition-all text-xs"
                                title="Delete this project"
                            >
                                <Trash2 className="w-3.5 h-3.5 mr-1.5 text-red-600" /> Delete
                            </Button>
                        </div>
                    </div>

                    {/* API Diagnostic Result Alert */}
                    {diagResult && (
                        <div className={`mx-6 my-2 p-3 rounded-xl border flex items-center justify-between text-xs ${diagResult.isWorking ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                            <div className="flex items-center gap-2">
                                <Activity className={`w-4 h-4 ${diagResult.isWorking ? 'text-emerald-600' : 'text-amber-600'}`} />
                                <span><strong>Puter AI Health:</strong> {diagResult.details}</span>
                            </div>
                            <button onClick={() => setDiagResult(null)} className="text-zinc-400 hover:text-zinc-600 ml-2">
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}

                    {/* Error / Notice Banner */}
                    {generationError && !isProcessing && (
                        <div className="mx-6 my-2 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                            <div className="flex-1">
                                <h4 className="text-xs font-bold text-amber-900">Visualization Status</h4>
                                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">{generationError}</p>
                                <div className="flex items-center gap-3 mt-2">
                                    <button
                                        onClick={() => project && runGeneration(project)}
                                        className="text-xs font-semibold text-amber-900 hover:text-amber-950 underline flex items-center gap-1"
                                    >
                                        <RefreshCcw className="w-3 h-3" /> Retry AI Render
                                    </button>
                                    <button
                                        onClick={handleGenerate3DModel}
                                        className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 underline flex items-center gap-1"
                                    >
                                        <Box className="w-3 h-3" /> Generate 3D Model From Current View
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className={`render-area ${isProcessing ? 'is-processing' : ''}`}>
                        {currentImage ? (
                            <img src={currentImage} alt="AI Render" className="render-img" />
                        ) : (
                            <div className="render-placeholder">
                                {project?.sourceImage && (
                                    <img src={project.sourceImage} alt="Original Floor Plan" className="render-fallback" />
                                )}
                            </div>
                        )}

                        {isProcessing && (
                            <div className="render-overlay">
                                <div className="rendering-card">
                                    <RefreshCcw className="spinner" />
                                    <span className="title">Rendering 2D View...</span>
                                    <span className="subtitle">{generationStep}</span>
                                    <button
                                        onClick={() => {
                                            setIsProcessing(false);
                                            if (project?.sourceImage && !currentImage) {
                                                setCurrentImage(project.sourceImage);
                                            }
                                        }}
                                        className="mt-3 px-3 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs rounded-md transition-colors"
                                    >
                                        Cancel & View Floor Plan
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* 3D Model Viewer Panel */}
                <div className="panel 3d-section">
                    <div className="panel-header">
                        <div className="panel-meta">
                            <h3>Interactive 3D Model</h3>
                            <p className="note">Rotate, zoom, and inspect the spatial structure</p>
                        </div>

                        {model3dUrl && (
                            <div className="panel-actions">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={handleReload3DViewer}
                                    className="text-xs border-zinc-300 hover:bg-zinc-100 font-medium"
                                    title="Reload 3D view without spending credits"
                                >
                                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Reload View
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={handleDownload3DModel}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs border-none font-medium shadow-sm"
                                    title="Download 3D model in GLB format"
                                >
                                    <Download className="w-3.5 h-3.5 mr-1.5" /> Download 3D (.glb)
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={handleGenerate3DModel}
                                    disabled={is3DGenerating}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs border-none font-medium"
                                    title="Create a new 3D model task using Meshy API (deducts credits)"
                                >
                                    <RefreshCcw className={`w-3.5 h-3.5 mr-1.5 ${is3DGenerating ? 'animate-spin' : ''}`} /> Generate Again
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="p-5">
                        {is3DGenerating ? (
                            <div className="w-full h-80 bg-zinc-50 rounded-xl flex flex-col items-center justify-center p-6 border border-dashed border-zinc-300">
                                <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-4" />
                                <h4 className="text-base font-bold text-zinc-900 mb-1">Generating 3D model...</h4>
                                <p className="text-xs text-zinc-500 mb-4">Converting 2D floor plan into interactive 3D spatial layout</p>
                                {meshyProgress > 0 && (
                                    <div className="w-full max-w-xs bg-zinc-200 rounded-full h-2.5 overflow-hidden">
                                        <div
                                            className="bg-indigo-600 h-full transition-all duration-300 rounded-full"
                                            style={{ width: `${meshyProgress}%` }}
                                        />
                                    </div>
                                )}
                            </div>
                        ) : meshyStatus === "FAILED" ? (
                            <div className="w-full h-64 bg-red-50/60 rounded-xl flex flex-col items-center justify-center p-6 border border-red-200 text-center">
                                <AlertCircle className="w-8 h-8 text-red-500 mb-2" />
                                <h4 className="text-sm font-semibold text-red-900 mb-1">3D generation failed. Please try again.</h4>
                                <p className="text-xs text-red-600 max-w-md mb-4">{meshyError || "An unexpected error occurred while generating the 3D model."}</p>
                                <Button size="sm" onClick={handleGenerate3DModel} className="bg-red-600 text-white hover:bg-red-700">
                                    Try Again
                                </Button>
                            </div>
                        ) : model3dUrl ? (
                            <Model3DViewer key={viewerKey} ref={modelViewerRef} modelUrl={model3dUrl} />
                        ) : (
                            <div className="w-full h-64 bg-zinc-50 rounded-xl flex flex-col items-center justify-center p-6 border border-dashed border-zinc-200 text-center">
                                <Box className="w-10 h-10 text-zinc-400 mb-3" />
                                <h4 className="text-sm font-semibold text-zinc-700 mb-1">No 3D Model Generated Yet</h4>
                                <p className="text-xs text-zinc-500 max-w-md mb-4">Click "Generate 3D Model" to turn your 2D visualization into an interactive 3D model.</p>
                                <Button
                                    size="sm"
                                    onClick={handleGenerate3DModel}
                                    disabled={!currentImage && !project?.sourceImage}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-sm border-none"
                                >
                                    <Sparkles className="w-4 h-4 mr-2" /> Generate 3D Model
                                </Button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Comparison Panel */}
                <div className="panel compare">
                    <div className="panel-header">
                        <div className="panel-meta">
                            <p>Comparison</p>
                            <h3>Before and After</h3>
                        </div>
                        <div className="hint">Drag to compare</div>
                    </div>

                    <div className="compare-stage">
                        {project?.sourceImage && currentImage ? (
                            <ReactCompareSlider
                                defaultValue={50}
                                style={{ width: '100%', height: 'auto' }}
                                itemOne={
                                    <ReactCompareSliderImage src={project.sourceImage} alt="before" className="compare-img" />
                                }
                                itemTwo={
                                    <ReactCompareSliderImage src={currentImage || project.renderedImage || ""} alt="after" className="compare-img" />
                                }
                            />
                        ) : (
                            <div className="compare-fallback">
                                {project?.sourceImage && (
                                    <img src={project.sourceImage} alt="Before" className="compare-img" />
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
};

export default VisualizerId;
