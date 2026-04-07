import React, { useState, useEffect } from 'react';
import html2canvas from 'html2canvas';
import { Sidebar } from './components/Sidebar';
import { PlantViewer } from './components/PlantViewer';
import { ProjectSetup } from './components/ProjectSetup';
import { parseTextData, parseKMLData } from './utils/parser';
import { processPoints, PlantData, Confrontante } from './utils/geo';
import { ArrowLeft, Download } from 'lucide-react';
import { saveProject, CustomText, Offset, saveRevision, Revision } from './utils/storage';

export default function App() {
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [showSatellite, setShowSatellite] = useState(false);
  const [vertexScaleFactor, setVertexScaleFactor] = useState(1);
  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>({
    property: true,
    vertices: true,
    distances: true,
    drawings: true,
    annotations: true,
    tables: true,
    titleBlock: true,
    legend: true,
    grid: true
  });
  const [polygonStyle, setPolygonStyle] = useState({
    color: '#6366f1',
    hatchType: 'solid',
    hatchScale: 1,
    fillOpacity: 0.2
  });
  const [plantData, setPlantData] = useState<PlantData | null>(null);
  const [textOverrides, setTextOverrides] = useState<Record<string, string>>({});
  const [customTexts, setCustomTexts] = useState<CustomText[]>([]);
  const [textOffsets, setTextOffsets] = useState<Record<string, Offset>>({});
  const [drawings, setDrawings] = useState<any[]>([]);
  const [thumbnail, setThumbnail] = useState<string | undefined>(undefined);
  const [titleBlockStyle, setTitleBlockStyle] = useState({
    color: '#000000',
    thickness: 0.2
  });

  const [titleData, setTitleData] = useState({
    owner: 'MÁRCIO CONCEIÇÃO DANTAS',
    cpf: '810.565.835-68',
    techResp: 'Eng. Fulano de Tal',
    crea: '12345/D',
    location: 'Loteamento São José , Bairro: PÓLO INDUSTRIAL DE CAMAÇARI',
    scale: '1/1500',
    date: new Date().toLocaleDateString('pt-BR'),
    areaName: 'Loteamento São José',
    matricula: '2ºR.G.I',
    municipio: 'Camaçari',
    insMunicipal: '2057100',
    uf: 'BA',
    dwgName: 'Planta de Márcio - Sitio São josé.dwg',
    art: 'Nº BA20251004310',
    cartorio: '2º Ofício de Registro de Imóveis de Camaçari',
    cns: '00.748-4',
    desenho: 'L.FERNANDO',
    folha: '01/01',
    paperSize: 'A4'
  });
  const [error, setError] = useState<string | null>(null);

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setTitleData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  // Auto-save logic (Immediate)
  useEffect(() => {
    if (activeProjectId && plantData) {
      saveProject({
        id: activeProjectId,
        name: titleData.owner || 'Projeto sem nome',
        lastModified: Date.now(),
        plantData,
        titleData,
        textOverrides,
        customTexts,
        textOffsets,
        drawings,
        polygonStyle,
        titleBlockStyle,
        vertexScaleFactor,
        visibleLayers,
        thumbnail
      });
    }
  }, [activeProjectId, plantData, titleData, textOverrides, customTexts, textOffsets, drawings, polygonStyle, vertexScaleFactor, visibleLayers, thumbnail]);

  // Auto-revision logic (Debounced)
  useEffect(() => {
    if (activeProjectId && plantData) {
      const timer = setTimeout(() => {
        saveRevision(activeProjectId, {
          id: activeProjectId,
          name: titleData.owner || 'Projeto sem nome',
          lastModified: Date.now(),
          plantData,
          titleData,
          textOverrides,
          customTexts,
          textOffsets,
          drawings,
          polygonStyle,
          titleBlockStyle,
          vertexScaleFactor,
          visibleLayers,
          thumbnail
        });
      }, 5000); // Save a revision after 5 seconds of inactivity

      return () => clearTimeout(timer);
    }
  }, [activeProjectId, plantData, titleData, textOverrides, customTexts, textOffsets, drawings, polygonStyle, vertexScaleFactor, visibleLayers, thumbnail]);

  const handleExportAutoplan = () => {
    if (!activeProjectId || !plantData) return;
    const projectToExport = {
      id: activeProjectId,
      name: titleData.owner || 'Projeto sem nome',
      lastModified: Date.now(),
      plantData,
      titleData,
      textOverrides,
      customTexts,
      textOffsets,
      drawings,
      polygonStyle,
      titleBlockStyle,
      vertexScaleFactor,
      visibleLayers,
      thumbnail
    };
    const jsonStr = JSON.stringify(projectToExport, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${titleData.owner || 'projeto_autoplan'}.autoplan`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDataLoaded = async (data: string, type: 'txt' | 'kml') => {
    setError(null);
    try {
      let points = [];
      let zone, hemisphere;

      if (type === 'txt') {
        points = await parseTextData(data);
      } else if (type === 'kml') {
        const result = await parseKMLData(data);
        points = result.points;
        zone = result.zone;
        hemisphere = result.hemisphere;
      }

      if (points.length < 3) {
        throw new Error('São necessários pelo menos 3 pontos para formar um polígono.');
      }

      const processedData = processPoints(points, zone, hemisphere);

      // Initialize new project
      const newProjectId = `proj_${Date.now()}`;
      setActiveProjectId(newProjectId);
      setTextOverrides({});
      setCustomTexts([]);
      setTextOffsets({});
      setDrawings([]);
      setPolygonStyle({
        color: '#6366f1',
        hatchType: 'solid',
        hatchScale: 1,
        fillOpacity: 0.2
      });
      setTitleBlockStyle({
        color: '#000000',
        thickness: 0.2
      });
      setVertexScaleFactor(1);
      setVisibleLayers({
        property: true,
        vertices: true,
        distances: true,
        drawings: true,
        annotations: true,
        tables: true,
        titleBlock: true,
        legend: true,
        grid: true
      });
      setThumbnail(undefined);

      setPlantData(processedData);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Erro ao processar os dados. Verifique a formatação.');
    }
  };

  const handleProjectLoad = (project: any) => {
    setError(null);
    setActiveProjectId(project.id);
    setPlantData(project.plantData);
    if (project.titleData) setTitleData(project.titleData);
    setTextOverrides(project.textOverrides || {});
    setCustomTexts(project.customTexts || []);
    setTextOffsets(project.textOffsets || {});
    setDrawings(project.drawings || []);
    if (project.polygonStyle) setPolygonStyle(project.polygonStyle);
    if (project.titleBlockStyle) setTitleBlockStyle(project.titleBlockStyle);
    if (project.vertexScaleFactor !== undefined) setVertexScaleFactor(project.vertexScaleFactor);
    if (project.visibleLayers) setVisibleLayers(project.visibleLayers);
    setThumbnail(project.thumbnail);
  };

  const handleUpdateConfrontante = (index: number, confrontanteData: Confrontante) => {
    if (!plantData) return;
    const newSegments = [...plantData.segments];
    newSegments[index] = { ...newSegments[index], confrontante: confrontanteData };
    setPlantData({ ...plantData, segments: newSegments });
  };

  if (!plantData) {
    return (
      <ProjectSetup
        titleData={titleData}
        onTitleChange={handleTitleChange}
        onDataLoaded={handleDataLoaded}
        onProjectLoad={handleProjectLoad}
        error={error}
      />
    );
  }

  return (
    <div className="flex h-screen w-full bg-slate-100 overflow-hidden font-sans">
      <Sidebar
        onDataLoaded={handleDataLoaded}
        onTitleBlockChange={setTitleData}
        initialTitleData={titleData}
        plantData={plantData}
        onUpdateConfrontante={handleUpdateConfrontante}
        activeProjectId={activeProjectId}
        onRollback={(revision) => handleProjectLoad(revision.data)}
        showSatellite={showSatellite}
        setShowSatellite={setShowSatellite}
      />

      <div className="flex-1 flex flex-col relative">
        <div className="absolute top-4 left-4 z-50 flex gap-2">
          <button
            onClick={async () => {
              const element = document.getElementById('plant-container');
              if (element && activeProjectId && plantData) {
                try {
                  const canvas = await html2canvas(element, {
                    scale: 0.5,
                    useCORS: true,
                    logging: false,
                    backgroundColor: '#ffffff'
                  });
                  const newThumb = canvas.toDataURL('image/jpeg', 0.5);

                  saveProject({
                    id: activeProjectId,
                    name: titleData.owner || 'Projeto sem nome',
                    lastModified: Date.now(),
                    plantData,
                    titleData,
                    textOverrides,
                    customTexts,
                    textOffsets,
                    drawings,
                    polygonStyle,
                    titleBlockStyle,
                    thumbnail: newThumb
                  });
                } catch (e) {
                  console.error('Failed to generate thumbnail', e);
                }
              }
              setPlantData(null);
              setActiveProjectId(null);
              setThumbnail(undefined);
            }}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-md shadow-sm text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" /> Voltar
          </button>

          <button
            onClick={handleExportAutoplan}
            className="flex items-center gap-2 px-3 py-2 bg-indigo-600 border border-transparent rounded-md shadow-sm text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Download className="w-4 h-4" /> Exportar .autoplan
          </button>
        </div>

        {error && (
          <div className="absolute top-16 left-1/2 transform -translate-x-1/2 z-50 bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded shadow-md">
            <strong className="font-bold">Erro: </strong>
            <span className="block sm:inline">{error}</span>
            <button
              className="absolute top-0 bottom-0 right-0 px-4 py-3"
              onClick={() => setError(null)}
            >
              <span className="text-red-500">&times;</span>
            </button>
          </div>
        )}
        <PlantViewer
          data={plantData}
          setPlantData={setPlantData}
          titleData={titleData}
          setTitleData={setTitleData}
          textOverrides={textOverrides}
          setTextOverrides={setTextOverrides}
          customTexts={customTexts}
          setCustomTexts={setCustomTexts}
          textOffsets={textOffsets}
          setTextOffsets={setTextOffsets}
          drawings={drawings}
          setDrawings={setDrawings}
          polygonStyle={polygonStyle}
          setPolygonStyle={setPolygonStyle}
          titleBlockStyle={titleBlockStyle}
          setTitleBlockStyle={setTitleBlockStyle}
          vertexScaleFactor={vertexScaleFactor}
          setVertexScaleFactor={setVertexScaleFactor}
          visibleLayers={visibleLayers}
          setVisibleLayers={setVisibleLayers}
          showSatellite={showSatellite}
          mapboxToken="pk.eyJ1IjoibGZ0b3BnZW8iLCJhIjoiY21uM2h1dGxzMWlhMzJycTIzanM4NDY5YSJ9.1OaunimPVI-JZJWNnEPkAw"
        />
      </div>
    </div>
  );
}
