import React, { useState, useEffect } from 'react';
import { Upload, FileText, Map as MapIcon, ArrowRight, AlertCircle, Plus, Trash2, FolderOpen } from 'lucide-react';
import { getProjectList, loadProject, deleteProject, ProjectMeta } from '../utils/storage';

interface ProjectSetupProps {
  titleData: any;
  onTitleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  onDataLoaded: (data: string, type: 'txt' | 'kml') => void;
  onProjectLoad?: (project: any) => void;
  error: string | null;
}

export function ProjectSetup({ titleData, onTitleChange, onDataLoaded, onProjectLoad, error }: ProjectSetupProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'manual' | 'saved'>('saved');
  const [manualPoints, setManualPoints] = useState([{ id: 'V01', n: '', e: '' }]);
  const [savedProjects, setSavedProjects] = useState<ProjectMeta[]>([]);

  useEffect(() => {
    setSavedProjects(getProjectList());
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const fileName = file.name.toLowerCase();

      if (fileName.endsWith('.autoplan')) {
        try {
          const project = JSON.parse(content);
          // Create a new clone/import with a fresh ID so it doesn't conflict
          project.id = `proj_${Date.now()}`;
          project.lastModified = Date.now();
          if (onProjectLoad) onProjectLoad(project);
        } catch (err) {
          console.error("Erro ao ler o arquivo .autoplan:", err);
          alert("Arquivo .autoplan inválido ou corrompido.");
        }
        return;
      }

      const type = fileName.endsWith('.kml') ? 'kml' : 'txt';
      onDataLoaded(content, type);
    };
    reader.readAsText(file);
  };

  const handleAddPoint = () => {
    const nextId = `V${(manualPoints.length + 1).toString().padStart(2, '0')}`;
    setManualPoints([...manualPoints, { id: nextId, n: '', e: '' }]);
  };

  const handlePointChange = (index: number, field: 'id' | 'n' | 'e', value: string) => {
    const newPoints = [...manualPoints];
    newPoints[index][field] = value;
    setManualPoints(newPoints);
  };

  const handleRemovePoint = (index: number) => {
    const newPoints = manualPoints.filter((_, i) => i !== index);
    setManualPoints(newPoints);
  };

  const handleManualSubmit = () => {
    const validPoints = manualPoints.filter(p => p.id && p.n && p.e);
    if (validPoints.length > 0) {
      const header = "ID;NORTE;ESTE\n";
      const body = validPoints.map(p => `${p.id};${p.n};${p.e}`).join('\n');
      onDataLoaded(header + body, 'txt');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8 flex flex-col items-center">
      <div className="max-w-5xl w-full space-y-8">
        <div className="text-center">
          <MapIcon className="mx-auto h-12 w-12 text-indigo-600" />
          <h2 className="mt-6 text-3xl font-extrabold text-slate-900">
            AutoPlan
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Preencha os dados do carimbo e importe as coordenadas para gerar sua planta topográfica.
          </p>
        </div>

        {error && (
          <div className="rounded-md bg-red-50 p-4 border border-red-200">
            <div className="flex">
              <div className="flex-shrink-0">
                <AlertCircle className="h-5 w-5 text-red-400" aria-hidden="true" />
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-medium text-red-800">Erro ao processar dados</h3>
                <div className="mt-2 text-sm text-red-700">
                  <p>{error}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white shadow overflow-hidden sm:rounded-xl flex flex-col md:flex-row">
          {/* Left Column: Title Block Data */}
          <div className="flex-1 p-6 sm:p-8 border-b md:border-b-0 md:border-r border-slate-200">
            <h3 className="text-lg leading-6 font-medium text-slate-900 mb-6 border-b pb-2">
              1. Dados do Carimbo / Legenda
            </h3>
            <div className="grid grid-cols-1 gap-y-4 gap-x-4 sm:grid-cols-2">
              {Object.entries({
                owner: 'Proprietário',
                cpf: 'CPF/CNPJ',
                areaName: 'Nome da Área/Imóvel',
                location: 'Localização',
                municipio: 'Município',
                insMunicipal: 'Inscrição Municipal',
                uf: 'Estado (UF)',
                matricula: 'Matrícula',
                dwgName: 'Nome do Arquivo DWG',
                art: 'ART',
                cartorio: 'Nome do Cartório',
                cns: 'Cartório (CNS)',
                desenho: 'Desenho',
                techResp: 'Responsável Técnico',
                crea: 'CREA/CAU',
                scale: 'Escala (ex: 1/1500)',
                date: 'Data',
                folha: 'Folha'
              }).map(([key, label]) => (
                <div key={key} className={['owner', 'areaName', 'location', 'dwgName', 'cartorio', 'techResp'].includes(key) ? 'sm:col-span-2' : ''}>
                  <label className="block text-sm font-medium text-slate-700">{label}</label>
                  <input
                    type="text"
                    name={key}
                    value={titleData[key as keyof typeof titleData] || ''}
                    onChange={onTitleChange}
                    className="mt-1 focus:ring-indigo-500 focus:border-indigo-500 block w-full shadow-sm sm:text-sm border-slate-300 rounded-md p-2 border"
                  />
                </div>
              ))}
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">Tamanho da Folha</label>
                <select
                  name="paperSize"
                  value={titleData.paperSize || 'A4'}
                  onChange={onTitleChange}
                  className="mt-1 focus:ring-indigo-500 focus:border-indigo-500 block w-full shadow-sm sm:text-sm border-slate-300 rounded-md p-2 border bg-white"
                >
                  <option value="A4">A4 (297 x 210 mm)</option>
                  <option value="A3">A3 (420 x 297 mm)</option>
                  <option value="A2">A2 (594 x 420 mm)</option>
                  <option value="A1">A1 (841 x 594 mm)</option>
                  <option value="A0">A0 (1189 x 841 mm)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Right Column: Data Input */}
          <div className="flex-1 p-6 sm:p-8 bg-slate-50">
            <h3 className="text-lg leading-6 font-medium text-slate-900 mb-6 border-b pb-2">
              2. Dados Topográficos
            </h3>

            <div className="mb-4 border-b border-slate-200">
              <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                <button
                  onClick={() => setActiveTab('saved')}
                  className={`${activeTab === 'saved'
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                    } whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center gap-2`}
                >
                  <FolderOpen className="w-4 h-4" /> Meus Projetos
                </button>
                <button
                  onClick={() => setActiveTab('upload')}
                  className={`${activeTab === 'upload'
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                    } whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center gap-2`}
                >
                  <Upload className="w-4 h-4" /> Novo por Arquivo
                </button>
                <button
                  onClick={() => setActiveTab('manual')}
                  className={`${activeTab === 'manual'
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                    } whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center gap-2`}
                >
                  <FileText className="w-4 h-4" /> Novo Manualmente
                </button>
              </nav>
            </div>

            {activeTab === 'saved' ? (
              <div className="mt-6 flex flex-col h-full bg-white p-4 rounded-md shadow-sm">
                <div className="flex-1 overflow-y-auto max-h-[350px] space-y-3">
                  {savedProjects.length === 0 ? (
                    <div className="text-center text-slate-500 py-8">
                      <FolderOpen className="mx-auto w-12 h-12 text-slate-300 mb-2" />
                      Você ainda não salvou nenhum projeto.
                    </div>
                  ) : (
                    savedProjects.map(proj => (
                      <div key={proj.id} className="bg-slate-50 border flex justify-between items-center border-slate-200 p-3 rounded-lg hover:shadow-md transition-shadow">
                        <div className="flex items-center gap-4">
                          {proj.thumbnail ? (
                            <img src={proj.thumbnail} alt="" className="w-16 h-12 object-cover rounded border border-slate-200" />
                          ) : (
                            <div className="w-16 h-12 bg-slate-200 rounded flex items-center justify-center border border-slate-300">
                              <MapIcon className="w-6 h-6 text-slate-400" />
                            </div>
                          )}
                          <div>
                            <h4 className="font-semibold text-slate-900">{proj.name}</h4>
                            <p className="text-xs text-slate-500 mt-1">Última edição: {new Date(proj.lastModified).toLocaleString('pt-BR')}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => {
                            const p = loadProject(proj.id);
                            if (p && onProjectLoad) onProjectLoad(p);
                          }} className="px-3 py-1.5 bg-indigo-100 text-indigo-700 text-xs font-semibold rounded hover:bg-indigo-200 transition-colors">
                            Abrir
                          </button>
                          <button onClick={() => {
                            if (window.confirm('Tem certeza que deseja excluir permanentemente este projeto?')) {
                              deleteProject(proj.id);
                              setSavedProjects(getProjectList());
                            }
                          }} className="p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 rounded transition-colors" title="Excluir Projeto">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : activeTab === 'upload' ? (
              <div className="mt-6">
                <label className="flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-md cursor-pointer hover:bg-slate-100 transition-colors bg-white">
                  <div className="space-y-1 text-center">
                    <Upload className="mx-auto h-12 w-12 text-slate-400" />
                    <div className="flex text-sm text-slate-600 justify-center">
                      <span className="relative rounded-md font-medium text-indigo-600 hover:text-indigo-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-indigo-500">
                        Fazer upload de um arquivo
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">TXT, CSV, KML ou .autoplan até 10MB</p>
                  </div>
                  <input type="file" className="sr-only" accept=".txt,.csv,.kml,.autoplan" onChange={handleFileUpload} />
                </label>
                <div className="mt-6 bg-blue-50 p-4 rounded-md">
                  <h4 className="text-sm font-medium text-blue-800 mb-2">Formato esperado (TXT/CSV):</h4>
                  <pre className="text-xs text-blue-700 bg-blue-100 p-2 rounded">ID;NORTE;ESTE{'\n'}V01;8502731.52;575577.86{'\n'}V02;8503098.77;575706.83</pre>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-col h-full">
                <div className="flex-1 overflow-y-auto max-h-[300px] pr-2 space-y-3">
                  <div className="grid grid-cols-12 gap-2 mb-2 px-1">
                    <div className="col-span-3 text-xs font-medium text-slate-500">ID</div>
                    <div className="col-span-4 text-xs font-medium text-slate-500">Norte (Y)</div>
                    <div className="col-span-4 text-xs font-medium text-slate-500">Este (X)</div>
                    <div className="col-span-1"></div>
                  </div>

                  {manualPoints.map((point, index) => (
                    <div key={index} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-3">
                        <input
                          type="text"
                          value={point.id}
                          onChange={(e) => handlePointChange(index, 'id', e.target.value)}
                          className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500"
                          placeholder="V01"
                        />
                      </div>
                      <div className="col-span-4">
                        <input
                          type="number"
                          value={point.n}
                          onChange={(e) => handlePointChange(index, 'n', e.target.value)}
                          className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500"
                          placeholder="8502731.52"
                        />
                      </div>
                      <div className="col-span-4">
                        <input
                          type="number"
                          value={point.e}
                          onChange={(e) => handlePointChange(index, 'e', e.target.value)}
                          className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500"
                          placeholder="575577.86"
                        />
                      </div>
                      <div className="col-span-1 flex justify-center">
                        <button
                          onClick={() => handleRemovePoint(index)}
                          className="text-slate-400 hover:text-red-500 transition-colors"
                          disabled={manualPoints.length === 1}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <button
                    onClick={handleAddPoint}
                    className="mt-2 flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-800 font-medium"
                  >
                    <Plus className="w-4 h-4" /> Adicionar Vértice
                  </button>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200">
                  <button
                    onClick={handleManualSubmit}
                    disabled={manualPoints.filter(p => p.id && p.n && p.e).length < 3}
                    className="w-full flex justify-center items-center gap-2 bg-indigo-600 text-white py-3 px-4 rounded-lg hover:bg-indigo-700 transition-colors font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Gerar Planta <ArrowRight className="w-4 h-4" />
                  </button>
                  <p className="text-xs text-center text-slate-500 mt-2">
                    Mínimo de 3 vértices necessários
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
