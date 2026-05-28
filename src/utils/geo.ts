import proj4 from 'proj4';

export interface Point {
  id: string;
  n: number;
  e: number;
  lat?: number;
  lng?: number;
}

export interface Confrontante {
  nome: string;
  matricula: string;
  cns: string;
  cpfCnpj: string;
}

export interface Segment {
  start: Point;
  end: Point;
  distance: number;
  azimuth: number;
  azimuthString: string;
  rumoString: string;
  confrontante?: Confrontante;
}

export interface PlantData {
  points: Point[];
  segments: Segment[];
  areaSqM: number;
  areaHa: number;
  perimeter: number;
  zone?: number;
  hemisphere?: 'N' | 'S';
}

// Format azimuth to DD°MM'SS"
export function formatAzimuth(decimalDegrees: number): string {
  const d = Math.floor(decimalDegrees);
  const minFloat = (decimalDegrees - d) * 60;
  const m = Math.floor(minFloat);
  const s = Math.round((minFloat - m) * 60);
  
  // Handle rounding up to 60
  let finalS = s;
  let finalM = m;
  let finalD = d;
  if (finalS === 60) {
    finalS = 0;
    finalM += 1;
  }
  if (finalM === 60) {
    finalM = 0;
    finalD += 1;
  }
  if (finalD === 360) {
    finalD = 0;
  }

  return `${finalD.toString().padStart(2, '0')}°${finalM.toString().padStart(2, '0')}'${finalS.toString().padStart(2, '0')}"`;
}

// Calculate Rumo (bearing) from azimuth
export function calculateRumo(azimuth: number): string {
  let rumoDeg = 0;
  let quad = '';

  if (azimuth >= 0 && azimuth < 90) {
    rumoDeg = azimuth;
    quad = 'NE';
  } else if (azimuth >= 90 && azimuth < 180) {
    rumoDeg = 180 - azimuth;
    quad = 'SE';
  } else if (azimuth >= 180 && azimuth < 270) {
    rumoDeg = azimuth - 180;
    quad = 'SW';
  } else if (azimuth >= 270 && azimuth < 360) {
    rumoDeg = 360 - azimuth;
    quad = 'NW';
  }

  const formatted = formatAzimuth(rumoDeg);
  return `${quad[0]} ${formatted} ${quad[1]}`;
}

export function calculateAzimuthAndDistance(p1: Point, p2: Point) {
  const deltaE = p2.e - p1.e;
  const deltaN = p2.n - p1.n;
  
  const distance = Math.sqrt(deltaE * deltaE + deltaN * deltaN);
  
  let azimuthRad = Math.atan2(deltaE, deltaN);
  if (azimuthRad < 0) {
    azimuthRad += 2 * Math.PI;
  }
  const azimuthDeg = azimuthRad * (180 / Math.PI);
  
  return {
    distance,
    azimuth: azimuthDeg,
    azimuthString: formatAzimuth(azimuthDeg),
    rumoString: calculateRumo(azimuthDeg)
  };
}

export function calculateArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i].e * points[j].n;
    area -= points[j].e * points[i].n;
  }
  return Math.abs(area) / 2;
}

export function processPoints(points: Point[], zone?: number, hemisphere?: 'N' | 'S'): PlantData {
  if (points.length === 0) {
    return { points: [], segments: [], areaSqM: 0, areaHa: 0, perimeter: 0, zone, hemisphere };
  }

  // Ensure closed polygon for area calculation, but segments are between consecutive points
  // The last segment connects the last point back to the first point
  const segments: Segment[] = [];
  let perimeter = 0;

  for (let i = 0; i < points.length; i++) {
    const start = points[i];
    const end = points[(i + 1) % points.length];
    
    const { distance, azimuth, azimuthString, rumoString } = calculateAzimuthAndDistance(start, end);
    segments.push({ start, end, distance, azimuth, azimuthString, rumoString });
    perimeter += distance;
  }

  const areaSqM = calculateArea(points);
  const areaHa = areaSqM / 10000;

  return {
    points,
    segments,
    areaSqM,
    areaHa,
    perimeter,
    zone,
    hemisphere
  };
}

