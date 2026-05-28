# CONTEXTO DO PROJETO - AUTOPLAN

## 1. Objetivo do Sistema
O **AutoPlan** é um gerador de plantas topográficas automatizado, focado na criação de peças técnicas (plantas e memoriais descritivos) a partir de dados georreferenciados. O sistema permite a transição entre o levantamento de campo e o produto final impresso de forma ágil e padronizada, seguindo normas técnicas (NBRs).

O sistema conta com dois módulos principais integrados:
- **Módulo Planta** (`PlantViewer`): Geração e edição da planta topográfica em SVG com exportação técnica.
- **Módulo GIS** (`GisMapping`): WebGIS interativo com 42 camadas temáticas de Camaçari/BA sobrepostas ao imóvel.

---

## 2. Tecnologias Principais

### Frontend
- **React 19** + **Vite** (TypeScript)
- **Tailwind CSS** & Vanilla CSS (para renderização técnica de precisão)

### Integração Geoespacial
- **Leaflet (vanilla)**: Mapa interativo no módulo GIS — instância gerenciada via `useRef<L.Map>`, sem react-leaflet.
- **Mapbox GL JS**: Camada de satélite no módulo Planta.
- **Proj4**: Conversão UTM ↔ WGS84 (datum SIRGAS 2000).
- **Proxy Vite (server-side)**: Requisições a `/gis-layers/*` são redirecionadas para `https://eivscamacari.eu5.org/layers/*` contornando CORS do browser.

### Exportação
- **jsPDF & html2canvas**: Geração de PDFs técnicos de alta fidelidade (Planta e GIS).
- **docx**: Criação automática de Memoriais Descritivos profissionais.
- **DXF (geo.ts)**: Exportação de desenhos georreferenciados em camadas (Layers) para AutoCAD/Topograph.

---

## 3. Módulo Planta (PlantViewer)

### Lógica de Escalas e Layouts
- Conversão direta de **Metros (UTM)** → **Milímetros (Papel)**.
- **Auto-Fit**: Enquadramento inteligente para preencher a área de desenho.
- **Formatos**: A0 a A4, adaptando o layout entre horizontal e vertical.
- **Escala Real**: Calculada com base na relação metros/mm, exibida no carimbo.

### Diferenciais Profissionais
- **Carimbo (Selo) CAD-Style**: Layout reconstruído para máxima legibilidade com controle de espessura (`thickness`) e cores.
- **QR Code de Localização**: Integrado ao selo via QuickChart API — aponta para Google Maps com coordenadas do imóvel.
- **Rótulos de Coordenadas (N, E)**: Camada opcional nos vértices.
- **Ferramentas de Edição**: Toolbar flutuante para polilinhas, círculos, retângulos e textos livres com arrastar.
- **Gestão de Camadas**: Visibilidade de polígonos, distâncias, grade UTM e tabelas.
- **Confrontantes**: Dados de lindeiros por segmento (nome, matrícula, CNS, CPF/CNPJ).

---

## 4. Módulo GIS (GisMapping)

### Arquitetura
- Componente `src/components/GisMapping.tsx` (~640 linhas).
- Mapa Leaflet inicializado em `useEffect` (mount), destruído no cleanup — sem react-leaflet.
- Estado das camadas em `useState<Record<string, LayerState>>`.
- GeoJSON cacheado em `useRef<Map<string, any>>` (sem re-fetch após 1ª carga).
- Instâncias Leaflet das camadas em `useRef<Map<string, L.GeoJSON>>`.

