import React, { useState, useEffect } from 'react';
import { Upload, FileText, Map, Settings, Users, Plus, Trash2, History, RotateCcw, Layers, Download } from 'lucide-react';
import { PlantData, convertUTMtoWGS84 } from '../utils/geo';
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
  terrainAnalysis?: any;
  setTerrainAnalysis?: (data: any) => void;
}

export function Sidebar({ onDataLoaded, onTitleBlockChange, initialTitleData, plantData, onUpdateConfrontante, activeProjectId, onRollback, showSatellite, setShowSatellite, terrainAnalysis, setTerrainAnalysis }: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'data' | 'title' | 'confrontantes' | 'history' | 'terrain'>('title');
  const [revisions, setRevisions] = useState<Revision[]>([]);
  
  const [selectedEquidistance, setSelectedEquidistance] = useState<number>(5);
  const [isTerrainLoading, setIsTerrainLoading] = useState<boolean>(false);

  const generateContourAnalysis = async () => {
    if (!plantData) return;
    setIsTerrainLoading(true);

    try {
      // 1. Bounds of points
      let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
      plantData.points.forEach(p => {
        if (p.e < minE) minE = p.e;
        if (p.e > maxE) maxE = p.e;
        if (p.n < minN) minN = p.n;
        if (p.n > maxN) maxN = p.n;
      });

      const widthE = maxE - minE;
      const heightN = maxN - minN;
      const totalPoints = 400;
      const aspectRatio = widthE / heightN;
      
      let cols = Math.round(Math.sqrt(totalPoints * aspectRatio));
      let rows = Math.round(Math.sqrt(totalPoints / aspectRatio));
      cols = Math.max(10, Math.min(25, cols));
      rows = Math.max(10, Math.min(25, rows));

      const latitudes: number[] = [];
      const longitudes: number[] = [];
      const gridCoords: { e: number, n: number }[] = [];

      for (let r = 0; r < rows; r++) {
        const n = minN + (r / (rows - 1)) * (maxN - minN);
        for (let c = 0; c < cols; c++) {
          const e = minE + (c / (cols - 1)) * (maxE - minE);
          gridCoords.push({ e, n });
          const wgs = convertUTMtoWGS84(e, n, plantData.zone || 24, plantData.hemisphere || 'S');
          latitudes.push(wgs.lat);
          longitudes.push(wgs.lng);
        }
      }

      // 2. Fetch in batches
      const batchSize = 100;
      const elevations: number[] = [];
      
      for (let i = 0; i < gridCoords.length; i += batchSize) {
        const latBatch = latitudes.slice(i, i + batchSize);
        const lngBatch = longitudes.slice(i, i + batchSize);
        const url = `https://api.open-meteo.com/v1/elevation?latitude=${latBatch.join(',')}&longitude=${lngBatch.join(',')}`;
        const res = await fetch(url);
        const result = await res.json();
        if (result && result.elevation) {
          elevations.push(...result.elevation);
        } else {
          throw new Error("Resposta da API de altitude inválida");
        }
      }

      // Reconstruct 2D grid
      const grid: number[][] = [];
      for (let r = 0; r < rows; r++) {
        grid.push(elevations.slice(r * cols, (r + 1) * cols));
      }

      // Elevation bounds
      const validElevs = elevations.filter(val => val !== null && !isNaN(val));
      const elevationMin = Math.min(...validElevs);
      const elevationMax = Math.max(...validElevs);
      const elevationDifference = elevationMax - elevationMin;

      // 3. Marching Squares for levels
      const equidist = Number(selectedEquidistance) || 5;
      const levels: number[] = [];
      const startLevel = Math.ceil(elevationMin / equidist) * equidist;
      for (let lvl = startLevel; lvl <= elevationMax; lvl += equidist) {
        levels.push(lvl);
      }

      const xCoords = Array.from({ length: cols }, (_, c) => minE + (c / (cols - 1)) * widthE);
      const yCoords = Array.from({ length: rows }, (_, r) => minN + (r / (rows - 1)) * heightN);

      const contours: { level: number, segments: [number, number][][] }[] = [];

      levels.forEach(L => {
        const segments: [number, number][][] = [];

        for (let r = 0; r < rows - 1; r++) {
          const N_r = yCoords[r];
          const N_r1 = yCoords[r + 1];

          for (let c = 0; c < cols - 1; c++) {
            const E_c = xCoords[c];
            const E_c1 = xCoords[c + 1];

            const v_BL = grid[r][c];
            const v_BR = grid[r][c+1];
            const v_TR = grid[r+1][c+1];
            const v_TL = grid[r+1][c];

            const bl_above = v_BL >= L ? 1 : 0;
            const br_above = v_BR >= L ? 1 : 0;
            const tr_above = v_TR >= L ? 1 : 0;
            const tl_above = v_TL >= L ? 1 : 0;

            const index = (tl_above << 3) | (tr_above << 2) | (br_above << 1) | bl_above;

            if (index === 0 || index === 15) continue;

            const interpolate = (valA: number, valB: number, target: number): number => {
              const diff = valB - valA;
              if (Math.abs(diff) < 1e-9) return 0.5;
              return (target - valA) / diff;
            };

            const getTopInt = (): [number, number] => [E_c + interpolate(v_TL, v_TR, L) * (E_c1 - E_c), N_r1];
            const getRightInt = (): [number, number] => [E_c1, N_r1 + interpolate(v_TR, v_BR, L) * (N_r - N_r1)];
            const getBottomInt = (): [number, number] => [E_c1 + interpolate(v_BR, v_BL, L) * (E_c - E_c1), N_r];
            const getLeftInt = (): [number, number] => [E_c, N_r + interpolate(v_BL, v_TL, L) * (N_r1 - N_r)];

            let cellSegments: [number, number][][] = [];

            switch (index) {
              case 1: // BL
                cellSegments.push([getLeftInt(), getBottomInt()]);
                break;
              case 2: // BR
                cellSegments.push([getBottomInt(), getRightInt()]);
                break;
              case 3: // BL, BR
                cellSegments.push([getLeftInt(), getRightInt()]);
                break;
              case 4: // TR
                cellSegments.push([getTopInt(), getRightInt()]);
                break;
              case 5: // BL, TR (Saddle)
                cellSegments.push([getTopInt(), getRightInt()]);
                cellSegments.push([getBottomInt(), getLeftInt()]);
                break;
              case 6: // BR, TR
                cellSegments.push([getTopInt(), getBottomInt()]);
                break;
              case 7: // BL, BR, TR
                cellSegments.push([getLeftInt(), getTopInt()]);
                break;
              case 8: // TL
                cellSegments.push([getLeftInt(), getTopInt()]);
                break;
              case 9: // BL, TL
                cellSegments.push([getTopInt(), getBottomInt()]);
                break;
              case 10: // BR, TL (Saddle)
                cellSegments.push([getLeftInt(), getBottomInt()]);
                cellSegments.push([getTopInt(), getRightInt()]);
                break;
              case 11: // BL, BR, TL
                cellSegments.push([getTopInt(), getRightInt()]);
                break;
              case 12: // TR, TL
                cellSegments.push([getLeftInt(), getRightInt()]);
                break;
              case 13: // BL, TR, TL
                cellSegments.push([getBottomInt(), getRightInt()]);
                break;
              case 14: // BR, TR, TL
                cellSegments.push([getLeftInt(), getBottomInt()]);
                break;
            }

            segments.push(...cellSegments);
          }
        }

        if (segments.length > 0) {
          contours.push({ level: L, segments });
        }
      });

      if (setTerrainAnalysis) {
        setTerrainAnalysis({
          equidistance: equidist,
          elevationMin,
          elevationMax,
          elevationDifference,
          contoursCount: contours.length,
          grid,
          xCoords,
          yCoords,
          contours,
          showContours: true,
          showSlope: false,
          showHillshade: false,
          includeInMemorial: true
        });
      }
    } catch (e: any) {
      console.error(e);
      alert("Erro ao calcular curvas de nível: " + e.message);
    } finally {
      setIsTerrainLoading(false);
    }
  };

  const handleExportGeoJSON = () => {
    if (!terrainAnalysis || !plantData) return;

    const features = [];

    for (const contour of terrainAnalysis.contours) {
      const coordinatesWGS84: [number, number][][] = [];

      for (const seg of contour.segments) {
        const pt1 = convertUTMtoWGS84(seg[0][0], seg[0][1], plantData.zone || 24, plantData.hemisphere || 'S');
        const pt2 = convertUTMtoWGS84(seg[1][0], seg[1][1], plantData.zone || 24, plantData.hemisphere || 'S');
        
        coordinatesWGS84.push([
          [pt1.lng, pt1.lat],
          [pt2.lng, pt2.lat]
        ] as any);
      }

      features.push({
        type: "Feature",
        properties: {
          elevation: contour.level,
          unit: "meters"
        },
        geometry: {
          type: "MultiLineString",
          coordinates: coordinatesWGS84
        }
      });
    }

    const geojson = {
      type: "FeatureCollection",
      name: `Curvas_Nivel_${titleData.areaName || 'Imovel'}`,
      crs: {
        type: "name",
        properties: {
          name: "urn:ogc:def:crs:OGC:1.3:CRS84"
        }
      },
      features
    };

    const jsonStr = JSON.stringify(geojson, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Curvas_Nivel_${(titleData.areaName || 'Imovel').replace(/\s+/g, '_')}.geojson`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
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
          className={`flex-1 py-3 text-[10px] font-semibold text-center ${activeTab === 'data' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('data')}
        >
          Dados
        </button>
        <button
          className={`flex-1 py-3 text-[10px] font-semibold text-center ${activeTab === 'title' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
          onClick={() => setActiveTab('title')}
        >
          Selo
        </button>
        {plantData && (
          <button
            className={`flex-1 py-3 text-[10px] font-semibold text-center ${activeTab === 'confrontantes' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            onClick={() => setActiveTab('confrontantes')}
          >
            Confront.
          </button>
        )}
        {plantData && (
          <button
            className={`flex-1 py-3 text-[10px] font-semibold text-center ${activeTab === 'terrain' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
            onClick={() => setActiveTab('terrain')}
            title="Análise de Relevo e Curvas de Nível"
          >
            Relevo
          </button>
        )}
        {activeProjectId && (
          <button
            className={`flex-1 py-3 text-[10px] font-semibold text-center ${activeTab === 'history' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-slate-500 hover:text-slate-700'}`}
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
        ) : activeTab === 'history' ? (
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
        ) : activeTab === 'terrain' ? (
          <div className="space-y-4 pb-10">
            <h3 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" /> Análise de Terreno
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Gere curvas de nível, declividade e sombreado de relevo (hillshade) a partir de dados de satélite SRTM NASA (~30m).
            </p>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                  Equidistância das Curvas
                </label>
                <select
                  value={selectedEquidistance}
                  onChange={(e) => setSelectedEquidistance(Number(e.target.value))}
                  disabled={isTerrainLoading}
                  className="w-full p-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all bg-white"
                >
                  <option value={1}>1 metro</option>
                  <option value={2}>2 metros</option>
                  <option value={5}>5 metros (Padrão)</option>
                  <option value={10}>10 metros</option>
                  <option value={20}>20 metros</option>
                </select>
              </div>

              <button
                onClick={generateContourAnalysis}
                disabled={isTerrainLoading || !plantData}
                className={`w-full py-2.5 px-4 rounded-lg font-semibold text-xs shadow-md transition-all flex items-center justify-center gap-2 ${
                  isTerrainLoading 
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 cursor-pointer'
                }`}
              >
                {isTerrainLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Gerando Análise...
                  </>
                ) : (
                  'Gerar Análise'
                )}
              </button>
            </div>

            {terrainAnalysis && (
              <div className="space-y-4 animate-in fade-in duration-200">
                {/* Stats Panel */}
                <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b pb-1 mb-2">
                    Resultados do Relevo
                  </h4>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Elevação:</span>
                      <span className="font-semibold text-slate-800">
                        {Math.round(terrainAnalysis.elevationMin)}m – {Math.round(terrainAnalysis.elevationMax)}m
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Desnível total:</span>
                      <span className="font-semibold text-slate-800">
                        {Math.round(terrainAnalysis.elevationDifference)}m
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-500 block">Curvas geradas:</span>
                      <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-md inline-block mt-1 font-mono">
                        {(terrainAnalysis.contours || []).reduce((sum: number, c: any) => sum + (c.segments || []).length, 0)} segmento(s) em {(terrainAnalysis.contours || []).length} curva(s)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Layer Control Panel */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b pb-1 mb-2">
                    Visualização das Camadas
                  </h4>
                  
                  {/* Contours toggle */}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs font-medium text-slate-700">Curvas de Nível</span>
                    <button
                      onClick={() => setTerrainAnalysis?.({
                        ...terrainAnalysis,
                        showContours: !terrainAnalysis.showContours
                      })}
                      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${terrainAnalysis.showContours ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${terrainAnalysis.showContours ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Slope toggle */}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs font-medium text-slate-700">Declividade (Mapa Térmico)</span>
                    <button
                      onClick={() => setTerrainAnalysis?.({
                        ...terrainAnalysis,
                        showSlope: !terrainAnalysis.showSlope
                      })}
                      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${terrainAnalysis.showSlope ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${terrainAnalysis.showSlope ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Hillshade toggle */}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs font-medium text-slate-700">Hillshade (Sombreado 3D)</span>
                    <button
                      onClick={() => setTerrainAnalysis?.({
                        ...terrainAnalysis,
                        showHillshade: !terrainAnalysis.showHillshade
                      })}
                      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${terrainAnalysis.showHillshade ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${terrainAnalysis.showHillshade ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Include in Memorial/Map toggle */}
                  <div className="flex items-center justify-between py-1 border-t pt-3 mt-2">
                    <div>
                      <span className="text-xs font-bold text-slate-700 block">Incluir no Memorial/Mapa</span>
                      <span className="text-[10px] text-slate-500">Exibe as curvas na impressão em PDF</span>
                    </div>
                    <button
                      onClick={() => setTerrainAnalysis?.({
                        ...terrainAnalysis,
                        includeInMemorial: !terrainAnalysis.includeInMemorial
                      })}
                      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${terrainAnalysis.includeInMemorial ? 'bg-indigo-600' : 'bg-slate-200'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${terrainAnalysis.includeInMemorial ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>

                {/* Exporter */}
                <button
                  onClick={handleExportGeoJSON}
                  className="w-full py-2 px-4 bg-white border border-slate-300 rounded-lg text-slate-700 font-semibold text-xs shadow-sm hover:bg-slate-50 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-slate-500" />
                  Exportar Curvas (GeoJSON)
                </button>
                
                <p className="text-[10px] text-slate-400 text-center italic mt-2">
                  * Análise baseada em dados SRTM. Não substitui levantamentos topográficos profissionais.
                </p>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