export function convertWGS84toUTM(lat: number, lng: number): { n: number, e: number, zone: number, hemisphere: 'N' | 'S' } {
  const zone = Math.floor((lng + 180) / 6) + 1;
  const hemisphere = lat >= 0 ? 'N' : 'S';
  
  // SIRGAS 2000 uses GRS80 ellipsoid, which is practically identical to WGS84 for UTM
  const utmProj = `+proj=utm +zone=${zone} ${hemisphere === 'S' ? '+south' : ''} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  const wgs84Proj = '+proj=longlat +datum=WGS84 +no_defs';
  
  const [e, n] = proj4(wgs84Proj, utmProj, [lng, lat]);
  
  return { n, e, zone, hemisphere };
}

export function convertUTMtoWGS84(e: number, n: number, zone: number, hemisphere: 'N' | 'S'): { lat: number, lng: number } {
  const utmProj = `+proj=utm +zone=${zone} ${hemisphere === 'S' ? '+south' : ''} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  const wgs84Proj = '+proj=longlat +datum=WGS84 +no_defs';
  
  const [lng, lat] = proj4(utmProj, wgs84Proj, [e, n]);
  
  return { lat, lng };
}

export interface Drawing {
  id: string;
  type: 'circle' | 'rectangle' | 'polyline';
  strokeWidth: number;
  data: any;
  color?: string;
  hatchType?: string;
  hatchScale?: number;
  fillOpacity?: number;
}

export interface CustomText {
  id: string;
  x: number;
  y: number;
  text: string;
}

