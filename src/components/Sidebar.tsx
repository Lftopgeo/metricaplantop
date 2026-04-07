import React, { useState, useEffect } from 'react';
import { Upload, FileText, Map, Settings, Users, Plus, Trash2, History, RotateCcw, Layers } from 'lucide-react';
import { PlantData } from '../utils/geo';
import { Revision, getRevisions } from '../utils/storage';

interface SidebarProps {
  onDataLoaded: (data: string, type: 'txt' | 'kml') => void;
  onTitleBlockChange: (data: any) => void;
  initialTitleData?: any;
  plantData?: PlantData | null;
  onUpdateConfrontante?: (index: number, data: any) => void;
  activeProjectId?: string | null;
  onRollback?: (revision: Revision) => void;
  showSatellite?: boolean;
  setShowSatellite?: (show: boolean) => void;
}

export function Sidebar({ onDataLoaded, onTitleBlockChange, initialTitleData, plantData, onUpdateConfrontante, activeProjectId, onRollback, showSatellite, setShowSatellite }: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'data' | 'title' | 'confrontantes' | 'history'>('title');
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [manualPoints, setManualPoints] = useState([{ id: 'V01', n: '', e: '' }]);
  const [titleData, setTitleData] = useState(initialTitleData || {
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
    folha: '01/01'
  });

  useEffect(() => {
    if (initialTitleData) {
      setTitleData(initialTitleData);
    }
  }, [initialTitleData]);

  useEffect(() => {
    if (activeTab === 'history' && activeProjectId) {
      setRevisions(getRevisions(activeProjectId));
    }
  }, [activeTab, activeProjectId]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const type = file.name.toLowerCase().endsWith('.kml') ? 'kml' : 'txt';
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

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const newData = { ...titleData, [e.target.name]: e.target.value };
    setTitleData(newData);
    onTitleBlockChange(newData);
  };

  return (
    <div className="w-80 bg-slate-50 border-r border-slate-200 h-screen flex flex-col overflow-y-auto">
      <div className="p-6 border-b border-slate-200">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Map className="w-6 h-6 text-indigo-600" />
          AutoPlan
        </h1>
        <p className="text-sm text-slate-500 mt-1">Gerador de Plantas Topográficas</p>
        
        <div className="mt-4 flex items-center justify-between p-2 bg-indigo-50 rounded-md border border-indigo-100">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-semibold text-indigo-900">Satélite (Mapbox)</span>
          </div>
          <button
            onClick={() => setShowSatellite?.(!showSatellite)}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${showSatellite ? 'bg-indigo-600' : 'bg-slate-200'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${showSatellite ? 'translate-x-4' : 'translate-x-0'}`} />
          </button>
        </div>
      </div>

      <div className="flex border-b border-slate-200">
        <button
          className={`flex-1 py-3 text-xs font-medium ${activeTab === 'data' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('data')}
        >
          Dados
        </button>
        <button
          className={`flex-1 py-3 text-xs font-medium ${activeTab === 'title' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('title')}
        >
          Selo
        </button>
        {plantData && (
          <button
            className={`flex-1 py-3 text-xs font-medium ${activeTab === 'confrontantes' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            onClick={() => setActiveTab('confrontantes')}
          >
            Confrontantes
          </button>
        )}
        {activeProjectId && (
          <button
            className={`flex-1 py-3 text-xs font-medium ${activeTab === 'history' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            onClick={() => setActiveTab('history')}
          >
            Histórico
          </button>
        )}
      </div>

      <div className="p-6 flex-1">
        {activeTab === 'data' ? (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <Upload className="w-4 h-4" /> Importar Arquivo
              </h3>
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-300 border-dashed rounded-lg cursor-pointer bg-white hover:bg-slate-50 transition-colors">
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  <Upload className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-sm text-slate-500"><span className="font-semibold">Clique para upload</span> ou arraste</p>
                  <p className="text-xs text-slate-400 mt-1">TXT, CSV ou KML</p>
                </div>
                <input type="file" className="hidden" accept=".txt,.csv,.kml" onChange={handleFileUpload} />
              </label>
            </div>

            <div className="relative">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-slate-50 px-2 text-xs text-slate-500 uppercase tracking-wide">Ou insira manualmente</span>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4" /> Entrada Manual
              </h3>
              
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                <div className="grid grid-cols-12 gap-1 mb-1 px-1">
                  <div className="col-span-3 text-[10px] font-medium text-slate-500">ID</div>
                  <div className="col-span-4 text-[10px] font-medium text-slate-500">Norte (Y)</div>
                  <div className="col-span-4 text-[10px] font-medium text-slate-500">Este (X)</div>
                  <div className="col-span-1"></div>
                </div>
                
                {manualPoints.map((point, index) => (
                  <div key={index} className="grid grid-cols-12 gap-1 items-center">
                    <div className="col-span-3">
                      <input
                        type="text"
                        value={point.id}
                        onChange={(e) => handlePointChange(index, 'id', e.target.value)}
                        className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                        placeholder="V01"
                      />
                    </div>
                    <div className="col-span-4">
                      <input
                        type="number"
                        value={point.n}
                        onChange={(e) => handlePointChange(index, 'n', e.target.value)}
                        className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                        placeholder="8502731.52"
                      />
                    </div>
                    <div className="col-span-4">
                      <input
                        type="number"
                        value={point.e}
                        onChange={(e) => handlePointChange(index, 'e', e.target.value)}
                        className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                        placeholder="575577.86"
                      />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button
                        onClick={() => handleRemovePoint(index)}
                        className="text-slate-400 hover:text-red-500 transition-colors"
                        disabled={manualPoints.length === 1}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
                
                <button
                  onClick={handleAddPoint}
                  className="mt-2 flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                >
                  <Plus className="w-3 h-3" /> Adicionar Vértice
                </button>
              </div>

              <button
                onClick={handleManualSubmit}
                disabled={manualPoints.filter(p => p.id && p.n && p.e).length < 3}
                className="mt-4 w-full bg-indigo-600 text-white py-2 px-4 rounded-lg hover:bg-indigo-700 transition-colors font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Processar Dados
              </button>
            </div>
          </div>
        ) : activeTab === 'title' ? (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <Settings className="w-4 h-4" /> Informações do Selo
            </h3>
            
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
              <div key={key}>
                <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <input
                  type="text"
                  name={key}
                  value={titleData[key as keyof typeof titleData] || ''}
                  onChange={handleTitleChange}
                  className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            ))}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tamanho da Folha</label>
              <select
                name="paperSize"
                value={titleData.paperSize || 'A4'}
                onChange={handleTitleChange}
                className="w-full p-2 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
              >
                <option value="A4">A4 (297 x 210 mm)</option>
                <option value="A3">A3 (420 x 297 mm)</option>
                <option value="A2">A2 (594 x 420 mm)</option>
                <option value="A1">A1 (841 x 594 mm)</option>
                <option value="A0">A0 (1189 x 841 mm)</option>
              </select>
            </div>
          </div>
        ) : activeTab === 'confrontantes' ? (
          <div className="space-y-4 pb-10">
            <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <Users className="w-4 h-4" /> Confrontantes
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Preencha os dados dos vizinhos para cada segmento da propriedade.
            </p>
            {plantData?.segments.map((seg, index) => (
              <div key={index} className="border border-slate-200 rounded-md p-3 bg-white shadow-sm">
                <h4 className="text-xs font-bold text-slate-700 mb-2 border-b pb-1">
                  Segmento: {seg.start.id} ➔ {seg.end.id}
                </h4>
                <div className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Proprietário</label>
                    <input 
                      type="text" 
                      className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                      value={seg.confrontante?.nome || ''}
                      onChange={(e) => onUpdateConfrontante?.(index, { ...seg.confrontante, nome: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">Matrícula</label>
                      <input 
                        type="text" 
                        className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                        value={seg.confrontante?.matricula || ''}
                        onChange={(e) => onUpdateConfrontante?.(index, { ...seg.confrontante, matricula: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">CNS</label>
                      <input 
                        type="text" 
                        className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                        value={seg.confrontante?.cns || ''}
                        onChange={(e) => onUpdateConfrontante?.(index, { ...seg.confrontante, cns: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">CPF/CNPJ</label>
                    <input 
                      type="text" 
                      className="w-full p-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500"
                      value={seg.confrontante?.cpfCnpj || ''}
                      onChange={(e) => onUpdateConfrontante?.(index, { ...seg.confrontante, cpfCnpj: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4 pb-10">
            <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <History className="w-4 h-4" /> Histórico de Revisões
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Cada alteração importante é salva automaticamente. Você pode restaurar qualquer versão anterior.
            </p>
            
            <div className="space-y-3">
              {revisions.length === 0 ? (
                <div className="text-center py-8 text-slate-400">
                  <History className="w-8 h-8 mx-auto mb-2 opacity-20" />
                  <p className="text-xs">Nenhuma revisão encontrada para este projeto.</p>
                </div>
              ) : (
                revisions.map((rev) => (
                  <div key={rev.id} className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm hover:border-indigo-300 transition-colors">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <p className="text-xs font-bold text-slate-700">
                          {new Date(rev.timestamp).toLocaleString('pt-BR')}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          ID: {rev.id.split('_')[1]}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          if (window.confirm('Deseja restaurar esta versão? Alterações não salvas na versão atual serão perdidas.')) {
                            onRollback?.(rev);
                          }
                        }}
                        className="flex items-center gap-1 px-2 py-1 bg-indigo-50 text-indigo-600 rounded text-[10px] font-bold hover:bg-indigo-100 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" /> Restaurar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
