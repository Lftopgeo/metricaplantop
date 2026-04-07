import Papa from 'papaparse';
import { Point, convertWGS84toUTM } from './geo';

export async function parseTextData(text: string): Promise<Point[]> {
  return new Promise((resolve, reject) => {
    Papa.parse(text, {
      header: true,
      skipEmptyLines: true,
      delimiter: ';',
      complete: (results) => {
        const points: Point[] = [];
        for (const row of results.data as any[]) {
          const id = row['ID'] || row['Vértice'] || row['Vertice'];
          const nStr = row['NORTE'] || row['Norte'] || row['N'];
          const eStr = row['ESTE'] || row['Este'] || row['E'];
          
          if (id && nStr && eStr) {
            const n = parseFloat(nStr.replace(',', '.'));
            const e = parseFloat(eStr.replace(',', '.'));
            if (!isNaN(n) && !isNaN(e)) {
              points.push({ id, n, e });
            }
          }
        }
        resolve(points);
      },
      error: (error) => reject(error)
    });
  });
}

export async function parseKMLData(kmlText: string): Promise<{ points: Point[], zone?: number, hemisphere?: 'N' | 'S' }> {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(kmlText, 'text/xml');
  
  const coordinatesNodes = xmlDoc.getElementsByTagName('coordinates');
  if (!coordinatesNodes || coordinatesNodes.length === 0) {
    throw new Error('No coordinates found in KML');
  }

  // Assuming the first coordinates node represents the polygon
  const coordsStr = coordinatesNodes[0].textContent?.trim() || '';
  const coordPairs = coordsStr.split(/\s+/);
  
  const points: Point[] = [];
  let commonZone: number | undefined;
  let commonHemisphere: 'N' | 'S' | undefined;

  coordPairs.forEach((pair, index) => {
    if (!pair) return;
    const [lngStr, latStr] = pair.split(',');
    const lng = parseFloat(lngStr);
    const lat = parseFloat(latStr);
    
    if (!isNaN(lng) && !isNaN(lat)) {
      const { n, e, zone, hemisphere } = convertWGS84toUTM(lat, lng);
      if (!commonZone) commonZone = zone;
      if (!commonHemisphere) commonHemisphere = hemisphere;
      
      points.push({
        id: `V${(index + 1).toString().padStart(2, '0')}`,
        n,
        e,
        lat,
        lng
      });
    }
  });

  // Remove last point if it's identical to the first (KML polygons are closed)
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first.n - last.n) < 0.001 && Math.abs(first.e - last.e) < 0.001) {
      points.pop();
    }
  }

  return { points, zone: commonZone, hemisphere: commonHemisphere };
}