### Camadas (42 no total, 7 grupos)
| Grupo | Cor | Camadas |
|---|---|---|
| Áreas Industriais | 🟠 laranja | 7 camadas (COPEC, PIC, Macrozona, Logradouros, etc.) |
| Hidrografia | 🔵 azul | 7 camadas (rios perenes/intermitentes, massas d'água, áreas úmidas) |
| Gestão Ambiental | 🟢 verde | 9 camadas (APAs, RPPN, Parque Dunas, INCRA, Anel Florestal, Sítios IPHAN) |
| Infraestrutura / Energia / Dutos | 🟡 âmbar | 7 camadas (CETREL, dutovias, linhas e faixas CHESF 230kV/69kV) |
| Mobilidade e Transporte | 🟣 roxo | 4 camadas (ferrovia FCA, rodovias estaduais, ônibus STT, aeródromos) |
| Localização / Limites | ⚫ cinza | 5 camadas (bairros, distritos, limites municipais, macrozona urbana, RMS) |
| Equipamentos Públicos | 🩷 rosa | 4 camadas (saúde, educação, esporte, institucional) |

Todos os arquivos são `.js` (GeoJSON envolvido em `var nome = {...};`) servidos pelo servidor `eivscamacari.eu5.org`.

### CORS — Solução Definitiva
O proxy do Vite em `vite.config.ts` encaminha as requisições server-side, sem envolver o browser:
```typescript
proxy: {
  '/gis-layers': {
    target: 'https://eivscamacari.eu5.org',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/gis-layers/, '/layers'),
  },
},
```
O fetch no componente usa apenas: `fetch('/gis-layers/<filename>.js')`.

### Funcionalidades do Mapa
- **Basemaps**: OSM, ESRI Satellite, CartoDB Dark, Stadia Terrain.
- **Polígono do Imóvel**: Convertido de UTM → WGS84 via `convertUTMtoWGS84()` do `geo.ts` e renderizado no mapa.
- **Ferramenta de Medição**: Clique-a-clique com acúmulo de distância (em metros).
- **Ferramenta Identify**: Popup com atributos da feição clicada (máx. 12 campos).
- **Localizar UTM**: Input de N/E → marca ponto no mapa e centraliza zoom.
- **Rodapé de Coordenadas**: Exibe lat/lng e N/E UTM do cursor em tempo real.
- **Exportar PNG / PDF**: `html2canvas` + `jsPDF` em modo landscape A4.

### Padrão de Estado sem Race Condition
`loadLayer` usa **apenas updaters funcionais** no `setLayerStates` — sem capturar `layerStates` no closure. `toggleLayer` dispara `loadLayer` via `setTimeout(() => loadLayer(def), 0)` fora do setter para não chamar async dentro de updater:
```typescript
const loadLayer = useCallback(async (layerDef) => {
  // ... fetch /gis-layers/<filename>
  setLayerStates(prev => ({ ...prev, [id]: { ...prev[id], status: 'loaded', ... } }));
}, []); // sem deps — refs + functional updaters apenas
```

---

## 5. Fluxo Principal de Dados

```
Arquivo (TXT/KML)
  → parser.ts [parseTextData / parseKMLData]
  → geo.ts [processPoints → calculateAzimuthAndDistance → calculateArea]
  → App.tsx [setPlantData]
  → PlantViewer.tsx [updateViewBox → renderSVG]
  → GisMapping.tsx [convertUTMtoWGS84 → L.polygon → fitBounds]
  → Export [PDF / DXF / DOCX / PNG]
```

---

## 6. Dependências Críticas (God Nodes)

- **`geo.ts`**: Importado por App.tsx, Sidebar.tsx, PlantViewer.tsx, storage.ts, parser.ts e GisMapping.tsx. Qualquer mudança tem impacto em todo o projeto.
- **`storage.ts`**: Consumido por App.tsx, Sidebar.tsx, ProjectSetup.tsx e PlantViewer.tsx.
- **`App.tsx`**: Orquestrador central — 9 imports, 8 handlers de estado, controla a tab `planta | gis`.

---

## 7. Estrutura de Arquivos Relevantes

```
src/
├── App.tsx                    # Orquestrador: state, tabs, auto-save, export .autoplan
├── components/
│   ├── PlantViewer.tsx        # SVG interativo: zoom/pan, selo, exportação PDF/DXF/DOCX
│   ├── GisMapping.tsx         # WebGIS Leaflet: 42 camadas, ferramentas, exportação
│   ├── Sidebar.tsx            # Painel esquerdo: arquivos, confrontantes, revisões
│   └── ProjectSetup.tsx       # Tela inicial: configurar projeto / carregar dados
└── utils/
    ├── geo.ts                 # Core: UTM, azimutes GMS, áreas, DXF, conversões
    ├── parser.ts              # Parse de .txt, .csv, .kml
    └── storage.ts             # LocalStorage: auto-save, revisões, projetos
vite.config.ts                 # Proxy /gis-layers → eivscamacari.eu5.org (sem CORS)
```

---

## 8. Problemas Arquiteturais Conhecidos

- **Vazamento de responsabilidade**: `PlantViewer.tsx` importa `storage.ts` diretamente. Lógica de persistência deveria ficar apenas em `App.tsx`.
- **Duplicação ProjectSetup ↔ Sidebar**: `handleFileUpload`, `handleAddPoint`, `handlePointChange`, `handleRemovePoint` e `handleManualSubmit` são idênticos nos dois componentes. Candidatos a extração em hook compartilhado.
- **maxZoom inconsistente**: Basemaps não-OSM permitem zoom 20 mas alguns tiles retornam 400 acima de 19. Verificar individualmente.

---

*Última atualização: 15 de Abril de 2026*
