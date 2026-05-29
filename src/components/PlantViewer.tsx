import React, { useRef, useEffect, useState } from 'react';
import { PlantData, Segment, generateDXF, Drawing, CustomText, processPoints } from '../utils/geo';
import { Download, Printer, FileCode, Map, FileText, Hand, Move, ZoomIn, ZoomOut, Type, Save, Circle, Square, Minus, Eraser, Layers, FileSpreadsheet, Users } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { convertUTMtoWGS84 } from '../utils/geo';
import { Document, Packer, Paragraph, TextRun, AlignmentType, Table, TableRow, TableCell, WidthType, VerticalAlign, BorderStyle } from 'docx';
import { saveAs } from 'file-saver';

import { Offset } from '../utils/storage';

interface PlantViewerProps {
  data: PlantData | null;
  setPlantData: React.Dispatch<React.SetStateAction<PlantData | null>>;
  titleData: any;
  setTitleData: React.Dispatch<React.SetStateAction<any>>;
  textOverrides: Record<string, string>;
  setTextOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  customTexts: CustomText[];
  setCustomTexts: React.Dispatch<React.SetStateAction<CustomText[]>>;
  textOffsets: Record<string, Offset>;
  setTextOffsets: React.Dispatch<React.SetStateAction<Record<string, Offset>>>;
  drawings: Drawing[];
  setDrawings: React.Dispatch<React.SetStateAction<Drawing[]>>;
  polygonStyle: any;
  setPolygonStyle: React.Dispatch<React.SetStateAction<any>>;
  vertexScaleFactor: number;
  setVertexScaleFactor: React.Dispatch<React.SetStateAction<number>>;
  visibleLayers: Record<string, boolean>;
  setVisibleLayers: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  titleBlockStyle: any;
  setTitleBlockStyle: React.Dispatch<React.SetStateAction<any>>;
  showSatellite?: boolean;
  mapboxToken?: string;
  terrainAnalysis?: any;
  setTerrainAnalysis?: (data: any) => void;
}

