import { PlantData } from './geo';

export interface CustomText {
    id: string;
    x: number;
    y: number;
    text: string;
}

export interface Offset {
    x: number;
    y: number;
}

export interface TerrainAnalysis {
    equidistance: number;
    elevationMin: number;
    elevationMax: number;
    elevationDifference: number;
    contoursCount: number;
    grid: number[][];
    xCoords: number[];
    yCoords: number[];
    contours: {
        level: number;
        segments: [number, number][][];
    }[];
    showContours: boolean;
    showSlope: boolean;
    showHillshade: boolean;
    includeInMemorial: boolean;
}

export interface Project {
    id: string;
    name: string;
    lastModified: number;
    plantData: PlantData;
    titleData: Record<string, string>;
    textOverrides: Record<string, string>;
    customTexts: CustomText[];
    textOffsets: Record<string, Offset>;
    drawings?: any[]; // Dynamic array for user drawings
    polygonStyle?: {
        color: string;
        hatchType: string;
        hatchScale: number;
        fillOpacity: number;
    };
    titleBlockStyle?: {
        color: string;
        thickness: number;
    };
    vertexScaleFactor?: number;
    visibleLayers?: Record<string, boolean>;
    thumbnail?: string;
    terrainAnalysis?: TerrainAnalysis;
}

export interface Revision {
    id: string;
    projectId: string;
    timestamp: number;
    data: Project;
    label?: string;
}

export interface ProjectMeta {
    id: string;
    name: string;
    lastModified: number;
    thumbnail?: string;
}

const STORAGE_PREFIX = 'autoplan_project_';
const REVISION_PREFIX = 'autoplan_revisions_';
const MAX_REVISIONS = 25;

export const saveProject = (project: Project): void => {
    try {
        const serialized = JSON.stringify(project);
        localStorage.setItem(`${STORAGE_PREFIX}${project.id}`, serialized);
    } catch (err) {
        console.error('Failed to save project:', err);
    }
};

export const loadProject = (id: string): Project | null => {
    try {
        const serialized = localStorage.getItem(`${STORAGE_PREFIX}${id}`);
        if (!serialized) return null;
        return JSON.parse(serialized) as Project;
    } catch (err) {
        console.error('Failed to load project:', err);
        return null;
    }
};

export const deleteProject = (id: string): void => {
    try {
        localStorage.removeItem(`${STORAGE_PREFIX}${id}`);
    } catch (err) {
        console.error('Failed to delete project:', err);
    }
};

export const getProjectList = (): ProjectMeta[] => {
    try {
        const projects: ProjectMeta[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(STORAGE_PREFIX)) {
                const serialized = localStorage.getItem(key);
                if (serialized) {
                    try {
                        const project = JSON.parse(serialized) as Project;
                        projects.push({
                            id: project.id,
                            name: project.name,
                            lastModified: project.lastModified,
                            thumbnail: project.thumbnail,
                        });
                    } catch (e) {
                        // invalid JSON, ignore
                    }
                }
            }
        }
        // Sort by last modified descending
        return projects.sort((a, b) => b.lastModified - a.lastModified);
    } catch (err) {
        console.error('Failed to get project list:', err);
        return [];
    }
};

export const saveRevision = (projectId: string, project: Project, label?: string): void => {
    try {
        const revisionsKey = `${REVISION_PREFIX}${projectId}`;
        const existingSerialized = localStorage.getItem(revisionsKey);
        let revisions: Revision[] = existingSerialized ? JSON.parse(existingSerialized) : [];

        const newRevision: Revision = {
            id: `rev_${Date.now()}`,
            projectId,
            timestamp: Date.now(),
            data: { ...project },
            label
        };

        // Add to the beginning
        revisions.unshift(newRevision);

        // Limit number of revisions
        if (revisions.length > MAX_REVISIONS) {
            revisions = revisions.slice(0, MAX_REVISIONS);
        }

        localStorage.setItem(revisionsKey, JSON.stringify(revisions));
    } catch (err) {
        console.error('Failed to save revision:', err);
    }
};

export const getRevisions = (projectId: string): Revision[] => {
    try {
        const revisionsKey = `${REVISION_PREFIX}${projectId}`;
        const serialized = localStorage.getItem(revisionsKey);
        if (!serialized) return [];
        return JSON.parse(serialized) as Revision[];
    } catch (err) {
        console.error('Failed to get revisions:', err);
        return [];
    }
};

export const clearRevisions = (projectId: string): void => {
    try {
        localStorage.removeItem(`${REVISION_PREFIX}${projectId}`);
    } catch (err) {
        console.error('Failed to clear revisions:', err);
    }
};
