import type { Route } from "./+types/home";
import Navbar from "../../components/Navbar";
import { ArrowRight, ArrowUpRight, Clock, Layers, Trash2 } from "lucide-react";
import Button from "../../components/ui/Button";
import Upload from "../../components/Upload";
import { useNavigate } from "react-router";
import { useEffect, useRef, useState } from "react";
import { createProject, getProjects, deleteProject } from "../../lib/puter.action";

export function meta({ }: Route.MetaArgs) {
    return [
        { title: "New React Router App" },
        { name: "description", content: "Welcome to React Router!" },
    ];
}

const formatDateTime = (timestamp?: number | string, fallbackId?: string) => {
    const rawTime = timestamp || (fallbackId && !isNaN(Number(fallbackId)) ? Number(fallbackId) : null);
    if (!rawTime) return "";
    const date = new Date(rawTime);
    if (isNaN(date.getTime())) return "";
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;
    const strHours = String(hours).padStart(2, "0");

    return `${day}/${month}/${year}, ${strHours}:${minutes}:${seconds} ${ampm}`;
};

const formatDate = formatDateTime;

export default function Home() {
    const navigate = useNavigate();
    const [projects, setProjects] = useState<DesignItem[]>([]);
    const isCreatingProjectRef = useRef(false);

    const handleUploadComplete = async (base64Image: string, fileName?: string) => {
        try {

            if (isCreatingProjectRef.current) return false;
            isCreatingProjectRef.current = true;
            const newId = Date.now().toString();
            const name = fileName ? fileName : `Residence ${newId.slice(-4)}`;

            const newItem = {
                id: newId, name, sourceImage: base64Image,
                renderedImage: undefined,
                timestamp: Date.now()
            }

            const saved = await createProject({ item: newItem, visibility: 'private' });

            if (!saved) {
                console.error("Failed to create project");
                return false;
            }

            setProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);

            navigate(`/visualizer/${newId}`, {
                state: {
                    initialImage: base64Image,
                    initialRendered: saved.renderedImage || null,
                    name,
                    project: saved || newItem
                }
            });

            return true;
        } finally {
            isCreatingProjectRef.current = false;
        }
    }

    useEffect(() => {
        const fetchProjects = async () => {
            const items = await getProjects();
            const sorted = [...items].sort((a, b) => {
                const timeA = a.timestamp || Number(a.id) || 0;
                const timeB = b.timestamp || Number(b.id) || 0;
                return timeB - timeA;
            });

            setProjects(sorted);
        }

        fetchProjects();
    }, []);

    return (
        <div className="home">
            <Navbar />

            <section className="hero">
                <div className="announce">

                    <p>Introducing ArchRender</p>
                </div>

                <h1>Build beautiful spaces with ArchRender</h1>

                <p className="subtitle">
                    Transform your floor plans into stunning 3D visualizations with AI.
                </p>

                <div className="actions">
                    <a href="#upload" className="cta">
                        Start Building <ArrowRight className="icon" />
                    </a>
                </div>

                <div id="upload" className="upload-shell">
                    <div className="grid-overlay" />

                    <div className="upload-card">
                        <div className="upload-head">
                            <div className="upload-icon">
                                <Layers className="icon" />
                            </div>

                            <h3>Upload your floor plan</h3>
                            <p>Supports JPG, JPEG, PNG formats</p>
                        </div>

                        <Upload onComplete={handleUploadComplete} />
                    </div>
                </div>
            </section>

            <section id="projects" className="projects">
                <div className="section-inner">
                    <div className="section-head">
                        <div className="copy">
                            <h2>Projects</h2>
                            <p>Your latest 3D renders</p>
                        </div>
                    </div>

                    <div className="projects-grid">
                        {projects.map(({ id, name, renderedImage, sourceImage, timestamp }) => (
                            <div key={id} className="project-card group" onClick={() => navigate(`/visualizer/${id}`)}>
                                <div className="preview">
                                    <img src={renderedImage || sourceImage} alt="Project"
                                    />
                                </div>

                                <div className="card-body">
                                    <div>
                                        <h3>{name}</h3>

                                        <div className="meta">
                                            <Clock size={12} />
                                            <span>{formatDateTime(timestamp, id)}</span>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={async (e) => {
                                                e.stopPropagation();
                                                if (window.confirm(`Are you sure you want to delete "${name || 'this project'}"?`)) {
                                                    setProjects((prev) => prev.filter((p) => p.id !== id));
                                                    await deleteProject({ id });
                                                }
                                            }}
                                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-red-100 text-zinc-400 hover:text-red-600 transition-colors"
                                            title="Delete project"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                        <div className="arrow">
                                            <ArrowUpRight size={18} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </div>
    )
}