export function PlantViewer({
  data,
  setPlantData,
  titleData,
  setTitleData,
  textOverrides,
  setTextOverrides,
  customTexts,
  setCustomTexts,
  textOffsets,
  setTextOffsets,
  drawings,
  setDrawings,
  polygonStyle,
  setPolygonStyle,
  vertexScaleFactor,
  setVertexScaleFactor,
  visibleLayers,
  setVisibleLayers,
  titleBlockStyle,
  setTitleBlockStyle,
  showSatellite,
  mapboxToken,
  terrainAnalysis,
  setTerrainAnalysis
}: PlantViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [baseViewBox, setBaseViewBox] = useState({ x: 0, y: 0, w: 800, h: 600 });
  const [points, setPoints] = useState<{ x: number, y: number, id: string }[]>([]);
  const [segments, setSegments] = useState<(Segment & { midX: number, midY: number, angle: number })[]>([]);
  const [bounds, setBounds] = useState({ minE: 0, maxE: 0, minN: 0, maxN: 0, padding: 50 });
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  // Helper functions for Terrain Analysis
  const toSvgX = (easting: number) => easting - bounds.minE + bounds.padding;
  const toSvgY = (northing: number) => bounds.maxN - northing + bounds.padding;

  function isPointInPolygon(pt: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y))
          && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  const isHiddenForPrint = isExportingPDF && terrainAnalysis && !terrainAnalysis.includeInMemorial;

  const renderHillshade = () => {
    if (!terrainAnalysis || !terrainAnalysis.showHillshade || isHiddenForPrint) return null;
    const { grid, xCoords, yCoords } = terrainAnalysis;
    const rows = grid.length;
    const cols = grid[0].length;
    const cells = [];

    for (let r = 0; r < rows - 1; r++) {
      const N_r = yCoords[r];
      const N_r1 = yCoords[r + 1];
      const dy = N_r1 - N_r;
      const y_bottom = toSvgY(N_r);
      const y_top = toSvgY(N_r1);

      for (let c = 0; c < cols - 1; c++) {
        const E_c = xCoords[c];
        const E_c1 = xCoords[c + 1];
        const dx = E_c1 - E_c;
        const x_left = toSvgX(E_c);
        const x_right = toSvgX(E_c1);

        const cx = (x_left + x_right) / 2;
        const cy = (y_top + y_bottom) / 2;

        if (points.length >= 3 && !isPointInPolygon({ x: cx, y: cy }, points)) {
          continue;
        }

        const v_BL = grid[r][c];
        const v_BR = grid[r][c+1];
        const v_TR = grid[r+1][c+1];
        const v_TL = grid[r+1][c];

        const gx = ((v_TR + v_BR) - (v_TL + v_BL)) / (2 * (dx || 1));
        const gy = ((v_TL + v_TR) - (v_BL + v_BR)) / (2 * (dy || 1));

        const nx = -gx;
        const ny = -gy;
        const nz = 1;
        const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);

        const lx = -0.5;
        const ly = 0.5;
        const lz = 0.707;
        const dot = (nx * lx + ny * ly + nz * lz) / nLen;
        const intensity = Math.max(0, Math.min(1, dot));
        const gray = Math.round(intensity * 255);

        cells.push(
          <polygon
            key={`hillshade-${r}-${c}`}
            points={`${x_left},${y_top} ${x_right},${y_top} ${x_right},${y_bottom} ${x_left},${y_bottom}`}
            fill={`rgb(${gray}, ${gray}, ${gray})`}
            fillOpacity={0.4}
            stroke={`rgb(${gray}, ${gray}, ${gray})`}
            strokeWidth={0.5}
            style={{ pointerEvents: 'none' }}
          />
        );
      }
    }

    return <g className={!terrainAnalysis.includeInMemorial ? 'print-hidden-terrain' : ''}>{cells}</g>;
  };

  const renderSlope = () => {
    if (!terrainAnalysis || !terrainAnalysis.showSlope || isHiddenForPrint) return null;
    const { grid, xCoords, yCoords } = terrainAnalysis;
    const rows = grid.length;
    const cols = grid[0].length;
    const cells = [];

    const getSlopeColor = (p: number) => {
      if (p <= 5) return '#10b981'; // green
      if (p <= 15) return '#84cc16'; // lime
      if (p <= 30) return '#eab308'; // yellow
      if (p <= 45) return '#f97316'; // orange
      return '#ef4444'; // red
    };

    for (let r = 0; r < rows - 1; r++) {
      const N_r = yCoords[r];
      const N_r1 = yCoords[r + 1];
      const dy = N_r1 - N_r;
      const y_bottom = toSvgY(N_r);
      const y_top = toSvgY(N_r1);

      for (let c = 0; c < cols - 1; c++) {
        const E_c = xCoords[c];
        const E_c1 = xCoords[c + 1];
        const dx = E_c1 - E_c;
        const x_left = toSvgX(E_c);
        const x_right = toSvgX(E_c1);

        const cx = (x_left + x_right) / 2;
        const cy = (y_top + y_bottom) / 2;

        if (points.length >= 3 && !isPointInPolygon({ x: cx, y: cy }, points)) {
          continue;
        }

        const v_BL = grid[r][c];
        const v_BR = grid[r][c+1];
        const v_TR = grid[r+1][c+1];
        const v_TL = grid[r+1][c];

        const gx = ((v_TR + v_BR) - (v_TL + v_BL)) / (2 * (dx || 1));
        const gy = ((v_TL + v_TR) - (v_BL + v_BR)) / (2 * (dy || 1));

        const slope = Math.sqrt(gx * gx + gy * gy);
        const slopePercent = slope * 100;
        const color = getSlopeColor(slopePercent);

        cells.push(
          <polygon
            key={`slope-${r}-${c}`}
            points={`${x_left},${y_top} ${x_right},${y_top} ${x_right},${y_bottom} ${x_left},${y_bottom}`}
            fill={color}
            fillOpacity={0.4}
            stroke={color}
            strokeWidth={0.5}
            style={{ pointerEvents: 'none' }}
          />
        );
      }
    }

    return <g className={!terrainAnalysis.includeInMemorial ? 'print-hidden-terrain' : ''}>{cells}</g>;
  };

  const renderContours = () => {
    if (!terrainAnalysis || !terrainAnalysis.showContours || isHiddenForPrint) return null;
    const { contours, equidistance } = terrainAnalysis;
    const lineElements: React.ReactNode[] = [];
    const textElements: React.ReactNode[] = [];
    const eq = Number(equidistance) || 5;

    (contours || []).forEach((contour: any, contourIdx: number) => {
      const isMaster = Math.round(contour.level) % (5 * eq) === 0;
      
      const strokeColor = isMaster ? '#783d19' : '#b97a57';
      const strokeWidth = isMaster ? baseTextSize * 0.18 : baseTextSize * 0.08;
      const opacity = isMaster ? 0.9 : 0.6;

      const insideSegments = contour.segments.map((seg: any, segIdx: number) => {
        const x1 = toSvgX(seg[0][0]);
        const y1 = toSvgY(seg[0][1]);
        const x2 = toSvgX(seg[1][0]);
        const y2 = toSvgY(seg[1][1]);
        return {
          id: `${contourIdx}-${segIdx}`,
          x1, y1, x2, y2,
          mx: (x1 + x2) / 2,
          my: (y1 + y2) / 2
        };
      }).filter((s: any) => points.length >= 3 ? isPointInPolygon({ x: s.mx, y: s.my }, points) : true);

      if (insideSegments.length === 0) return;

      insideSegments.forEach((s: any) => {
        lineElements.push(
          <line
            key={`contour-line-${s.id}`}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeOpacity={opacity}
            style={{ pointerEvents: 'none' }}
          />
        );
      });

      if (isMaster && insideSegments.length > 0) {
        for (let k = Math.floor(insideSegments.length / 2) % 30; k < insideSegments.length; k += 30) {
          const s = insideSegments[k];
          let textAngle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1) * (180 / Math.PI);
          if (textAngle > 90 || textAngle < -90) {
            textAngle += 180;
          }

          textElements.push(
            <g
              key={`contour-label-${s.id}`}
              transform={`translate(${s.mx}, ${s.my}) rotate(${textAngle})`}
              className="select-none pointer-events-none"
            >
              <rect
                x={-baseTextSize * 1.0}
                y={-baseTextSize * 0.4}
                width={baseTextSize * 2.0}
                height={baseTextSize * 0.8}
                fill="#ffffff"
                opacity={0.85}
              />
              <text
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={baseTextSize * 0.75}
                fill="#783d19"
                fontWeight="bold"
              >
                {Math.round(contour.level)}
              </text>
            </g>
          );
        }
      }
    });

    return (
      <g className={!terrainAnalysis.includeInMemorial ? 'print-hidden-terrain' : ''}>
        {lineElements}
        {textElements}
      </g>
    );
  };

  // Interactive Tools State
  const [mode, setMode] = useState<'pan' | 'move' | 'add-text' | 'draw-circle' | 'draw-rectangle' | 'draw-polyline' | 'eraser' | 'set-confrontante-path'>('pan');
  const [pathStartVertexId, setPathStartVertexId] = useState<string | null>(null);
  const [pathEndVertexId, setPathEndVertexId] = useState<string | null>(null);
  const [showConfrontanteModal, setShowConfrontanteModal] = useState<boolean>(false);
  const [confrontanteForm, setConfrontanteForm] = useState({
    nome: '',
    matricula: '',
    cns: '',
    cpfCnpj: ''
  });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const [textScaleFactor, setTextScaleFactor] = useState(1);
  const [drawingStrokeWidth, setDrawingStrokeWidth] = useState(2);

  // Drawing Tools State
  const [currentDrawing, setCurrentDrawing] = useState<{x: number, y: number} | null>(null);
  const [currentMousePos, setCurrentMousePos] = useState<{x: number, y: number} | null>(null);
  const [polylinePoints, setPolylinePoints] = useState<{x: number, y: number}[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Text Editing State
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [editInputValue, setEditInputValue] = useState("");
  const [editInputPos, setEditInputPos] = useState<{ x: number, y: number } | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  useEffect(() => {
    if (!data || data.points.length === 0) return;

    // Calculate bounding box
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    data.points.forEach(p => {
      if (p.e < minE) minE = p.e;
      if (p.e > maxE) maxE = p.e;
      if (p.n < minN) minN = p.n;
      if (p.n > maxN) maxN = p.n;
    });

    const dataWidth = maxE - minE;
    const dataHeight = maxN - minN;

    // Dynamic padding: 15% of the largest dimension, minimum 20m
    const padding = Math.max(Math.max(dataWidth, dataHeight) * 0.15, 20);

    const contentWidth = dataWidth + padding * 2;
    const contentHeight = dataHeight + padding * 2;

    const mappedPoints = data.points.map(p => ({
      id: p.id,
      x: p.e - minE + padding,
      y: maxN - p.n + padding
    }));

    const mappedSegments = data.segments.map((seg, i) => {
      const start = mappedPoints[i];
      const end = mappedPoints[(i + 1) % mappedPoints.length];
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;

      let angle = Math.atan2(end.y - start.y, end.x - start.x) * (180 / Math.PI);
      if (angle > 90 || angle < -90) {
        angle += 180;
      }

      return { ...seg, midX, midY, angle };
    });

    setPoints(mappedPoints);
    setSegments(mappedSegments);
    setBounds({ minE, maxE, minN, maxN, padding });

    // Reset pan and zoom on new data
    setPan({ x: 0, y: 0 });
    setZoom(1);

    const updateViewBox = () => {
      if (!containerRef.current) return;

      const containerWidth = containerRef.current.clientWidth;
      const containerHeight = containerRef.current.clientHeight;
      if (containerWidth === 0 || containerHeight === 0) return;

      const containerRatio = containerWidth / containerHeight;
      const contentRatio = contentWidth / contentHeight;

      let finalWidth = contentWidth;
      let finalHeight = contentHeight;

      if (containerRatio > contentRatio) {
        // Container is wider. Match height, expand width.
        finalWidth = contentHeight * containerRatio;
      } else {
        // Container is taller. Match width, expand height.
        finalHeight = contentWidth / containerRatio;
      }

      const xOffset = -(finalWidth - contentWidth) / 2;
      const yOffset = -(finalHeight - contentHeight) / 2;

      setBaseViewBox({ x: xOffset, y: yOffset, w: finalWidth, h: finalHeight });
    };

    // Initial update
    updateViewBox();

    // Observe container resizes
    const resizeObserver = new ResizeObserver(() => {
      updateViewBox();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [data]);

  // Mapbox Initialization
  useEffect(() => {
    if (showSatellite && mapboxToken && mapContainerRef.current && !mapRef.current) {
      mapboxgl.accessToken = mapboxToken;
      const map = new mapboxgl.Map({
        container: mapContainerRef.current,
        style: 'mapbox://styles/mapbox/satellite-v9',
        center: [-38.32, -12.69], // Default Camaçari
        zoom: 15,
        interactive: false,
        attributionControl: false
      });
      mapRef.current = map;
      map.on('load', () => {
        // Force resize so the map fills the container correctly
        map.resize();
      });
    } else if (!showSatellite && mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
  }, [showSatellite, mapboxToken]);

  // Sync Mapbox Camera with SVG
  useEffect(() => {
    if (showSatellite && mapRef.current && data && bounds.maxE && containerRef.current) {
      const viewW = baseViewBox.w / zoom;
      const viewH = baseViewBox.h / zoom;
      const centerX = baseViewBox.x + pan.x + viewW / 2;
      const centerY = baseViewBox.y + pan.y + viewH / 2;

      // Transform SVG center to UTM
      const ec = centerX - bounds.padding + bounds.minE;
      const nc = bounds.maxN + bounds.padding - centerY;

      // UTM to Lat/Lng
      const { lat, lng } = convertUTMtoWGS84(ec, nc, data.zone || 24, data.hemisphere || 'S');

      // Calculate Zoom
      const containerWidth = containerRef.current.clientWidth;
      if (containerWidth > 0) {
        const metersPerPixel = viewW / containerWidth;
        // Formula: metersPerPixel = 156543.03392 * cos(lat) / 2^zoom
        const mbZoom = Math.log2((156543.03392 * Math.cos(lat * Math.PI / 180)) / metersPerPixel);
        
        mapRef.current.jumpTo({
          center: [lng, lat],
          zoom: mbZoom
        });
      }
    }
  }, [showSatellite, pan, zoom, baseViewBox, data, bounds]);

  // Calculate generated scale based on auto-fit to A4 drawing area
  const svgWidthMm = 188;
  const svgHeightMm = 200;
  const scaleX = (baseViewBox.w * 1000) / svgWidthMm;
  const scaleY = (baseViewBox.h * 1000) / svgHeightMm;
  const generatedScaleDenominator = Math.max(scaleX, scaleY) || 1000;

  // 1/1000 -> 1.75mm text size. 1mm on paper = 1m in SVG at 1:1000.
  const baseTextSize = (generatedScaleDenominator / 1000) * 1.75 * textScaleFactor;

  // Helper for inline editing in Title Block
  const EditableField = ({ name, value, className, multiline = false }: { name: string, value: string, className?: string, multiline?: boolean }) => {
    const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
      const newValue = e.currentTarget.innerText || e.currentTarget.textContent || '';
      setTitleData((prev: any) => ({ ...prev, [name]: newValue }));
    };

    return React.createElement(
      multiline ? 'div' : 'span',
      {
        contentEditable: true,
        suppressContentEditableWarning: true,
        className: `outline-none hover:bg-slate-50 hover:ring-1 hover:ring-slate-300 rounded px-0.5 transition-colors cursor-text ${className || ''}`,
        onBlur: handleBlur,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (!multiline && e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLElement).blur();
          }
        }
      },
      value
    );
  };

  const renderDraggable = (id: string, children: React.ReactNode, className: string = "", initialText: string = "") => {
    const offset = textOffsets[id] || { x: 0, y: 0 };
    const displayText = textOverrides[id] !== undefined ? textOverrides[id] : initialText;
    
    return (
      <div
        className={`${mode === 'move' ? 'cursor-move' : ''} ${className}`}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)`, position: 'relative', zIndex: mode === 'move' ? 50 : 'auto' }}
        onMouseDown={(e) => {
          if (mode === 'move') {
            e.stopPropagation();
            e.preventDefault();
            setDraggingTextId(id);
            setDragStart({ x: e.clientX, y: e.clientY });
          }
        }}
        onDoubleClick={initialText ? (e) => handleTextDoubleClick(e, id, initialText) : undefined}
      >
        {initialText ? displayText : children}
      </div>
    );
  };

  // Helper to get segment indices between start and end vertex
  const getPathSegments = (startId: string | null, endId: string | null): number[] => {
    if (!data || !startId || !endId) return [];
    
    const startIdx = data.points.findIndex(p => p.id === startId);
    const endIdx = data.points.findIndex(p => p.id === endId);
    if (startIdx === -1 || endIdx === -1) return [];

    const segmentIndexes: number[] = [];
    let currentIdx = startIdx;
    let safeguard = 0; // prevent infinite loops
    
    while (currentIdx !== endIdx && safeguard < data.points.length * 2) {
      segmentIndexes.push(currentIdx);
      currentIdx = (currentIdx + 1) % data.points.length;
      safeguard++;
    }
    return segmentIndexes;
  };

  // Helper to handle bulk update of confrontante path
  const handleBulkConfrontanteSave = () => {
    if (!data || !pathStartVertexId || !pathEndVertexId) return;
    
    const indexes = getPathSegments(pathStartVertexId, pathEndVertexId);
    if (indexes.length === 0) return;

    const newSegments = [...data.segments];
    indexes.forEach(idx => {
      newSegments[idx] = {
        ...newSegments[idx],
        confrontante: {
          nome: confrontanteForm.nome,
          matricula: confrontanteForm.matricula,
          cns: confrontanteForm.cns,
          cpfCnpj: confrontanteForm.cpfCnpj
        }
      };
    });

    setPlantData({
      ...data,
      segments: newSegments
    });

    // Reset state
    setShowConfrontanteModal(false);
    setPathStartVertexId(null);
    setPathEndVertexId(null);
    setMode('pan');
  };

  // Mouse Handlers
  const getSvgCoordinates = (e: React.MouseEvent) => {
    if (!containerRef.current) return null;
    const svgRect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - svgRect.left;
    const clickY = e.clientY - svgRect.top;
    const ratioX = (baseViewBox.w / zoom) / svgRect.width;
    const ratioY = (baseViewBox.h / zoom) / svgRect.height;
    const svgX = baseViewBox.x + pan.x + clickX * ratioX;
    const svgY = baseViewBox.y + pan.y + clickY * ratioY;
    return { x: svgX, y: svgY };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (editingTextId) {
      commitTextEdit();
      return; 
    }

    const coords = getSvgCoordinates(e);
    if (!coords) return;

    if (mode === 'pan') {
      // Clear selection when panning if clicking on background
      if (e.target === containerRef.current || (e.target as any).tagName === 'svg' || (e.target as any).tagName === 'rect' && (e.target as any).id === 'grid-bg') {
        setSelectedId(null);
      }
      setIsDragging(true);
      setDragStart({ x: e.clientX, y: e.clientY });
    } else if (mode === 'add-text') {
      const newId = `custom-text-${Date.now()}`;
      setCustomTexts((prev: CustomText[]) => [...prev, { id: newId, x: coords.x, y: coords.y, text: "Novo Texto" }]);
      setEditingTextId(newId);
      setEditInputValue("Novo Texto");
      setEditInputPos({ x: e.clientX, y: e.clientY });
      setMode('move');
    } else if (mode === 'draw-circle' || mode === 'draw-rectangle') {
      setCurrentDrawing(coords);
      setIsDragging(true);
    } else if (mode === 'draw-polyline') {
      // Check for double-click to finish
      if (e.detail === 2 && polylinePoints.length >= 1) {
        finishPolyline();
      } else {
        setPolylinePoints((prev: {x: number, y: number}[]) => [...prev, coords]);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    // Update current mouse position for drawing previews
    const coords = getSvgCoordinates(e);
    if (coords && (mode === 'draw-circle' || mode === 'draw-rectangle' || mode === 'draw-polyline')) {
      setCurrentMousePos(coords);
    }

    if (mode === 'pan' && isDragging) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;

      const svgRect = containerRef.current?.getBoundingClientRect();
      if (svgRect) {
        const ratioX = (baseViewBox.w / zoom) / svgRect.width;
        const ratioY = (baseViewBox.h / zoom) / svgRect.height;

        setPan(prev => ({
          x: prev.x - dx * ratioX,
          y: prev.y - dy * ratioY
        }));
        setDragStart({ x: e.clientX, y: e.clientY });
      }
    } else if (mode === 'move' && draggingTextId) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;

      if (draggingTextId.startsWith('title-')) {
        setTextOffsets(prev => {
          const current = prev[draggingTextId] || { x: 0, y: 0 };
          return {
            ...prev,
            [draggingTextId]: {
              x: current.x + dx,
              y: current.y + dy
            }
          };
        });
        setDragStart({ x: e.clientX, y: e.clientY });
      } else {
        const svgRect = containerRef.current?.getBoundingClientRect();
        if (svgRect) {
          const ratioX = (baseViewBox.w / zoom) / svgRect.width;
          const ratioY = (baseViewBox.h / zoom) / svgRect.height;

          setTextOffsets(prev => {
            const current = prev[draggingTextId] || { x: 0, y: 0 };
            return {
              ...prev,
              [draggingTextId]: {
                x: current.x + dx * ratioX,
                y: current.y + dy * ratioY
              }
            };
          });
          setDragStart({ x: e.clientX, y: e.clientY });
        }
      }
    }
  };

  const handleMouseUp = (e?: React.MouseEvent) => {
    if ((mode === 'draw-circle' || mode === 'draw-rectangle') && isDragging && currentDrawing && e) {
      const coords = getSvgCoordinates(e);
      if (coords) {
        const newId = `drawing-${Date.now()}`;
        if (mode === 'draw-circle') {
          const radius = Math.sqrt(
            Math.pow(coords.x - currentDrawing.x, 2) + Math.pow(coords.y - currentDrawing.y, 2)
          );
          if (radius > 1) { // Only add if radius is significant
            setDrawings((prev: typeof drawings) => [...prev, {
              id: newId,
              type: 'circle',
              strokeWidth: drawingStrokeWidth,
              data: { cx: currentDrawing.x, cy: currentDrawing.y, r: radius }
            }]);
          }
        } else if (mode === 'draw-rectangle') {
          const x = Math.min(currentDrawing.x, coords.x);
          const y = Math.min(currentDrawing.y, coords.y);
          const width = Math.abs(coords.x - currentDrawing.x);
          const height = Math.abs(coords.y - currentDrawing.y);
          if (width > 1 && height > 1) { // Only add if size is significant
            setDrawings((prev: typeof drawings) => [...prev, {
              id: newId,
              type: 'rectangle',
              strokeWidth: drawingStrokeWidth,
              data: { x, y, width, height }
            }]);
          }
        }
        setCurrentDrawing(null);
      }
    }
    setIsDragging(false);
    setDraggingTextId(null);
  };

  const handleZoom = (factor: number) => {
    setZoom(prevZoom => {
      const newZoom = prevZoom * factor;

      // Calculate the center of the current view
      const currentViewW = baseViewBox.w / prevZoom;
      const currentViewH = baseViewBox.h / prevZoom;
      const centerX = pan.x + currentViewW / 2;
      const centerY = pan.y + currentViewH / 2;

      // Calculate the new view dimensions
      const newViewW = baseViewBox.w / newZoom;
      const newViewH = baseViewBox.h / newZoom;

      // Adjust pan so the center remains the same
      setPan({
        x: centerX - newViewW / 2,
        y: centerY - newViewH / 2
      });

      return newZoom;
    });
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.deltaY < 0) {
      handleZoom(1.1);
    } else {
      handleZoom(1 / 1.1);
    }
  };

  const finishPolyline = () => {
    if (polylinePoints.length >= 2) {
      const newId = `drawing-${Date.now()}`;
      setDrawings((prev: typeof drawings) => [...prev, {
        id: newId,
        type: 'polyline',
        strokeWidth: drawingStrokeWidth,
        data: { points: [...polylinePoints] }
      }]);
    }
    setPolylinePoints([]);
    setMode('pan'); // Return to pan mode after finishing
  };

  const cancelPolyline = () => {
    setPolylinePoints([]);
  };

  const handleDeleteDrawing = (drawingId: string) => {
    setDrawings((prev: typeof drawings) => prev.filter(d => d.id !== drawingId));
  };

  const handleElementClick = (e: React.MouseEvent, id: string) => {
    if (mode === 'pan' || mode === 'move') {
      e.stopPropagation();
      setSelectedId(id);
    }
  };

  const updateDrawingStyle = (id: string, updates: Partial<any>) => {
    setDrawings((prev: Drawing[]) => prev.map(d => 
      d.id === id ? { ...d, ...updates } : d
    ));
  };

  const commitTextEdit = () => {
    if (!editingTextId) return;

    if (editingTextId.startsWith('custom-text-')) {
      if (editInputValue.trim() === "") {
        setCustomTexts(prev => prev.filter(t => t.id !== editingTextId));
      } else {
        setCustomTexts(prev => prev.map(t =>
          t.id === editingTextId ? { ...t, text: editInputValue } : t
        ));
      }
    } else {
      setTextOverrides(prev => ({
        ...prev,
        [editingTextId]: editInputValue
      }));
    }

    setEditingTextId(null);
    setEditInputPos(null);
  };

  const handleTextDoubleClick = (e: React.MouseEvent, id: string, initialText: string) => {
    e.stopPropagation();

    // Always enter edit mode, but allow moving if already in move mode
    setMode('move');

    setEditingTextId(id);
    const currentValue = textOverrides[id] !== undefined ? textOverrides[id] : initialText;
    setEditInputValue(currentValue);

    // Position the input exactly where the client clicked, using client coordinates
    setEditInputPos({ x: e.clientX, y: e.clientY });
  };

  const handleTextMouseDown = (e: React.MouseEvent, id: string) => {
    if (mode === 'move') {
      e.stopPropagation();
      setDraggingTextId(id);
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  };

  const renderGrid = () => {
    if (!bounds.maxE) return null;

    const viewX = baseViewBox.x + pan.x;
    const viewY = baseViewBox.y + pan.y;
    const viewW = baseViewBox.w / zoom;
    const viewH = baseViewBox.h / zoom;

    const minVisibleE = viewX - bounds.padding + bounds.minE;
    const maxVisibleE = viewX + viewW - bounds.padding + bounds.minE;

    const minVisibleN = bounds.maxN - (viewY + viewH) + bounds.padding;
    const maxVisibleN = bounds.maxN - viewY + bounds.padding;

    const rangeX = maxVisibleE - minVisibleE;
    const rangeY = maxVisibleN - minVisibleN;
    const maxRange = Math.max(rangeX, rangeY);

    // Determine grid interval more professionally
    const targetLines = 6;
    const rawInterval = maxRange / targetLines;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawInterval)));
    let interval = magnitude;
    if (rawInterval / magnitude >= 5) interval = magnitude * 5;
    else if (rawInterval / magnitude >= 2) interval = magnitude * 2;

    const gridLines = [];
    const actualTextSize = baseTextSize / zoom;

    // Vertical lines (Easting)
    const startE = Math.ceil(minVisibleE / interval) * interval;
    for (let e = startE; e <= maxVisibleE; e += interval) {
      const x = e - bounds.minE + bounds.padding;
      const eastingLabel = `${Math.round(e).toLocaleString('pt-BR')} mE`;
      
      gridLines.push(
        <g key={`grid-e-${e}`}>
          <line 
            x1={x} y1={viewY} x2={x} y2={viewY + viewH} 
            stroke="#cbd5e1" 
            strokeWidth={actualTextSize * 0.12} 
            strokeDasharray={`${actualTextSize * 0.2},${actualTextSize * 0.2}`} 
          />
          {/* Top Label */}
          <text 
            x={x + actualTextSize * 0.3} 
            y={viewY + actualTextSize * 1.2} 
            fontSize={actualTextSize * 0.7} 
            fill="#94a3b8" 
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {eastingLabel}
          </text>
          {/* Bottom Label */}
          <text 
            x={x + actualTextSize * 0.3} 
            y={viewY + viewH - actualTextSize * 0.5} 
            fontSize={actualTextSize * 0.7} 
            fill="#94a3b8" 
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {eastingLabel}
          </text>
        </g>
      );
    }

    // Horizontal lines (Northing)
    const startN = Math.ceil(minVisibleN / interval) * interval;
    for (let n = startN; n <= maxVisibleN; n += interval) {
      const y = bounds.maxN - n + bounds.padding;
      const northingLabel = `${Math.round(n).toLocaleString('pt-BR')} mN`;
      
      gridLines.push(
        <g key={`grid-n-${n}`}>
          <line 
            x1={viewX} y1={y} x2={viewX + viewW} y2={y} 
            stroke="#cbd5e1" 
            strokeWidth={actualTextSize * 0.12} 
            strokeDasharray={`${actualTextSize * 0.2},${actualTextSize * 0.2}`} 
          />
          {/* Left Label */}
          <text 
            x={viewX + actualTextSize * 0.5} 
            y={y - actualTextSize * 0.3} 
            fontSize={actualTextSize * 0.7} 
            fill="#94a3b8" 
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {northingLabel}
          </text>
          {/* Right Label */}
          <text 
            x={viewX + viewW - actualTextSize * 6} 
            y={y - actualTextSize * 0.3} 
            fontSize={actualTextSize * 0.7} 
            fill="#94a3b8" 
            fontWeight="bold"
            className="select-none pointer-events-none"
          >
            {northingLabel}
          </text>
        </g>
      );
    }

    return (
      <g key="grid-container">
        {gridLines}
        <rect 
          x={viewX} y={viewY} width={viewW} height={viewH} 
          fill="none" 
          stroke="#94a3b8" 
          strokeWidth={actualTextSize * 0.3} 
          className="pointer-events-none"
        />
      </g>
    );
  };

  const handleExportPDF = async () => {
    const element = document.getElementById('plant-container');
    if (!element) return;

    try {
      setIsExportingPDF(true);
      // Wait for React to re-render the components without terrain layers if includeInMemorial is false
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: element.scrollWidth,
        windowHeight: element.scrollHeight
      });

      const imgData = canvas.toDataURL('image/png');

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: (titleData.paperSize || 'A4').toLowerCase()
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Planta_${titleData.owner.replace(/\s+/g, '_')}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      alert('Erro ao gerar PDF. Tente usar o botão Imprimir e "Salvar como PDF".');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleEraserClick = (e: React.MouseEvent, target: { type: 'drawing' | 'text' | 'vertex' | 'label', id: string }) => {
    if (mode !== 'eraser') return;
    e.stopPropagation();

    switch (target.type) {
      case 'drawing':
        setDrawings(prev => prev.filter(d => d.id !== target.id));
        break;
      case 'text':
        setCustomTexts(prev => prev.filter(t => t.id !== target.id));
        break;
      case 'vertex':
        if (data && data.points.length > 3) {
          const newPoints = data.points.filter(p => p.id !== target.id);
          const newData = processPoints(newPoints, data.zone, data.hemisphere);
          setPlantData(newData);
        } else if (data && data.points.length <= 3) {
          alert("Um polígono deve ter pelo menos 3 pontos.");
        }
        break;
      case 'label':
        setTextOverrides(prev => ({
          ...prev,
          [target.id]: ""
        }));
        break;
    }
  };

  const handleExportDXF = () => {
    if (!data) return;
    const dxfContent = generateDXF(data, drawings, customTexts, textOverrides, textOffsets, titleData, polygonStyle);
    const blob = new Blob([dxfContent], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Planta_${titleData.owner.replace(/\s+/g, '_')}.dxf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportAutoplan = () => {
    if (!data) return;
    const projectData = {
      plantData: data,
      titleData,
      textOverrides,
      customTexts,
      textOffsets,
      drawings,
      polygonStyle,
      exportDate: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${titleData.owner.replace(/\s+/g, '_')}.autoplan`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    if (!data) return;
    let csvContent = "Vértice;Azimute;Rumo;Distância (m);Norte (m);Este (m);Confrontante\n";
    data.segments.forEach(seg => {
      const confName = seg.confrontante?.nome || "-";
      csvContent += `${seg.start.id};${seg.azimuthString};${seg.rumoString};${seg.distance.toFixed(2)};${seg.start.n.toFixed(2)};${seg.start.e.toFixed(2)};${confName}\n`;
    });
    // Add BOM for Excel compatibility in UTF-8
    const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `Tabela_Coordenadas_${titleData.owner.replace(/\s+/g, '_')}.csv`);
  };

  const handleExportMemorial = async () => {
    if (!data) return;

  const createCell = (text: string, fill?: string, colSpan: number = 1, bold: boolean = false, align: any = AlignmentType.LEFT) => {
    const borderConfig = { style: BorderStyle.SINGLE, size: 1, color: "cccccc" };
    return new TableCell({
      columnSpan: colSpan,
      shading: fill ? { fill } : undefined,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 100, bottom: 100, left: 100, right: 100 },
      borders: {
        top: borderConfig,
        bottom: borderConfig,
        left: borderConfig,
        right: borderConfig,
      },
      children: [
        new Paragraph({
          alignment: align,
          children: [new TextRun({ text, bold, size: 20 })], // 10pt
        }),
      ],
    });
  };

  const groupedConfrontantes: { nome: string, start: string, end: string }[] = [];
  let currentGroup: { nome: string, start: string, end: string } | null = null;

  data.segments.forEach(seg => {
    const nome = seg.confrontante?.nome || 'ÁREA ADJACENTE';
    if (!currentGroup) {
      currentGroup = { nome, start: seg.start.id, end: seg.end.id };
    } else if (currentGroup.nome === nome) {
      currentGroup.end = seg.end.id;
    } else {
      groupedConfrontantes.push(currentGroup);
      currentGroup = { nome, start: seg.start.id, end: seg.end.id };
    }
  });
  if (currentGroup) {
    groupedConfrontantes.push(currentGroup);
  }

  const confrontacoesList = groupedConfrontantes.length > 0
    ? groupedConfrontantes.map((c, i) => new Paragraph({
      children: [
        new TextRun({ text: `${i + 1}. `, bold: true, size: 20 }),
        new TextRun({ text: `${c.nome}`, bold: true, size: 20 }),
        new TextRun({ text: ` (Do vértice `, size: 20 }),
        new TextRun({ text: `${c.start}`, bold: true, size: 20 }),
        new TextRun({ text: ` ao vértice `, size: 20 }),
        new TextRun({ text: `${c.end}`, bold: true, size: 20 }),
        new TextRun({ text: `)`, size: 20 }),
      ],
      spacing: { before: 100, after: 100 },
    }))
    : [new Paragraph({ children: [new TextRun({ text: "1. ÁREA ADJACENTE", bold: true, size: 20 })] })];

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: "Arial Narrow",
          },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: {
            top: 720,    // 0.5 inch (Narrow margin)
            right: 720,
            bottom: 720,
            left: 720,
          },
        },
      },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: "MEMORIAL DESCRITIVO DO IMÓVEL GEORREFERENCIADO",
              bold: true,
              size: 28, // 14pt
            }),
          ],
          spacing: { after: 400 },
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                createCell("Imóvel", "E2E2E2", 1, true),
                createCell(titleData.areaName || "", undefined, 5),
              ],
            }),
            new TableRow({
              children: [
                createCell("Proprietário(a)", "E2E2E2", 1, true),
                createCell(titleData.owner || "", undefined, 3),
                createCell("CPF/CNPJ:", "E2E2E2", 1, true),
                createCell("", undefined, 1),
              ],
            }),
            new TableRow({
              children: [
                createCell("Município", "E2E2E2", 1, true),
                createCell(titleData.location || "", undefined, 1),
                createCell("Meridiano Central", "E2E2E2", 1, true),
                createCell(`${(data.zone ? (data.zone * 6) - 183 : -39)}º`, undefined, 1, true, AlignmentType.CENTER),
                createCell(`Zona: ${data.zone || '24'}${data.hemisphere || 'S'}`, undefined, 2, true, AlignmentType.CENTER),
              ],
            }),
            new TableRow({
              children: [
                createCell("Nº ART/TRT", "E2E2E2", 1, true),
                createCell("", undefined, 5),
              ],
            }),
            new TableRow({
              children: [
                createCell("Matrícula", "E2E2E2", 1, true),
                createCell(titleData.matricula || "", undefined, 1),
                createCell("Cartório", "E2E2E2", 1, true),
                createCell("", undefined, 3),
              ],
            }),
            new TableRow({
              children: [
                createCell("Área (m2)", "E2E2E2", 1, true),
                createCell(data.areaSqM.toFixed(2), undefined, 1),
                createCell("Perímetro (m):", "E2E2E2", 1, true),
                createCell(data.perimeter.toFixed(2), undefined, 1),
                createCell("SIRGAS 2000", "E2E2E2", 1, true, AlignmentType.CENTER),
                createCell("", "FFF2CC", 1), // Yellow box
              ],
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({ text: "CONFRONTAÇÕES", bold: true, size: 24 }),
          ],
          spacing: { before: 400, after: 200 },
        }),
        ...confrontacoesList,
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: "DESCRIÇÃO DO PERÍMETRO", bold: true, size: 24 }),
          ],
          spacing: { before: 400, after: 200 },
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          children: [
            new TextRun({ text: `Inicia-se a descrição deste perímetro no vértice `, size: 22 }),
            new TextRun({ text: `${data.segments[0].start.id}`, bold: true, size: 22 }),
            new TextRun({ text: `, de coordenadas N `, size: 22 }),
            new TextRun({ text: `${data.segments[0].start.n.toFixed(2)}m`, bold: true, size: 22 }),
            new TextRun({ text: ` e E `, size: 22 }),
            new TextRun({ text: `${data.segments[0].start.e.toFixed(2)}m`, bold: true, size: 22 }),
            new TextRun({ text: `; `, size: 22 }),
            ...data.segments.flatMap((seg) => {
              const confrontanteText = seg.confrontante?.nome || `área adjacente`;
              return [
                new TextRun({ text: `deste, segue confrontando com `, size: 22 }),
                new TextRun({ text: `${confrontanteText}`, bold: true, size: 22 }),
                new TextRun({ text: `, com azimute de `, size: 22 }),
                new TextRun({ text: `${seg.azimuthString}`, bold: true, size: 22 }),
                new TextRun({ text: ` e distância de `, size: 22 }),
                new TextRun({ text: `${seg.distance.toFixed(2)}m`, bold: true, size: 22 }),
                new TextRun({ text: ` até o vértice `, size: 22 }),
                new TextRun({ text: `${seg.end.id}`, bold: true, size: 22 }),
                new TextRun({ text: `, de coordenadas N `, size: 22 }),
                new TextRun({ text: `${seg.end.n.toFixed(2)}m`, bold: true, size: 22 }),
                new TextRun({ text: ` e E `, size: 22 }),
                new TextRun({ text: `${seg.end.e.toFixed(2)}m`, bold: true, size: 22 }),
                new TextRun({ text: `; `, size: 22 }),
              ];
            }),
            new TextRun({ text: `chegando ao vértice inicial da descrição deste perímetro.`, size: 22 }),
          ],
          spacing: { after: 400 },
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          children: [
            new TextRun({ text: `Todas as coordenadas aqui descritas estão georreferenciadas ao Sistema Geodésico Brasileiro, e encontram-se representadas no Sistema UTM, referenciadas ao Meridiano Central nº ${(data.zone ? (data.zone * 6) - 183 : -39)}° WGr, fuso ${data.zone || '24'}${data.hemisphere || 'S'}, tendo como datum o SIRGAS2000.`, size: 22 }),
          ],
          spacing: { after: 800 },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: `${titleData.date || new Date().toLocaleDateString('pt-BR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`, size: 22 }),
          ],
          spacing: { after: 800 },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: `Responsável técnico: ${titleData.techResp || ''}`, size: 22 }),
          ],
          spacing: { after: 200 },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: `CREA/CAU: ${titleData.crea || ''}`, size: 22 }),
          ],
          spacing: { after: 1200 },
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: `_________________________________________________`, size: 22 }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: titleData.techResp || 'Assinatura', size: 22 }),
          ],
        }),
      ],
    }],
  });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `Memorial_Descritivo_${titleData.owner.replace(/\s+/g, '_')}.docx`);
  };

  if (!data || data.points.length === 0) {
    return (
    <div className="flex-1 flex items-center justify-center bg-slate-100 h-screen">
      <div className="text-center text-slate-500">
        <Map className="w-16 h-16 mx-auto mb-4 text-slate-300" />
        <h2 className="text-xl font-medium text-slate-700">Nenhum dado carregado</h2>
        <p className="mt-2 text-sm">Importe um arquivo ou insira dados manualmente na barra lateral.</p>
      </div>
      </div>
    );
  }

  const PAPER_DIMENSIONS = {
    A4: { width: 297, height: 210 },
    A3: { width: 420, height: 297 },
    A2: { width: 594, height: 420 },
    A1: { width: 841, height: 594 },
    A0: { width: 1189, height: 841 },
  };

  const paperDim = PAPER_DIMENSIONS[(titleData.paperSize as keyof typeof PAPER_DIMENSIONS)] || PAPER_DIMENSIONS.A4;
  const isA4 = titleData.paperSize === 'A4';

  // Calculations for dynamic North Arrow and Graphical Scale
  const viewX = baseViewBox.x + pan.x;
  const viewY = baseViewBox.y + pan.y;
  const viewW = baseViewBox.w / zoom;
  const viewH = baseViewBox.h / zoom;

  // North Arrow calculations
  const arrowMargin = (baseTextSize / zoom) * 3;
  const arrowX = viewX + viewW - arrowMargin - (baseTextSize / zoom) * 2;
  const arrowY = viewY + arrowMargin + (baseTextSize / zoom) * 2;
  const arrowScale = (baseTextSize / zoom) * 0.15 || 0.15;

  // Scale calculations
  const rawScaleLen = viewW * 0.15;
  const scaleMagnitude = Math.pow(10, Math.floor(Math.log10(rawScaleLen))) || 1;
  let scaleLenMeters = scaleMagnitude;
  if (rawScaleLen / scaleMagnitude >= 5) scaleLenMeters = scaleMagnitude * 5;
  else if (rawScaleLen / scaleMagnitude >= 2) scaleLenMeters = scaleMagnitude * 2;
  
  const scaleMargin = (baseTextSize / zoom) * 3;
  const scaleBarX = viewX + scaleMargin;
  const scaleBarY = viewY + viewH - scaleMargin;
  const scaleHeight = (baseTextSize / zoom) * 0.5 || 0.5;

  return (
    <div className="flex-1 flex flex-col h-screen bg-slate-100 overflow-hidden">
      <style>{`
        @media print {
          .print-hidden-terrain {
            display: none !important;
          }
        }
      `}</style>
    <div className="bg-white border-b border-slate-200 p-4 flex justify-between items-center shadow-sm z-10">
      <h2 className="text-lg font-semibold text-slate-800">Visualização da Planta</h2>
      <div className="flex gap-2">
        <button
          onClick={handleExportAutoplan}
          className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-md hover:bg-amber-700 transition-colors text-sm font-medium"
          title="Salvar Projeto (.autoplan)"
        >
          <Save className="w-4 h-4" /> Backup
        </button>
        <button
          onClick={handleExportMemorial}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-md hover:bg-emerald-700 transition-colors text-sm font-medium"
        >
          <FileText className="w-4 h-4" /> Memorial Descritivo
        </button>
        <button
          onClick={handleExportCSV}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md transition-colors text-sm font-medium"
          title="Exportar Tabela de Coordenadas para CSV"
        >
          <FileSpreadsheet className="w-4 h-4" /> Exportar CSV
        </button>
        <button
          onClick={handleExportDXF}
          className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-md hover:bg-slate-900 transition-colors text-sm font-medium"
        >
          <FileCode className="w-4 h-4" /> Exportar DXF
        </button>
        <button
          onClick={handleExportPDF}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors text-sm font-medium"
        >
          <Download className="w-4 h-4" /> Exportar PDF
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors text-sm font-medium"
        >
          <Printer className="w-4 h-4" /> Imprimir
        </button>
      </div>
    </div>

    <div className="flex-1 overflow-auto p-8 flex justify-center items-start relative">

      {/* Floating Instructions for Confrontante Path Mode */}
      {mode === 'set-confrontante-path' && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-slate-900/95 backdrop-blur text-white px-6 py-3.5 rounded-xl shadow-2xl border border-slate-700/80 z-30 flex items-center gap-4 animate-fade-in max-w-lg">
          <div className="p-2 bg-orange-500/20 rounded-lg border border-orange-500/30">
            <Users className="w-5 h-5 text-orange-400" />
          </div>
          <div className="text-sm font-medium flex-1">
            {!pathStartVertexId ? (
              <span className="text-slate-200">Selecione o <strong className="text-orange-400 font-semibold">vértice inicial</strong> do trecho no mapa para começar.</span>
            ) : (
              <span className="text-slate-200">Vértice inicial: <strong className="text-orange-400 font-semibold">{pathStartVertexId}</strong>. Agora selecione o <strong className="text-orange-400 font-semibold">vértice final</strong> para fechar o trecho.</span>
            )}
          </div>
          <button
            onClick={() => {
              setMode('pan');
              setPathStartVertexId(null);
              setPathEndVertexId(null);
            }}
            className="text-slate-400 hover:text-white hover:bg-white/10 rounded-lg p-1.5 transition-colors"
            title="Cancelar"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Floating Toolbar */}
      <div className="absolute top-12 left-12 flex flex-col gap-2 bg-white p-2 rounded-md shadow-lg border border-slate-200 z-20">
        <button
          onClick={() => {
            setMode('pan');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'pan' ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Mover Planta (Pan)"
        >
          <Hand className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setMode('move');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'move' ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Mover Textos"
        >
          <Move className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setMode('add-text');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'add-text' ? 'bg-emerald-100 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Adicionar Novo Texto"
        >
          <Type className="w-5 h-5" />
        </button>
        <div className="w-full h-px bg-slate-200 my-1"></div>

        {/* Drawing Tools */}
        <button
          onClick={() => {
            setMode('draw-circle');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'draw-circle' ? 'bg-emerald-100 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Desenhar Círculo"
        >
          <Circle className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setMode('draw-rectangle');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'draw-rectangle' ? 'bg-emerald-100 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Desenhar Retângulo"
        >
          <Square className="w-5 h-5" />
        </button>
        <button
          onClick={() => setMode('draw-polyline')}
          className={`p-2 rounded transition-colors ${mode === 'draw-polyline' ? 'bg-emerald-100 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Desenhar Polilinha"
        >
          <Minus className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setMode('eraser');
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'eraser' ? 'bg-red-100 text-red-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Apagar Elementos (Vértices, Desenhos, Textos)"
        >
          <Eraser className="w-5 h-5" />
        </button>

        <button
          onClick={() => {
            setMode('set-confrontante-path');
            setPathStartVertexId(null);
            setPathEndVertexId(null);
            cancelPolyline();
          }}
          className={`p-2 rounded transition-colors ${mode === 'set-confrontante-path' ? 'bg-orange-100 text-orange-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Definir Confrontante por Trecho"
        >
          <Users className="w-5 h-5" />
        </button>

        {/* Polyline controls */}
        {mode === 'draw-polyline' && polylinePoints.length > 0 && (
          <div className="flex flex-col gap-1 pt-1 border-t border-slate-200">
            <button
              onClick={finishPolyline}
              className="px-2 py-1 text-xs bg-emerald-500 text-white rounded hover:bg-emerald-600 transition-colors"
              title="Finalizar Polilinha"
            >
              Concluir
            </button>
            <button
              onClick={cancelPolyline}
              className="px-2 py-1 text-xs bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
              title="Cancelar Polilinha"
            >
              Cancelar
            </button>
          </div>
        )}

        {/* Stroke width control */}
        <div className="w-full h-px bg-slate-200 my-1"></div>
        <div className="px-2 py-1 text-xs text-slate-600">
          Espessura: {drawingStrokeWidth}px
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => setDrawingStrokeWidth(w => Math.max(1, w - 0.5))}
            className="flex-1 px-2 py-1 text-xs bg-slate-100 text-slate-600 rounded hover:bg-slate-200 transition-colors"
            title="Diminuir Espessura"
          >
            -
          </button>
          <button
            onClick={() => setDrawingStrokeWidth(w => Math.min(10, w + 0.5))}
            className="flex-1 px-2 py-1 text-xs bg-slate-100 text-slate-600 rounded hover:bg-slate-200 transition-colors"
            title="Aumentar Espessura"
          >
            +
          </button>
        </div>

        <div className="w-full h-px bg-slate-200 my-1"></div>
        <button onClick={() => handleZoom(1.2)} className="p-2 rounded text-slate-600 hover:bg-slate-100 transition-colors" title="Zoom In">
          <ZoomIn className="w-5 h-5" />
        </button>
        <button onClick={() => handleZoom(1 / 1.2)} className="p-2 rounded text-slate-600 hover:bg-slate-100 transition-colors" title="Zoom Out">
          <ZoomOut className="w-5 h-5" />
        </button>
        <div className="w-full h-px bg-slate-200 my-1"></div>
        <button onClick={() => setTextScaleFactor(s => s * 1.1)} className="p-2 rounded text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-center" title="Aumentar Textos">
          <Type className="w-4 h-4" /><span className="text-[10px] font-bold ml-0.5">+</span>
        </button>
        <button onClick={() => setTextScaleFactor(s => s / 1.1)} className="p-2 rounded text-slate-600 hover:bg-slate-100 transition-colors flex items-center justify-center" title="Diminuir Textos">
          <Type className="w-4 h-4" /><span className="text-[10px] font-bold ml-0.5">-</span>
        </button>

        <div className="w-full h-px bg-slate-200 my-1"></div>
        <button
          onClick={() => setShowLayerMenu(!showLayerMenu)}
          className={`p-2 rounded transition-colors ${showLayerMenu ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
          title="Gerenciar Camadas"
        >
          <Layers className="w-5 h-5" />
        </button>

        {/* Layer Manager Menu */}
        {showLayerMenu && (
          <div className="absolute left-16 top-0 w-48 bg-white border border-slate-200 rounded-lg shadow-xl p-3 z-50 animate-in fade-in slide-in-from-left-2 duration-200">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Camadas</span>
              <button onClick={() => setShowLayerMenu(false)} className="text-slate-400 hover:text-slate-600">
                <Minus className="w-3 h-3" />
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {[
                { id: 'property', label: 'Polígono Principal' },
                { id: 'vertices', label: 'Vértices e IDs' },
                { id: 'distances', label: 'Cotas (Az/Dist)' },
                { id: 'drawings', label: 'Desenhos (Formas)' },
                { id: 'annotations', label: 'Textos Livres' },
                { id: 'grid', label: 'Grade Profissional' },
                { id: 'tables', label: 'Tabelas de Dados' },
                { id: 'legend', label: 'Legenda' },
                { id: 'titleBlock', label: 'Carimbo (Selo)' },
              ].map(layer => (
                <label key={layer.id} className="flex items-center gap-2 cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 transition-all cursor-pointer"
                    checked={visibleLayers[layer.id]}
                    onChange={() => setVisibleLayers(prev => ({ ...prev, [layer.id]: !prev[layer.id] }))}
                  />
                  <span className="text-[11px] text-slate-600 group-hover:text-slate-900 transition-colors">{layer.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Style Properties Panel (Triggered by selection) */}
        {selectedId && (
          <div className="absolute left-16 top-0 w-48 bg-white border border-slate-200 rounded-lg shadow-xl p-3 z-50 animate-in fade-in slide-in-from-left-2 duration-200">
            <div className="flex justify-between items-center mb-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Propriedades</span>
              <button onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-slate-600">
                <Minus className="w-3 h-3" />
              </button>
            </div>
            
            {/* Color Picker */}
            <div className="mb-3">
              <label className="text-[9px] text-slate-500 block mb-1">Cor</label>
              <div className="flex flex-wrap gap-1">
                {['#000000', '#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6', '#6366f1', '#a855f7', '#1e293b'].map(c => (
                  <button
                    key={c}
                    className={`w-4 h-4 rounded-full border border-slate-200 ${ (selectedId === 'main-polygon' ? polygonStyle.color : (selectedId === 'title-block' ? titleBlockStyle.color : drawings.find(d => d.id === selectedId)?.color)) === c ? 'ring-2 ring-indigo-500' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => {
                      if (selectedId === 'main-polygon') setPolygonStyle(p => ({ ...p, color: c }));
                      else if (selectedId === 'title-block') setTitleBlockStyle((p: any) => ({ ...p, color: c }));
                      else updateDrawingStyle(selectedId, { color: c });
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Hatch Type (Only for polygons/shapes) */}
            {selectedId !== 'title-block' && (
              <div className="mb-3">
                <label className="text-[9px] text-slate-500 block mb-1">Hachura</label>
                <select
                  className="w-full text-[10px] border border-slate-200 rounded px-1 py-0.5 bg-slate-50"
                  value={selectedId === 'main-polygon' ? polygonStyle.hatchType : drawings.find(d => d.id === selectedId)?.hatchType || 'none'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (selectedId === 'main-polygon') setPolygonStyle(p => ({ ...p, hatchType: val }));
                    else updateDrawingStyle(selectedId, { hatchType: val });
                  }}
                >
                  <option value="none">Nenhuma</option>
                  <option value="solid">Sólida</option>
                  <option value="ansi31">ANSI31 (Linhas)</option>
                  <option value="cross">Cruzada</option>
                  <option value="dots">Pontos</option>
                  <option value="lines">Grade Vertical</option>
                </select>
              </div>
            )}

            {/* Opacity (Only for polygon/shapes) */}
            {selectedId !== 'title-block' && (
              <div className="mb-1">
                <label className="text-[9px] text-slate-500 block mb-1">Opacidade</label>
                <input
                  type="range"
                  min="0.1"
                  max="1.0"
                  step="0.1"
                  className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                  value={selectedId === 'main-polygon' ? polygonStyle.fillOpacity : drawings.find(d => d.id === selectedId)?.fillOpacity || 0.5}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (selectedId === 'main-polygon') setPolygonStyle(p => ({ ...p, fillOpacity: val }));
                    else updateDrawingStyle(selectedId, { fillOpacity: val });
                  }}
                />
              </div>
            )}

            {/* Thickness (Only for drawings and title block) */}
            {selectedId !== 'main-polygon' && (
              <div className="mb-3">
                <label className="text-[9px] text-slate-500 block mb-1">Espessura (mm)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="0.05"
                    max="1.5"
                    step="0.05"
                    className="flex-1 h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    value={selectedId === 'title-block' ? titleBlockStyle.thickness : (drawings.find(d => d.id === selectedId)?.strokeWidth || 1)}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (selectedId === 'title-block') setTitleBlockStyle((p: any) => ({ ...p, thickness: val }));
                      else updateDrawingStyle(selectedId, { strokeWidth: val });
                    }}
                  />
                  <span className="text-[10px] font-mono text-slate-600 w-8">{selectedId === 'title-block' ? titleBlockStyle.thickness : (drawings.find(d => d.id === selectedId)?.strokeWidth || 1)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* The actual landscape container */}
      <div
        id="plant-container"
        className={`bg-[#ffffff] shadow-xl border border-[#e2e8f0] flex ${isA4 ? 'flex-col' : 'flex-row'}`}
        style={{
          width: `${paperDim.width}mm`,
          height: `${paperDim.height}mm`,
          minWidth: `${paperDim.width}mm`,
          minHeight: `${paperDim.height}mm`
        }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {/* A4 Header Section */}
        {isA4 && (
          <div className="w-full border-b-2 border-[#1e293b] p-4 flex flex-col items-center justify-center bg-white">
            <h1 className="text-xl font-bold uppercase tracking-tight text-[#0f172a]" style={{ color: titleBlockStyle.color }}>
              PLANTA TOPOGRÁFICA — {titleData.areaName || 'Imóvel sem Nome'}
            </h1>
            <div className="flex gap-4 mt-1 text-[10px] text-slate-500 uppercase font-medium">
              <span>PROJETO: {titleData.dwgName || 'Sem Nome'}</span>
              <span>FORMATO: {titleData.paperSize}</span>
              <span>CARIMBO: PADRÃO PREDATOR</span>
            </div>
          </div>
        )}

        {/* Drawing Area */}
        <div className={`${isA4 ? 'w-full h-[125mm]' : 'flex-1'} p-4 flex flex-col border-b border-[#1e293b] relative`}>

          <div 
            ref={containerRef}
            id="plant-container"
            className="flex-1 bg-white overflow-hidden relative"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={() => handleMouseUp()}
            onMouseLeave={() => handleMouseUp()}
            onWheel={handleWheel}
          >
            <div
              ref={mapContainerRef}
              className={`absolute inset-0 z-0 pointer-events-none opacity-80 ${showSatellite ? '' : 'hidden'}`}
              style={{ width: '100%', height: '100%' }}
            />
            
            <svg
              className={`absolute inset-0 w-full h-full z-10 max-w-full max-h-full ${mode === 'pan' ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'}`}
              width="100%"
              height="100%"
              viewBox={`${baseViewBox.x + pan.x} ${baseViewBox.y + pan.y} ${baseViewBox.w / zoom} ${baseViewBox.h / zoom}`}
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                {/* ANSI31 - Diagonal Lines */}
                <pattern id="hatch-ansi31" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="8" stroke="currentColor" strokeWidth="1" />
                </pattern>
                {/* Crosshatch */}
                <pattern id="hatch-cross" patternUnits="userSpaceOnUse" width="10" height="10">
                  <line x1="0" y1="0" x2="10" y2="10" stroke="currentColor" strokeWidth="1" />
                  <line x1="10" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1" />
                </pattern>
                {/* Dots */}
                <pattern id="hatch-dots" patternUnits="userSpaceOnUse" width="6" height="6">
                  <circle cx="2" cy="2" r="1.5" fill="currentColor" />
                </pattern>
                {/* Zigzag or alternative line */}
                <pattern id="hatch-lines" patternUnits="userSpaceOnUse" width="10" height="10">
                  <line x1="0" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1.5" />
                </pattern>
              </defs>
              {/* Grid */}
              {visibleLayers.grid && renderGrid()}

              {/* Terrain Analysis Layers */}
              {renderHillshade()}
              {renderSlope()}
              {renderContours()}

              {/* Dynamic North Arrow */}
              <g transform={`translate(${arrowX}, ${arrowY}) scale(${arrowScale})`} className="select-none pointer-events-none">
                {/* Stylized Compass Rose */}
                <circle r="22" fill="none" stroke="#1e293b" strokeWidth="1.5" />
                <circle r="18" fill="none" stroke="#cbd5e1" strokeWidth="0.5" strokeDasharray="1,2" />
                
                {/* North Arrow Tip */}
                <path d="M 0,-24 L 6,0 L 0,-6 Z" fill="#ef4444" />
                <path d="M 0,-24 L -6,0 L 0,-6 Z" fill="#b91c1c" />
                
                {/* South Arrow Tip */}
                <path d="M 0,24 L 4,0 L 0,4 Z" fill="#94a3b8" />
                <path d="M 0,24 L -4,0 L 0,4 Z" fill="#64748b" />
                
                {/* East/West markers */}
                <line x1="-12" y1="0" x2="12" y2="0" stroke="#94a3b8" strokeWidth="0.5" />
                <line x1="0" y1="-12" x2="0" y2="12" stroke="#94a3b8" strokeWidth="0.5" />
                
                {/* Text N */}
                <text x="0" y="-27" textAnchor="middle" fontSize="9" fontWeight="extrabold" fill="#ef4444">N</text>
              </g>

              {/* Dynamic Graphical Scale */}
              {scaleLenMeters > 0 && (
                <g transform={`translate(${scaleBarX}, ${scaleBarY})`} className="select-none pointer-events-none">
                  {/* Scale background bar segments */}
                  <rect x={0} y={0} width={scaleLenMeters / 2} height={scaleHeight} fill="#1e293b" />
                  <rect x={scaleLenMeters / 2} y={0} width={scaleLenMeters / 2} height={scaleHeight} fill="#ffffff" stroke="#1e293b" strokeWidth={scaleHeight * 0.1} />
                  
                  {/* Border */}
                  <rect x={0} y={0} width={scaleLenMeters} height={scaleHeight} fill="none" stroke="#1e293b" strokeWidth={scaleHeight * 0.1} />
                  
                  {/* Labels */}
                  <text x={0} y={-scaleHeight * 0.6} fontSize={scaleHeight * 1.5} fontWeight="bold" fill="#1e293b" textAnchor="middle">0</text>
                  <text x={scaleLenMeters / 2} y={-scaleHeight * 0.6} fontSize={scaleHeight * 1.5} fontWeight="bold" fill="#1e293b" textAnchor="middle">{Math.round(scaleLenMeters / 2)}m</text>
                  <text x={scaleLenMeters} y={-scaleHeight * 0.6} fontSize={scaleHeight * 1.5} fontWeight="bold" fill="#1e293b" textAnchor="middle">{Math.round(scaleLenMeters)}m</text>
                  
                  {/* Text description */}
                  <text x={scaleLenMeters / 2} y={scaleHeight * 2.8} fontSize={scaleHeight * 1.6} fontWeight="extrabold" fill="#1e293b" textAnchor="middle">ESCALA GRÁFICA</text>
                </g>
              )}

              {/* Polygon */}
              {visibleLayers.property && (
                <polygon
                  points={points.map(p => `${p.x},${p.y}`).join(' ')}
                  fill={polygonStyle.hatchType === 'solid' ? polygonStyle.color : `url(#hatch-${polygonStyle.hatchType})`}
                  fillOpacity={polygonStyle.fillOpacity}
                  stroke={polygonStyle.color}
                  strokeWidth={baseTextSize * 0.1}
                  style={{ color: polygonStyle.color, cursor: 'pointer' }}
                  onClick={(e) => handleElementClick(e, 'main-polygon')}
                  className={selectedId === 'main-polygon' ? 'stroke-indigo-500 stroke-[3px]' : ''}
                />
              )}

              {/* Highlighted Path Segments for Bulk Confrontante Tool */}
              {mode === 'set-confrontante-path' && pathStartVertexId && pathEndVertexId && (() => {
                const idxs = getPathSegments(pathStartVertexId, pathEndVertexId);
                return idxs.map(idx => {
                  const startPt = points[idx];
                  const endPt = points[(idx + 1) % points.length];
                  if (!startPt || !endPt) return null;
                  return (
                    <line 
                      key={`highlight-${idx}`}
                      x1={startPt.x} y1={startPt.y}
                      x2={endPt.x} y2={endPt.y}
                      stroke="#f43f5e"
                      strokeWidth={baseTextSize * 0.25}
                      strokeLinecap="round"
                      className="opacity-80"
                      style={{ pointerEvents: 'none' }}
                    />
                  );
                });
              })()}

              {/* Area Text - Center of Polygon */}
              {visibleLayers.property && points.length > 0 && (() => {
                const centroidX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
                const centroidY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
                const areaId = 'polygon-area';
                const offset = textOffsets[areaId] || { x: 0, y: 0 };
                const areaText = textOverrides[areaId] !== undefined
                  ? textOverrides[areaId]
                  : `Área: ${data!.areaSqM.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;
                return (
                  <text
                    x={centroidX + offset.x}
                    y={centroidY + offset.y}
                    fontSize={baseTextSize * 1.5}
                    fill="#1e293b"
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    onMouseDown={(e) => handleTextMouseDown(e, areaId)}
                    onDoubleClick={(e) => handleTextDoubleClick(e, areaId, `Área: ${data!.areaSqM.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`)}
                    onClick={(e) => handleEraserClick(e, { type: 'label', id: areaId })}
                    className={`hover:fill-indigo-600 transition-colors ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed hover:fill-red-500' : 'select-none cursor-pointer'}`}
                  >
                    {areaText}
                  </text>
                );
              })()}

              {/* Points */}
              {visibleLayers.vertices && points.map((p, i) => {
                const textId = `vertex-${p.id}`;
                const offset = textOffsets[textId] || { x: 0, y: 0 };
                const displayText = textOverrides[textId] !== undefined ? textOverrides[textId] : p.id;
                return (
                  <g key={i}>
                    <circle 
                      cx={p.x} cy={p.y} r={baseTextSize * 0.8 * vertexScaleFactor} 
                      fill="transparent"
                      className={mode === 'set-confrontante-path' ? 'cursor-pointer hover:fill-indigo-500/20' : mode === 'eraser' ? 'cursor-not-allowed' : 'cursor-default'}
                      onClick={(e) => {
                        if (mode === 'eraser') {
                          handleEraserClick(e, { type: 'vertex', id: p.id });
                        } else if (mode === 'set-confrontante-path') {
                          e.stopPropagation();
                          if (!pathStartVertexId) {
                            setPathStartVertexId(p.id);
                          } else if (!pathEndVertexId && p.id !== pathStartVertexId) {
                            setPathEndVertexId(p.id);
                            // Populate form with existing data of first segment in path (if any)
                            const startIdx = data.points.findIndex(pt => pt.id === pathStartVertexId);
                            const existingConf = data.segments[startIdx]?.confrontante;
                            setConfrontanteForm({
                              nome: existingConf?.nome || '',
                              matricula: existingConf?.matricula || '',
                              cns: existingConf?.cns || '',
                              cpfCnpj: existingConf?.cpfCnpj || ''
                            });
                            setShowConfrontanteModal(true);
                          }
                        }
                      }}
                    />
                    <circle 
                      cx={p.x} cy={p.y} r={baseTextSize * 0.4 * vertexScaleFactor} 
                      fill="#ef4444" 
                      style={{ pointerEvents: 'none' }}
                    />
                    {/* Glowing highlight for start/end path vertices */}
                    {(p.id === pathStartVertexId || p.id === pathEndVertexId) && (
                      <circle 
                        cx={p.x} cy={p.y} r={baseTextSize * 0.8 * vertexScaleFactor} 
                        fill="none" 
                        stroke="#f43f5e" 
                        strokeWidth={baseTextSize * 0.2}
                        className="animate-pulse"
                        style={{ pointerEvents: 'none' }}
                      />
                    )}
                    <text
                      x={p.x + baseTextSize * 0.8 + offset.x}
                      y={p.y - baseTextSize * 0.8 + offset.y}
                      fontSize={baseTextSize * 1.2}
                      fill="#1e293b"
                      fontWeight="bold"
                      onMouseDown={(e) => handleTextMouseDown(e, textId)}
                      onDoubleClick={(e) => handleTextDoubleClick(e, textId, p.id)}
                      onClick={(e) => handleEraserClick(e, { type: 'label', id: textId })}
                      className={`hover:fill-indigo-600 transition-colors ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed hover:fill-red-500' : 'select-none cursor-pointer'}`}
                    >
                      {displayText}
                    </text>
                  </g>
                );
              })}

              {/* Segment Labels */}
              {visibleLayers.distances && segments.map((seg, i) => {
                const distId = `seg-dist-${i}`;
                const azId = `seg-az-${i}`;
                const confId = `seg-conf-${i}`;

                const offsetDist = textOffsets[distId] || { x: 0, y: 0 };
                const offsetAz = textOffsets[azId] || { x: 0, y: 0 };
                const offsetConf = textOffsets[confId] || { x: 0, y: 0 };

                const distText = textOverrides[distId] !== undefined ? textOverrides[distId] : `${seg.distance.toFixed(2)}m`;
                const azText = textOverrides[azId] !== undefined ? textOverrides[azId] : seg.azimuthString;
                const confText = textOverrides[confId] !== undefined ? textOverrides[confId] : (seg.confrontante?.nome || "");

                return (
                  <g key={`seg-${i}`}>
                    {/* Distance */}
                    <g transform={`translate(${seg.midX + offsetDist.x}, ${seg.midY + offsetDist.y})`}>
                      <g transform={`rotate(${seg.angle})`}>
                        <text
                          textAnchor="middle"
                          dy={-baseTextSize * 0.8}
                          fontSize={baseTextSize}
                          fill="#475569"
                          fontWeight="bold"
                          className={`font-mono font-bold hover:fill-indigo-600 transition-colors ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed hover:fill-red-500' : 'select-none cursor-pointer'}`}
                          onMouseDown={(e) => handleTextMouseDown(e, distId)}
                          onDoubleClick={(e) => handleTextDoubleClick(e, distId, `${seg.distance.toFixed(2)}m`)}
                          onClick={(e) => handleEraserClick(e, { type: 'label', id: distId })}
                        >
                          {distText}
                        </text>
                      </g>
                    </g>

                    {/* Azimuth */}
                    <g transform={`translate(${seg.midX + offsetAz.x}, ${seg.midY + offsetAz.y})`}>
                      <g transform={`rotate(${seg.angle})`}>
                        <text
                          textAnchor="middle"
                          dy={-baseTextSize * 2}
                          fontSize={baseTextSize * 0.8}
                          fill="#64748b"
                          className={`font-mono hover:fill-indigo-600 transition-colors ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed hover:fill-red-500' : 'select-none cursor-pointer'}`}
                          onMouseDown={(e) => handleTextMouseDown(e, azId)}
                          onDoubleClick={(e) => handleTextDoubleClick(e, azId, seg.azimuthString)}
                          onClick={(e) => handleEraserClick(e, { type: 'label', id: azId })}
                        >
                          {azText}
                        </text>
                      </g>
                    </g>

                    {/* Confrontante */}
                    {seg.confrontante && confText && (
                      <g
                        transform={`translate(${seg.midX + offsetConf.x}, ${seg.midY + offsetConf.y})`}
                        className={`hover:opacity-80 transition-opacity ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed' : 'select-none cursor-pointer'}`}
                        onMouseDown={(e) => handleTextMouseDown(e, confId)}
                        onDoubleClick={(e) => handleTextDoubleClick(e, confId, confText)}
                        onClick={(e) => handleEraserClick(e, { type: 'label', id: confId })}
                      >
                        <g transform={`rotate(${seg.angle})`}>
                          {/* Hit Area Rectangle */}
                          <rect
                            x={-50}
                            y={0}
                            width={100}
                            height={baseTextSize * 5}
                            fill="transparent"
                          />
                          <text textAnchor="middle" dy={baseTextSize * 1.5} fontSize={baseTextSize * 0.8} fill="#0f172a" fontWeight="bold">
                            {confText}
                          </text>
                          {(seg.confrontante.matricula || seg.confrontante.cns) && (
                            <text textAnchor="middle" dy={baseTextSize * 2.7} fontSize={baseTextSize * 0.7} fill="#334155" style={{ pointerEvents: 'none' }}>
                              {seg.confrontante.matricula ? `Mat: ${seg.confrontante.matricula}` : ''}
                              {seg.confrontante.matricula && seg.confrontante.cns ? ' - ' : ''}
                              {seg.confrontante.cns ? `CNS: ${seg.confrontante.cns}` : ''}
                            </text>
                          )}
                          {seg.confrontante.cpfCnpj && (
                            <text textAnchor="middle" dy={baseTextSize * 3.9} fontSize={baseTextSize * 0.7} fill="#334155" style={{ pointerEvents: 'none' }}>
                              CPF/CNPJ: {seg.confrontante.cpfCnpj}
                            </text>
                          )}
                        </g>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* User Drawings */}
              {visibleLayers.drawings && drawings.map((drawing) => {
                const isEraser = mode === 'eraser';
                const isSelected = selectedId === drawing.id;
                const strokeColor = drawing.color || (isEraser ? "#ef4444" : "#1e293b");
                const fillColor = drawing.hatchType ? (drawing.hatchType === 'solid' ? drawing.color : `url(#hatch-${drawing.hatchType})`) : (isEraser ? 'transparent' : 'none');
                
                const commonProps = {
                  onClick: isEraser ? (e: React.MouseEvent) => {
                    handleEraserClick(e, { type: 'drawing', id: drawing.id });
                  } : (e: React.MouseEvent) => handleElementClick(e, drawing.id),
                  className: `${isEraser ? 'cursor-pointer hover:opacity-50 transition-opacity' : 'cursor-pointer'} ${isSelected ? 'stroke-indigo-500 filter drop-shadow-sm' : ''}`,
                  style: { 
                    pointerEvents: 'all' as const,
                    color: drawing.color || "#1e293b"
                  }
                };

                const actualFillColor = fillColor === 'none' ? 'transparent' : fillColor;

                if (drawing.type === 'circle') {
                  return (
                    <circle
                      key={drawing.id}
                      cx={drawing.data.cx}
                      cy={drawing.data.cy}
                      r={drawing.data.r}
                      fill={actualFillColor}
                      fillOpacity={drawing.fillOpacity || 0.5}
                      stroke={strokeColor}
                      strokeWidth={drawing.strokeWidth + (isSelected ? 1 : 0)}
                      {...commonProps}
                    />
                  );
                } else if (drawing.type === 'rectangle') {
                  return (
                    <rect
                      key={drawing.id}
                      x={drawing.data.x}
                      y={drawing.data.y}
                      width={drawing.data.width}
                      height={drawing.data.height}
                      fill={actualFillColor}
                      fillOpacity={drawing.fillOpacity || 0.5}
                      stroke={strokeColor}
                      strokeWidth={drawing.strokeWidth + (isSelected ? 1 : 0)}
                      {...commonProps}
                    />
                  );
                } else if (drawing.type === 'polyline') {
                  return (
                    <g key={drawing.id}>
                      {/* Thick invisible click-target line to make it extremely easy to click/erase */}
                      <polyline
                        points={drawing.data.points.map((pt: {x: number, y: number}) => `${pt.x},${pt.y}`).join(' ')}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={Math.max(24, drawing.strokeWidth + 12)}
                        onClick={commonProps.onClick}
                        className={commonProps.className}
                        style={{ pointerEvents: 'all' }}
                      />
                      <polyline
                        points={drawing.data.points.map((pt: {x: number, y: number}) => `${pt.x},${pt.y}`).join(' ')}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={drawing.strokeWidth + (isSelected ? 1 : 0)}
                        {...commonProps}
                        style={{ ...commonProps.style, pointerEvents: 'none' }}
                      />
                    </g>
                  );
                }
                return null;
              })}

              {/* Preview for current drawing */}
              {currentDrawing && currentMousePos && isDragging && mode === 'draw-circle' && (() => {
                const dx = currentMousePos.x - currentDrawing.x;
                const dy = currentMousePos.y - currentDrawing.y;
                const radius = Math.sqrt(dx * dx + dy * dy);
                return <circle cx={currentDrawing.x} cy={currentDrawing.y} r={radius} fill="none" stroke="#6366f1" strokeWidth={drawingStrokeWidth} strokeDasharray="5,5" />;
              })()}
              {currentDrawing && currentMousePos && isDragging && mode === 'draw-rectangle' && (() => {
                const x = Math.min(currentDrawing.x, currentMousePos.x);
                const y = Math.min(currentDrawing.y, currentMousePos.y);
                const width = Math.abs(currentMousePos.x - currentDrawing.x);
                const height = Math.abs(currentMousePos.y - currentDrawing.y);
                return <rect x={x} y={y} width={width} height={height} fill="none" stroke="#6366f1" strokeWidth={drawingStrokeWidth} strokeDasharray="5,5" />;
              })()}

              {/* Polyline preview */}
              {polylinePoints.length > 0 && (
                <>
                  <polyline
                    points={polylinePoints.map((pt: {x: number, y: number}) => `${pt.x},${pt.y}`).join(' ')}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth={drawingStrokeWidth}
                  />
                  {polylinePoints.map((pt: {x: number, y: number}, i: number) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r={baseTextSize * 0.15} fill="#6366f1" />
                  ))}
                  {/* Preview line to cursor */}
                  {currentMousePos && mode === 'draw-polyline' && (
                    <line
                      x1={polylinePoints[polylinePoints.length - 1].x}
                      y1={polylinePoints[polylinePoints.length - 1].y}
                      x2={currentMousePos.x}
                      y2={currentMousePos.y}
                      stroke="#6366f1"
                      strokeWidth={drawingStrokeWidth}
                      strokeDasharray="5,5"
                    />
                  )}
                </>
              )}

              {/* Custom Texts */}
              {visibleLayers.annotations && customTexts.map((ct) => {
                const offset = textOffsets[ct.id] || { x: 0, y: 0 };
                return (
                  <text
                    key={ct.id}
                    x={ct.x + offset.x}
                    y={ct.y + offset.y}
                    fontSize={baseTextSize * 1.2}
                    fill="#0f172a"
                    onMouseDown={(e) => handleTextMouseDown(e, ct.id)}
                    onDoubleClick={(e) => handleTextDoubleClick(e, ct.id, ct.text)}
                    onClick={(e) => handleEraserClick(e, { type: 'text', id: ct.id })}
                    className={`hover:fill-indigo-600 transition-colors ${mode === 'move' ? 'cursor-move select-none' : mode === 'eraser' ? 'cursor-not-allowed hover:fill-red-500' : 'select-none cursor-pointer'}`}
                  >
                    {ct.text}
                  </text>
                );
              })}
            </svg>

            {/* Floating Input for Inline Text Editing */}
            {editingTextId && editInputPos && (
              <div
                className="fixed z-50 transform -translate-x-1/2 -translate-y-full"
                style={{ left: editInputPos.x, top: editInputPos.y - 10 }}
              >
                <div className="bg-white rounded-md shadow-xl border border-indigo-500 overflow-hidden flex items-center">
                  <input
                    autoFocus
                    type="text"
                    className="px-3 py-1.5 text-sm outline-none w-48 font-medium text-slate-800"
                    value={editInputValue}
                    onChange={(e) => setEditInputValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitTextEdit();
                      if (e.key === 'Escape') {
                        setEditingTextId(null);
                        setEditInputPos(null);
                      }
                    }}
                    onFocus={(e) => e.target.select()}
                    placeholder="Texto"
                  />
                  <button
                    onClick={commitTextEdit}
                    className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium text-xs border-l border-indigo-200"
                  >
                    Salvar
                  </button>
                  {editingTextId.startsWith('custom-text-') && (
                    <button
                      onClick={() => {
                        setCustomTexts(prev => prev.filter(t => t.id !== editingTextId));
                        setEditingTextId(null);
                        setEditInputPos(null);
                      }}
                      className="px-2 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 font-medium text-xs border-l border-red-200"
                      title="Excluir Texto"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Table and Title Block Area */}
        <div className={`${isA4 ? 'flex-1 flex flex-row' : 'w-[120mm] flex flex-col'} p-4 text-xs text-[#0f172a]`}>

          {/* Coordinates Table */}
          {visibleLayers.tables && (
            <div className="flex-1 overflow-hidden flex flex-col border-2 border-[#1e293b] rounded-lg mb-4 overflow-hidden">
            <div 
              className={`bg-[#6b7280] font-bold text-center py-1 text-white text-sm cursor-pointer ${mode === 'eraser' ? 'hover:bg-red-600 transition-colors' : ''}`}
              onDoubleClick={(e) => handleTextDoubleClick(e, 'table-title', 'TABELA DE COORDENADAS E CONFRONTAÇÕES')}
              onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'table-title' }); }}
            >
              {textOverrides['table-title'] || 'TABELA DE COORDENADAS E CONFRONTAÇÕES'}
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-center border-collapse text-[9px] table-fixed">
                <thead className="bg-[#e2e8f0] sticky top-0 shadow-sm">
                  <tr>
                    <th className={`w-[10%] border-b border-r border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-vertice', 'Vértice')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-vertice' }); }}>{textOverrides['th-vertice'] || 'Vértice'}</th>
                    <th className={`w-[15%] border-b border-r border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-azimute', 'Azimute')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-azimute' }); }}>{textOverrides['th-azimute'] || 'Azimute'}</th>
                    <th className={`w-[13%] border-b border-r border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-dist', 'Dist (m)')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-dist' }); }}>{textOverrides['th-dist'] || 'Dist (m)'}</th>
                    <th className={`w-[16%] border-b border-r border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-norte', 'Norte (m)')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-norte' }); }}>{textOverrides['th-norte'] || 'Norte (m)'}</th>
                    <th className={`w-[16%] border-b border-r border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-este', 'Este (m)')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-este' }); }}>{textOverrides['th-este'] || 'Este (m)'}</th>
                    <th className={`w-[30%] border-b border-[#cbd5e1] py-1 px-0.5 whitespace-nowrap overflow-hidden text-ellipsis cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'th-conf', 'Confrontante')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'th-conf' }); }}>{textOverrides['th-conf'] || 'Confrontante'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.segments.map((seg, i) => (
                    <tr key={i} className={`even:bg-[#f8fafc] ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : ''}`}>
                      <td className={`border-r py-1 px-1 font-medium ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`}>{seg.start.id}</td>
                      <td className={`border-r py-1 px-1 font-mono ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`}>{seg.azimuthString}</td>
                      <td className={`border-r py-1 px-1 font-mono font-bold ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`}>{seg.distance.toFixed(2)}</td>
                      <td className={`border-r py-1 px-1 font-mono ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`}>{seg.start.n.toFixed(2)}</td>
                      <td className={`border-r py-1 px-1 font-mono ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`}>{seg.start.e.toFixed(2)}</td>
                      <td className={`py-1 px-1 text-left truncate max-w-[120px] ${i === data.segments.length - 1 ? 'border-b-2 border-b-[#1e293b]' : 'border-b border-[#e2e8f0]'}`} title={seg.confrontante?.nome}>
                        {seg.confrontante?.nome || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </div>
          )}

          {/* Legend and Title Block Group */}
          <div className={`${isA4 ? 'w-[120mm] ml-4' : 'w-full'} flex flex-col`}>
            {/* Legend */}
          {visibleLayers.legend && (
            <div className="border-2 border-[#1e293b] rounded-lg mb-4 overflow-hidden">
            <div 
              className={`bg-[#6b7280] font-bold text-center py-1 text-white text-sm cursor-pointer ${mode === 'eraser' ? 'hover:bg-red-600 transition-colors' : ''}`}
              onDoubleClick={(e) => handleTextDoubleClick(e, 'legend-title', 'LEGENDA')}
              onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'legend-title' }); }}
            >
              {textOverrides['legend-title'] || 'LEGENDA'}
            </div>
            <div className="p-3 bg-white space-y-2">
              {/* Polygon Area */}
              <div className="flex items-center gap-3">
                <div className="w-8 h-5 bg-[rgba(79,70,229,0.3)] border-2 border-[#1e293b] rounded-sm"></div>
                <span className={`text-[10px] font-medium cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'leg-area', 'Área do Imóvel')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'leg-area' }); }}>{textOverrides['leg-area'] || 'Área do Imóvel'}</span>
              </div>
              {/* Vertex Point */}
              <div className="flex items-center gap-3">
                <div className="w-8 flex justify-center">
                  <div className="w-4 h-4 bg-[#ef4444] rounded-full border border-[#991b1b]"></div>
                </div>
                <span className={`text-[10px] font-medium cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'leg-vert', 'Vértice (Marco/Estaca)')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'leg-vert' }); }}>{textOverrides['leg-vert'] || 'Vértice (Marco/Estaca)'}</span>
              </div>
              {/* Boundary Line */}
              <div className="flex items-center gap-3">
                <div className="w-8 flex justify-center">
                  <div className="w-full h-0.5 bg-[#1e293b]"></div>
                </div>
                <span className={`text-[10px] font-medium cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'leg-lim', 'Limite do Imóvel')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'leg-lim' }); }}>{textOverrides['leg-lim'] || 'Limite do Imóvel'}</span>
              </div>
              {/* Distance/Azimuth */}
              <div className="flex items-center gap-3">
                <div className="w-8 flex justify-center">
                  <span className="text-[8px] font-mono text-[#475569]">00.00m</span>
                </div>
                <span className={`text-[10px] font-medium cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'leg-dist', 'Distância (metros)')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'leg-dist' }); }}>{textOverrides['leg-dist'] || 'Distância (metros)'}</span>
              </div>
              {/* Azimuth */}
              <div className="flex items-center gap-3">
                <div className="w-8 flex justify-center">
                  <span className="text-[7px] font-mono text-[#475569]">00°00\'00"</span>
                </div>
                <span className={`text-[10px] font-medium cursor-pointer ${mode === 'eraser' ? 'hover:text-red-500 hover:line-through transition-colors' : ''}`} onDoubleClick={(e) => handleTextDoubleClick(e, 'leg-az', 'Azimute')} onClick={(e) => { if (mode === 'eraser') handleEraserClick(e as any, { type: 'label', id: 'leg-az' }); }}>{textOverrides['leg-az'] || 'Azimute'}</span>
              </div>
            </div>
          </div>
          )}

          {/* Title Block (Selo) - CAD Style */}
          {visibleLayers.titleBlock && (
            <div 
              className={`flex flex-col gap-1.5 bg-white p-1 transition-all cursor-pointer ${selectedId === 'title-block' ? 'ring-2 ring-slate-900 ring-offset-2 rounded-lg' : 'hover:ring-1 hover:ring-slate-200 rounded'}`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId('title-block');
              }}
              style={{ color: titleBlockStyle.color }}
            >
            {/* Row 1: Header */}
            <div className="flex gap-1.5">
              <div 
                className="flex-1 bg-white border rounded-md flex flex-col items-center justify-center p-1"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-header-1', null, "w-full", "PLANTA DO IMÓVEL GEORREFERENCIADO")}
                {renderDraggable('title-header-2', null, "w-full", "LEVANTAMENTO TOPOGRÁFICO")}
              </div>
              <div 
                className="w-20 bg-white border rounded-md flex flex-col items-center justify-center p-1"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-folha-lbl', null, "self-start ml-1", "FOLHA:")}
                {renderDraggable('title-folha-val', <span className="font-bold text-sm" style={{ color: titleBlockStyle.color }}>{titleData.folha}</span>)}
              </div>
            </div>

            {/* Row 2: Imóvel & Sist. Ref. */}
            <div className="flex gap-1.5">
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-imovel-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Imóvel:")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-imovel-val', <EditableField name="location" value={titleData.location} multiline />, "w-full")}
                </div>
              </div>
              <div 
                className="w-28 relative border rounded-md p-1.5 pt-2.5 flex items-center justify-center text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-sist-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Sist. Ref.: Sirgas2000")}
                {renderDraggable('title-zona-val', <div className="text-[10px] font-bold">Zona: <span className="text-xs ml-1">{data.zone ? `${data.zone}${data.hemisphere || ''}` : '24L'}</span></div>)}
              </div>
            </div>

            {/* Row 3: Proprietário & Datum */}
            <div className="flex gap-1.5">
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2 flex items-center justify-center gap-2"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-prop-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Proprietário:")}
                {renderDraggable('title-prop-icon', <div className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0" style={{ backgroundColor: titleBlockStyle.color }}>
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                    <path fillRule="evenodd" d="M7.5 6a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM3.751 20.105a8.25 8.25 0 0116.498 0 .75.75 0 01-.437.695A18.683 18.683 0 0112 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 01-.437-.695z" clipRule="evenodd" />
                  </svg>
                </div>)}
                <div className="text-xs font-bold uppercase w-full flex-1">
                  {renderDraggable('title-prop-val', <EditableField name="owner" value={titleData.owner} className="block w-full text-center" />, "w-full")}
                </div>
              </div>
              <div 
                className="w-28 relative border rounded-md p-1.5 pt-2.5 flex items-center justify-center text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-datum-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Datum")}
                {renderDraggable('title-datum-val', null, "text-[11px] font-bold", "Sirgas2000")}
              </div>
            </div>

            {/* Row 4: Município, Ins. Municipal, UF */}
            <div className="flex gap-1.5">
              <div 
                className="flex-[1.5] relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-mun-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Município:")}
                <div className="text-[10px] font-bold text-center uppercase">
                  {renderDraggable('title-mun-val', <EditableField name="municipio" value={titleData.municipio} />)}
                </div>
              </div>
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-ins-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "INS.MUNICIPAL")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-ins-val', <EditableField name="insMunicipal" value={titleData.insMunicipal} />)}
                </div>
              </div>
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5 text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-uf-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Estado (UF):")}
                <div className="text-[10px] font-bold text-center uppercase">
                  {renderDraggable('title-uf-val', <EditableField name="uf" value={titleData.uf} />)}
                </div>
              </div>
              <div className="w-28 border rounded-md" style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}></div>
            </div>

            {/* Row 5: Área, CPF, Matrícula */}
            <div className="flex gap-1.5">
              <div 
                className="flex-[1.5] relative border rounded-md p-1.5 pt-2.5 text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-area-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Área do Lote")}
                {renderDraggable('title-area-val', null, "text-[11px] font-bold", `${data.areaSqM.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m2`)}
              </div>
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-cpf-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "CPF")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-cpf-val', <EditableField name="cpf" value={titleData.cpf} />)}
                </div>
              </div>
              <div 
                className="w-28 relative border rounded-md p-1.5 pt-2.5 text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-matr-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "matrícula")}
                <div className="text-[11px] font-bold text-center">
                  {renderDraggable('title-matr-val', <EditableField name="matricula" value={titleData.matricula} />)}
                </div>
              </div>
            </div>

            {/* Row 6: DWG, ART, Escala */}
            <div className="flex gap-1.5">
              <div 
                className="flex-[1.5] relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-dwg-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Nome do Arquivo DWG:")}
                <div 
                  className="text-[9px] text-center bg-white border border-[0.1mm] mx-2 px-1 rounded"
                  style={{ borderColor: titleBlockStyle.color }}
                >
                  {renderDraggable('title-dwg-val', <EditableField name="dwgName" value={titleData.dwgName} />)}
                </div>
              </div>
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-art-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "ART")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-art-val', <EditableField name="art" value={titleData.art} />)}
                </div>
              </div>
              <div 
                className="w-28 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-esc-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Escala:")}
                <div className="text-[10px] font-bold text-center flex items-center justify-center leading-none mt-1">
                  {renderDraggable('title-esc-1', null, "mr-1", "1/")}
                  {renderDraggable('title-esc-val', <EditableField
                    name="scale"
                    value={titleData.scale.replace('1/', '')}
                    className="border-b px-1"
                  />)}
                </div>
              </div>
            </div>

            {/* Row 7: Cartório, CNS, Desenho */}
            <div className="flex gap-1.5">
              <div 
                className="flex-[1.5] relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-cart-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Nome do Cartório:")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-cart-val', <EditableField name="cartorio" value={titleData.cartorio} />)}
                </div>
              </div>
              <div 
                className="flex-1 relative border rounded-md p-1.5 pt-2.5"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-cns-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Cartorio:(CNS)")}
                <div className="text-[10px] font-bold text-center">
                  {renderDraggable('title-cns-val', <EditableField name="cns" value={titleData.cns} />)}
                </div>
              </div>
              <div 
                className="w-28 relative border rounded-md p-1.5 pt-2.5 text-center"
                style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
              >
                {renderDraggable('title-des-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "Desenho:")}
                <div className="text-[10px] font-bold text-center uppercase">
                  {renderDraggable('title-des-val', <EditableField name="desenho" value={titleData.desenho} />)}
                </div>
              </div>
            </div>

            {/* Row 8: Assinaturas */}
            <div 
              className="relative border rounded-md p-2 pt-4 mt-1 flex flex-col h-40"
              style={{ borderColor: titleBlockStyle.color, borderWidth: `${titleBlockStyle.thickness}mm` }}
            >
              {renderDraggable('title-ass-lbl', null, "absolute -top-2 left-2 bg-white px-1 text-[8px]", "ASSINATURAS")}

              <div 
                className="absolute top-1 right-1 bg-white border border-[0.1mm] px-2 py-0.5 text-[8px]"
                style={{ borderColor: titleBlockStyle.color }}
              >
                {renderDraggable('title-date-val', <EditableField name="date" value={titleData.date} />)}
              </div>

              {/* Hand icon placeholder */}
              {renderDraggable('title-ass-icon1', <div className="absolute top-4 left-2">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke={titleBlockStyle.color} className="w-6 h-6 -rotate-45">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.042 21.672L13.684 16.6m0 0l-2.51 2.225.569-9.47 5.227 7.917-3.286-.672zm-7.518-.267A8.25 8.25 0 1120.25 10.5M8.288 14.212A5.25 5.25 0 1117.25 10.5" />
                </svg>
              </div>)}

              <div className="mt-auto w-full">
                {renderDraggable('title-prop2-lbl', null, "text-[8px] mb-0.5", "Proprietário:")}
                <div 
                  className="border-t pt-1 text-center"
                  style={{ borderTopColor: titleBlockStyle.color, borderTopWidth: `${titleBlockStyle.thickness}mm` }}
                >
                  <div className="font-bold text-sm uppercase">
                    {renderDraggable('title-prop2-val', <EditableField name="owner" value={titleData.owner} />)}
                  </div>
                  <div className="text-[10px] font-bold flex items-center justify-center gap-1">
                    {renderDraggable('title-cpf2-lbl', null, "", "CPF:")}
                    {renderDraggable('title-cpf2-val', <EditableField name="cpf" value={titleData.cpf} />)}
                  </div>
                </div>
              </div>

              {renderDraggable('title-ass-icon2', <div className="absolute bottom-2 left-2">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke={titleBlockStyle.color} className="w-6 h-6 -rotate-45">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.042 21.672L13.684 16.6m0 0l-2.51 2.225.569-9.47 5.227 7.917-3.286-.672zm-7.518-.267A8.25 8.25 0 1120.25 10.5M8.288 14.212A5.25 5.25 0 1117.25 10.5" />
                </svg>
              </div>)}
              <div className="absolute bottom-2 left-10 text-[8px] flex items-center gap-1">
                {renderDraggable('title-tech-lbl', null, "", "Responsável Técnico:")}
                {renderDraggable('title-tech-val', <EditableField name="techResp" value={titleData.techResp} className="font-bold ml-1" />)}
              </div>
            </div>
            </div>
          )}
        </div>
      </div>
    </div>
  </div>

  {/* Bulk Confrontante Edit Modal */}
  {showConfrontanteModal && (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full overflow-hidden animate-in fade-in zoom-in duration-200">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-4 text-white">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-100" />
            Definir Confrontante por Trecho
          </h3>
          <p className="text-xs text-orange-50/90 mt-1">
            Aplica as informações abaixo a todos os segmentos no intervalo selecionado.
          </p>
        </div>
        
        {/* Modal Body */}
        <div className="p-6 space-y-4">
          {/* Path details info box */}
          {pathStartVertexId && pathEndVertexId && data && (
            <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs text-slate-600">
              <div className="font-semibold text-slate-700 mb-1">Caminho selecionado:</div>
              <div className="font-mono text-indigo-600 bg-indigo-50/50 p-2 rounded border border-indigo-100/50 max-h-20 overflow-y-auto break-all">
                {(() => {
                  const idxs = getPathSegments(pathStartVertexId, pathEndVertexId);
                  if (idxs.length === 0) return '';
                  return [...idxs.map(idx => data.points[idx].id), data.points[(idxs[idxs.length - 1] + 1) % data.points.length].id].join(' → ');
                })()}
              </div>
              <div className="mt-1.5 text-slate-500">
                Total de {getPathSegments(pathStartVertexId, pathEndVertexId).length} trecho(s).
              </div>
            </div>
          )}

          {/* Form Fields */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Nome do Proprietário / Confrontante
              </label>
              <input
                type="text"
                className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-slate-400"
                placeholder="Ex: João da Silva"
                value={confrontanteForm.nome}
                onChange={(e) => setConfrontanteForm(prev => ({ ...prev, nome: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Matrícula
                </label>
                <input
                  type="text"
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-slate-400"
                  placeholder="Ex: 12.345"
                  value={confrontanteForm.matricula}
                  onChange={(e) => setConfrontanteForm(prev => ({ ...prev, matricula: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Código CNS
                </label>
                <input
                  type="text"
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-slate-400"
                  placeholder="Ex: 01.234-5"
                  value={confrontanteForm.cns}
                  onChange={(e) => setConfrontanteForm(prev => ({ ...prev, cns: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                CPF / CNPJ
              </label>
              <input
                type="text"
                className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all placeholder:text-slate-400"
                placeholder="Ex: 000.000.000-00"
                value={confrontanteForm.cpfCnpj}
                onChange={(e) => setConfrontanteForm(prev => ({ ...prev, cpfCnpj: e.target.value }))}
              />
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="bg-slate-50 px-6 py-4 flex items-center justify-end gap-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              setShowConfrontanteModal(false);
              setPathStartVertexId(null);
              setPathEndVertexId(null);
              setMode('pan');
            }}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-all"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleBulkConfrontanteSave}
            className="px-5 py-2 text-sm font-medium text-white bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 rounded-xl shadow-md hover:shadow-lg transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/50"
          >
            Salvar Alterações
          </button>
        </div>
      </div>
    </div>
  )}
</div>
);
}