export function generateDXF(
  data: PlantData, 
  drawings: Drawing[] = [], 
  customTexts: CustomText[] = [], 
  textOverrides: Record<string, string> = {},
  textOffsets: Record<string, {x: number, y: number}> = {},
  titleData: any = {},
  polygonStyle: any = {}
): string {
  const getColorIndex = (hex: string) => {
    if (!hex) return 7;
    hex = hex.toLowerCase();
    if (hex.includes('ef4444')) return 1; // Red
    if (hex.includes('10b981')) return 3; // Green
    if (hex.includes('3b82f6') || hex.includes('6366f1')) return 5; // Blue
    if (hex.includes('f59e0b') || hex.includes('f97316')) return 2; // Yellow
    if (hex.includes('a855f7')) return 6; // Magenta
    return 7; // Default White/Black
  };

  let dxf = `  0\nSECTION\n  2\nENTITIES\n`;
  
  // 1. Draw polygon lines (Main Area)
  const polyColor = getColorIndex(polygonStyle.color);
  data.segments.forEach(seg => {
    dxf += `  0\nLINE\n  8\nPoligono\n 62\n${polyColor}\n`;
    dxf += ` 10\n${seg.start.e.toFixed(3)}\n 20\n${seg.start.n.toFixed(3)}\n 30\n0.0\n`;
    dxf += ` 11\n${seg.end.e.toFixed(3)}\n 21\n${seg.end.n.toFixed(3)}\n 31\n0.0\n`;
  });

  // 2. Draw vertices and their IDs
  data.points.forEach(p => {
    const textId = `vertex-${p.id}`;
    const offset = textOffsets[textId] || { x: 0, y: 0 };
    const displayText = textOverrides[textId] !== undefined ? textOverrides[textId] : p.id;
    
    // Point marker (minimal cross or just a point)
    dxf += `  0\nPOINT\n  8\nVertices\n`;
    dxf += ` 10\n${p.e.toFixed(3)}\n 20\n${p.n.toFixed(3)}\n 30\n0.0\n`;
    
    // Vertex ID Text
    // Use a small offset so text doesn't overlap point
    dxf += `  0\nTEXT\n  8\nVertices_Texto\n`;
    dxf += ` 10\n${(p.e + offset.x + 1).toFixed(3)}\n 20\n${(p.n + offset.y + 1).toFixed(3)}\n 30\n0.0\n`;
    dxf += ` 40\n1.5\n  1\n${displayText}\n`;
  });

  // 3. User Drawings
  drawings.forEach(dwg => {
    const dwgColor = getColorIndex(dwg.color || "#1e293b");
    if (dwg.type === 'circle') {
      dxf += `  0\nCIRCLE\n  8\nDesenhos\n 62\n${dwgColor}\n`;
      dxf += ` 10\n${dwg.data.cx.toFixed(3)}\n 20\n${dwg.data.cy.toFixed(3)}\n 30\n0.0\n`;
      dxf += ` 40\n${dwg.data.r.toFixed(3)}\n`;
    } else if (dwg.type === 'rectangle') {
      // DXF Rectangle is a closed polyline (LWPOLYLINE)
      const { x, y, width, height } = dwg.data;
      dxf += `  0\nLWPOLYLINE\n  8\nDesenhos\n 62\n${dwgColor}\n 90\n4\n 70\n1\n`;
      // V1
      dxf += ` 10\n${x.toFixed(3)}\n 20\n${y.toFixed(3)}\n`;
      // V2
      dxf += ` 10\n${(x + width).toFixed(3)}\n 20\n${y.toFixed(3)}\n`;
      // V3
      dxf += ` 10\n${(x + width).toFixed(3)}\n 20\n${(y + height).toFixed(3)}\n`;
      // V4
      dxf += ` 10\n${x.toFixed(3)}\n 20\n${(y + height).toFixed(3)}\n`;
    } else if (dwg.type === 'polyline') {
      const pts = dwg.data.points;
      dxf += `  0\nLWPOLYLINE\n  8\nDesenhos\n 62\n${dwgColor}\n 90\n${pts.length}\n 70\n0\n`;
      pts.forEach((pt: any) => {
        dxf += ` 10\n${pt.x.toFixed(3)}\n 20\n${pt.y.toFixed(3)}\n`;
      });
    }
  });

  // 4. Custom Texts
  customTexts.forEach(ct => {
    const offset = textOffsets[ct.id] || { x: 0, y: 0 };
    dxf += `  0\nTEXT\n  8\nTextos_Custom\n`;
    dxf += ` 10\n${(ct.x + offset.x).toFixed(3)}\n 20\n${(ct.y + offset.y).toFixed(3)}\n 30\n0.0\n`;
    dxf += ` 40\n2.0\n  1\n${ct.text}\n`;
  });

  // 5. Title Block Information (Selo)
  // We'll place this as a simple list of texts at an offset from the map
  // Ideally, this would be in paper space, but for a simple DXF we'll put it in model space
  if (data.points.length > 0) {
    let minE = Infinity, maxN = -Infinity;
    data.points.forEach(p => {
      if (p.e < minE) minE = p.e;
      if (p.n > maxN) maxN = p.n;
    });

    // Place title block info 50 meters to the right of the leftmost point
    const startE = minE + 100; 
    let currentN = maxN;

    const addTitleLine = (id: string, label: string, value: string) => {
      const displayText = textOverrides[id] !== undefined ? textOverrides[id] : label;
      dxf += `  0\nTEXT\n  8\nCarimbo\n`;
      dxf += ` 10\n${startE.toFixed(3)}\n 20\n${currentN.toFixed(3)}\n 30\n0.0\n`;
      dxf += ` 40\n3.0\n  1\n${displayText} ${value}\n`;
      currentN -= 5.0; // Line spacing
    };

    const header1 = textOverrides['title-header-1'] || "PLANTA DO IMÓVEL GEORREFERENCIADO";
    const header2 = textOverrides['title-header-2'] || "LEVANTAMENTO TOPOGRÁFICO";

    dxf += `  0\nTEXT\n  8\nCarimbo\n`;
    dxf += ` 10\n${startE.toFixed(3)}\n 20\n${(currentN + 15).toFixed(3)}\n 30\n0.0\n`;
    dxf += ` 40\n5.0\n  1\n${header1}\n`;
    
    dxf += `  0\nTEXT\n  8\nCarimbo\n`;
    dxf += ` 10\n${startE.toFixed(3)}\n 20\n${(currentN + 10).toFixed(3)}\n 30\n0.0\n`;
    dxf += ` 40\n4.0\n  1\n${header2}\n`;

    addTitleLine("title-prop-lbl", "Proprietário:", titleData.owner || "");
    addTitleLine("title-imovel-lbl", "Imóvel:", titleData.location || "");
    addTitleLine("title-area-lbl", "Área:", `${data.areaSqM.toFixed(2)} m2`);
    addTitleLine("title-perim-lbl", "Perímetro:", `${data.perimeter.toFixed(2)} m`);
    addTitleLine("title-tech-lbl", "Responsável Técnico:", titleData.techResp || "");
    addTitleLine("title-date-lbl", "Data:", titleData.date || "");
  }

  dxf += `  0\nENDSEC\n  0\nEOF\n`;
  return dxf;
}
