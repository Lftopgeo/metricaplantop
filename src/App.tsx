import React, { useState, useEffect } from 'react';
import html2canvas from 'html2canvas';
import { Sidebar as MapSidebar } from './components/Sidebar';
import { PlantViewer } from './components/PlantViewer';
import { ProjectSetup } from './components/ProjectSetup';
import { parseTextData, parseKMLData } from './utils/parser';
import { processPoints, PlantData, Confrontante } from './utils/geo';
import {
  ArrowLeft,
  Download,
  Home,
  Folder,
  Leaf,
  Search,
  Plus,
  Trash2,
  Map as MapIcon,
  LogOut,
  ChevronRight,
  FolderOpen
} from 'lucide-react';
import { saveProject, deleteProject, getProjectList, CustomText, Offset, saveRevision, Revision, ProjectMeta, TerrainAnalysis } from './utils/storage';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<'dashboard' | 'create_project' | 'project_list'>('dashboard');
  const [projectType, setProjectType] = useState<'rural' | 'urbano' | 'car'>('urbano');
  const [savedProjects, setSavedProjects] = useState<ProjectMeta[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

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
  const [terrainAnalysis, setTerrainAnalysis] = useState<TerrainAnalysis | null>(null);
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

  // Load project list on mount and when screen changes
  useEffect(() => {
    setSavedProjects(getProjectList());
  }, [currentScreen, activeProjectId, plantData]);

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
        thumbnail,
        terrainAnalysis: terrainAnalysis || undefined
      });
    }
  }, [activeProjectId, plantData, titleData, textOverrides, customTexts, textOffsets, drawings, polygonStyle, vertexScaleFactor, visibleLayers, thumbnail, terrainAnalysis]);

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
          thumbnail,
          terrainAnalysis: terrainAnalysis || undefined
        });
      }, 5000);

      return () => clearTimeout(timer);
    }
  }, [activeProjectId, plantData, titleData, textOverrides, customTexts, textOffsets, drawings, polygonStyle, vertexScaleFactor, visibleLayers, thumbnail, terrainAnalysis]);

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
      thumbnail,
      terrainAnalysis: terrainAnalysis || undefined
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
      setTerrainAnalysis(null);

      // Reset Form fields to defaults depending on Project Type
      setTitleData({
        owner: projectType === 'car' ? 'CADASTRO AMBIENTAL RURAL' : 'MÁRCIO CONCEIÇÃO DANTAS',
        cpf: '810.565.835-68',
        techResp: 'Eng. Fulano de Tal',
        crea: '12345/D',
        location: 'Loteamento São José , Bairro: PÓLO INDUSTRIAL DE CAMAÇARI',
        scale: '1/1500',
        date: new Date().toLocaleDateString('pt-BR'),
        areaName: projectType === 'car' ? 'Reserva Legal/APP - Gleba 01' : 'Loteamento São José',
        matricula: '2ºR.G.I',
        municipio: 'Camaçari',
        insMunicipal: '2057100',
        uf: 'BA',
        dwgName: 'Planta_AutoPlan.dwg',
        art: 'Nº BA20251004310',
        cartorio: '2º Ofício de Registro de Imóveis de Camaçari',
        cns: '00.748-4',
        desenho: 'L.FERNANDO',
        folha: '01/01',
        paperSize: 'A4'
      });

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
    setTerrainAnalysis(project.terrainAnalysis || null);
  };

  const handleUpdateConfrontante = (index: number, confrontanteData: Confrontante) => {
    if (!plantData) return;
    const newSegments = [...plantData.segments];
    newSegments[index] = { ...newSegments[index], confrontante: confrontanteData };
    setPlantData({ ...plantData, segments: newSegments });
  };

  const startNewProjectFlow = (type: 'rural' | 'urbano' | 'car') => {
    setProjectType(type);
    // Reset temporary error
    setError(null);
    setCurrentScreen('create_project');
  };

  const handleDeleteProj = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('Tem certeza que deseja excluir permanentemente este projeto?')) {
      deleteProject(id);
      setSavedProjects(getProjectList());
    }
  };

  // Filtered projects based on search query
  const filteredProjects = savedProjects.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    if (query && currentScreen !== 'project_list') {
      setCurrentScreen('project_list');
    }
  };

  // Render the Map Viewer workspace full screen if plantData exists
  if (plantData) {
    return (
      <div className="flex h-screen w-full bg-slate-100 overflow-hidden font-sans">
        <MapSidebar
          onDataLoaded={handleDataLoaded}
          onTitleBlockChange={setTitleData}
          initialTitleData={titleData}
          plantData={plantData}
          onUpdateConfrontante={handleUpdateConfrontante}
          activeProjectId={activeProjectId}
          onRollback={(revision) => handleProjectLoad(revision.data)}
          showSatellite={showSatellite}
          setShowSatellite={setShowSatellite}
          terrainAnalysis={terrainAnalysis}
          setTerrainAnalysis={setTerrainAnalysis}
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
                      vertexScaleFactor,
                      visibleLayers,
                      thumbnail: newThumb
                    });
                  } catch (e) {
                    console.error('Failed to generate thumbnail', e);
                  }
                }
                setPlantData(null);
                setActiveProjectId(null);
                setThumbnail(undefined);
                setCurrentScreen('dashboard');
              }}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-md shadow-sm text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Voltar ao Início
            </button>

            <button
              onClick={handleExportAutoplan}
              className="flex items-center gap-2 px-3 py-2 bg-indigo-600 border border-transparent rounded-md shadow-sm text-sm font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" /> Exportar .autoplan
            </button>
          </div>

          {error && (
            <div className="absolute top-16 left-1/2 transform -translate-x-1/2 z-50 bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded shadow-md">
              <strong className="font-bold">Erro: </strong>
              <span className="block sm:inline">{error}</span>
              <button
                className="absolute top-0 bottom-0 right-0 px-4 py-3 cursor-pointer"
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
            mapboxToken={import.meta.env.VITE_MAPBOX_TOKEN}
            terrainAnalysis={terrainAnalysis}
            setTerrainAnalysis={setTerrainAnalysis}
          />
        </div>
      </div>
    );
  }

  // Dashboard / Project Setup Layout
  return (
    <div className="flex h-screen w-full bg-slate-50 overflow-hidden font-sans">
      {/* 1. Left Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col h-full flex-shrink-0">
        <div className="p-5 border-b border-slate-100 flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xl font-extrabold text-emerald-600 tracking-tight">MapMétrica</span>
          </div>
          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none">
            Soluções em Geotecnologia
          </span>
        </div>

        {/* Sidebar Nav */}
        <nav className="flex-1 p-4 space-y-1.5">
          <button
            onClick={() => {
              setCurrentScreen('dashboard');
              setSearchQuery('');
            }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
              currentScreen === 'dashboard'
                ? 'bg-indigo-50 text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Home className="w-4 h-4" />
            Início
          </button>

          <button
            onClick={() => {
              setCurrentScreen('project_list');
              setSearchQuery('');
            }}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
              currentScreen === 'project_list'
                ? 'bg-indigo-50 text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Folder className="w-4 h-4" />
            Projetos
          </button>

          <button
            onClick={() => startNewProjectFlow('car')}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-bold transition-all cursor-pointer text-slate-600 hover:bg-slate-50"
          >
            <Leaf className="w-4 h-4" />
            Módulo CAR
          </button>
        </nav>

        {/* User logout placeholder or footer info */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between text-slate-400">
          <span className="text-xs font-semibold">Versão 2.4.0</span>
          <LogOut className="w-4 h-4 hover:text-slate-600 cursor-pointer" title="Sair" />
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* 2. Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 sm:px-8 flex-shrink-0">
          {/* Search bar */}
          <div className="w-96 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Buscar projetos, mapas, memoriais..."
              className="w-full bg-slate-100 border border-transparent rounded-lg py-2 pl-10 pr-4 text-sm font-medium text-slate-700 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-slate-300 transition-all"
            />
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-4">
            <button className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-3.5 py-2 rounded-lg shadow-sm transition-colors cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              Instalar MapMétrica
            </button>

            {/* Profile */}
            <div className="flex items-center gap-3 border-l border-slate-200 pl-4">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-bold text-slate-800 leading-tight">LUIS FERNANDO DE OLIVEIRA SILVA</p>
                <p className="text-[10px] text-slate-500 font-medium leading-none">Usuário</p>
              </div>
              <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shadow-sm">
                L
              </div>
            </div>
          </div>
        </header>

        {/* 3. Screen content */}
        <main className="flex-1 overflow-y-auto p-6 sm:p-8">
          {currentScreen === 'dashboard' && (
            <div className="space-y-8 max-w-6xl mx-auto">
              {/* Welcome banner */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
                    Olá, LUIS, como está! 👋
                  </h1>
                  <p className="text-sm text-slate-500 font-semibold mt-1">
                    Lembre-se que "toda honra e toda glória pertencem a Deus."
                  </p>
                </div>
                <button
                  onClick={() => startNewProjectFlow('urbano')}
                  className="inline-flex items-center justify-center gap-2 bg-slate-950 hover:bg-slate-800 text-white font-bold text-sm px-5 py-3 rounded-lg shadow-sm transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Novo Projeto
                </button>
              </div>

              {/* Module selection */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Escolha o módulo</h2>
                  <p className="text-xs text-slate-500">Selecione o tipo de serviço que deseja realizar</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Module 1: Rural */}
                  <div
                    onClick={() => startNewProjectFlow('rural')}
                    className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm hover:shadow-md hover:border-emerald-500/50 transition-all cursor-pointer flex flex-col justify-between group h-52"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                        <MapIcon className="w-5 h-5" />
                      </div>
                      <h3 className="font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">
                        Imóvel Rural
                      </h3>
                      <p className="text-xs text-slate-500 mt-2 font-medium leading-relaxed">
                        Memorial descritivo padrão SIGEF/INCRA para propriedades rurais, fazendas, sítios e chácaras.
                      </p>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-slate-50 text-slate-400 group-hover:bg-emerald-50 group-hover:text-emerald-600 flex items-center justify-center self-start mt-4 transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>

                  {/* Module 2: Urbano */}
                  <div
                    onClick={() => startNewProjectFlow('urbano')}
                    className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm hover:shadow-md hover:border-indigo-500/50 transition-all cursor-pointer flex flex-col justify-between group h-52"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                        <FolderOpen className="w-5 h-5" />
                      </div>
                      <h3 className="font-extrabold text-slate-900 group-hover:text-indigo-700 transition-colors">
                        Imóvel Urbano
                      </h3>
                      <p className="text-xs text-slate-500 mt-2 font-medium leading-relaxed">
                        Memorial com planta do terreno e edificação, recuos, pavimentos e benfeitorias.
                      </p>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-slate-50 text-slate-400 group-hover:bg-indigo-50 group-hover:text-indigo-600 flex items-center justify-center self-start mt-4 transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>

                  {/* Module 3: CAR */}
                  <div
                    onClick={() => startNewProjectFlow('car')}
                    className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm hover:shadow-md hover:border-purple-500/50 transition-all cursor-pointer flex flex-col justify-between group h-52"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center mb-4">
                        <Leaf className="w-5 h-5" />
                      </div>
                      <h3 className="font-extrabold text-slate-900 group-hover:text-purple-700 transition-colors">
                        Módulo CAR
                      </h3>
                      <p className="text-xs text-slate-500 mt-2 font-medium leading-relaxed">
                        Delimitação ambiental com Reserva Legal, APP, áreas consolidadas e exportação para o CAR.
                      </p>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-slate-50 text-slate-400 group-hover:bg-purple-50 group-hover:text-purple-600 flex items-center justify-center self-start mt-4 transition-colors">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent projects list */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">Projetos recentes</h2>
                  <button
                    onClick={() => setCurrentScreen('project_list')}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
                  >
                    Ver todos
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
                  {savedProjects.length === 0 ? (
                    <div className="text-center py-10 text-slate-400">
                      <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30 text-indigo-600" />
                      <p className="text-sm font-semibold">Nenhum projeto encontrado.</p>
                      <p className="text-xs mt-1">Clique em "Novo Projeto" ou selecione um módulo para começar.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {savedProjects.slice(0, 3).map(proj => (
                        <div
                          key={proj.id}
                          onClick={() => {
                            const p = saveProject; // dummy to trigger storage load
                            const loaded = localStorage.getItem(`autoplan_project_${proj.id}`);
                            if (loaded) handleProjectLoad(JSON.parse(loaded));
                          }}
                          className="border border-slate-200 rounded-xl p-4 hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer flex flex-col justify-between h-40 bg-slate-50/50"
                        >
                          <div className="flex gap-3">
                            {proj.thumbnail ? (
                              <img src={proj.thumbnail} alt="" className="w-16 h-12 object-cover rounded-lg border border-slate-200" />
                            ) : (
                              <div className="w-16 h-12 bg-slate-200 rounded-lg flex items-center justify-center border border-slate-300">
                                <MapIcon className="w-5 h-5 text-slate-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <h4 className="font-bold text-sm text-slate-800 truncate" title={proj.name}>
                                {proj.name}
                              </h4>
                              <p className="text-[10px] text-slate-400 font-medium mt-1">
                                Última edição:{'\n'}
                                {new Date(proj.lastModified).toLocaleDateString('pt-BR')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-3">
                            <span className="text-[10px] font-bold text-indigo-600 flex items-center gap-1">
                              Abrir Projeto <ChevronRight className="w-3 h-3" />
                            </span>
                            <button
                              onClick={(e) => handleDeleteProj(proj.id, e)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentScreen === 'create_project' && (
            <ProjectSetup
              titleData={titleData}
              onTitleChange={handleTitleChange}
              onDataLoaded={handleDataLoaded}
              onProjectLoad={handleProjectLoad}
              error={error}
              onCancel={() => setCurrentScreen('dashboard')}
            />
          )}

          {currentScreen === 'project_list' && (
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Meus Projetos</h2>
                  <p className="text-xs text-slate-500">Histórico completo de projetos salvos no navegador</p>
                </div>
                <button
                  onClick={() => startNewProjectFlow('urbano')}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-lg shadow-sm transition-all cursor-pointer flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" /> Novo Projeto
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
                {filteredProjects.length === 0 ? (
                  <div className="text-center py-12 text-slate-400">
                    <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30 text-indigo-600" />
                    <p className="text-sm font-semibold">Nenhum projeto corresponde à busca.</p>
                    <p className="text-xs mt-1">Verifique a ortografia ou comece um novo projeto.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredProjects.map(proj => (
                      <div
                        key={proj.id}
                        onClick={() => {
                          const loaded = localStorage.getItem(`autoplan_project_${proj.id}`);
                          if (loaded) handleProjectLoad(JSON.parse(loaded));
                        }}
                        className="border border-slate-200 rounded-xl p-4 hover:shadow-md hover:border-indigo-200 transition-all cursor-pointer flex flex-col justify-between h-44 bg-slate-50/50"
                      >
                        <div className="flex gap-3">
                          {proj.thumbnail ? (
                            <img src={proj.thumbnail} alt="" className="w-20 h-14 object-cover rounded-lg border border-slate-200" />
                          ) : (
                            <div className="w-20 h-14 bg-slate-200 rounded-lg flex items-center justify-center border border-slate-300">
                              <MapIcon className="w-6 h-6 text-slate-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <h4 className="font-bold text-sm text-slate-800 truncate" title={proj.name}>
                              {proj.name}
                            </h4>
                            <p className="text-[10px] text-slate-400 font-medium mt-1">
                              ID: {proj.id.split('_')[1]}
                            </p>
                            <p className="text-[10px] text-slate-400 font-medium">
                              Edição: {new Date(proj.lastModified).toLocaleString('pt-BR')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-4">
                          <span className="text-[10px] font-bold text-indigo-600 flex items-center gap-1">
                            Abrir no Visualizador <ChevronRight className="w-3 h-3" />
                          </span>
                          <button
                            onClick={(e) => handleDeleteProj(proj.id, e)}
                            className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Excluir Projeto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
