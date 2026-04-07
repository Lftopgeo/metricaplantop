# AutoPlan - Documentação Completa do Sistema

**Gerador de Plantas Topográficas Georreferenciadas**

---

## 📋 Índice

1. [Visão Geral](#visão-geral)
2. [Arquitetura do Sistema](#arquitetura-do-sistema)
3. [Recursos Principais](#recursos-principais)
4. [Estrutura de Arquivos](#estrutura-de-arquivos)
5. [Fluxo de Dados](#fluxo-de-dados)
6. [Modelos de Dados](#modelos-de-dados)
7. [Tecnologias Utilizadas](#tecnologias-utilizadas)
8. [Guia de Desenvolvimento](#guia-de-desenvolvimento)
9. [Resolução de Problemas](#resolução-de-problemas)
10. [Referências Técnicas](#referências-técnicas)

---

## Visão Geral

### O que é o AutoPlan?

Aplicação web para **automatizar a criação de plantas topográficas georreferenciadas** de propriedades a partir de arquivos de coordenadas (TXT, CSV, KML) ou entrada manual de dados.

### Funcionalidades Principais

✅ **Importação de Dados**
- Upload de arquivos TXT, CSV, KML
- Entrada manual ponto a ponto
- Formato: `ID;NORTE;ESTE` (delimitado por ponto-e-vírgula)
- Conversão automática WGS84 → UTM (SIRGAS 2000)

✅ **Processamento Geoespacial**
- Cálculo de azimutes (formato DD°MM'SS")
- Cálculo de distâncias (metros)
- Cálculo de área (m² e hectares)
- Cálculo de perímetro
- Sistema: SIRGAS 2000 com projeção UTM

✅ **Visualização Interativa**
- Canvas SVG responsivo
- Ferramentas: Pan, Zoom, Mover textos, Adicionar textos
- Grade UTM dinâmica
- Edição inline de textos (duplo clique)
- Seta Norte indicativa

✅ **Carimbo/Selo Editável**
- Todos os campos editáveis inline
- Dados: Proprietário, CPF/CNPJ, Matrícula, Município, ART, Cartório, etc.
- Seleção de tamanho de papel (A0-A4)

✅ **Confrontantes (Vizinhos)**
- Dados por segmento: Nome, Matrícula, CNS, CPF/CNPJ
- Exibição na planta e na tabela

✅ **Exportação**
- **PDF**: Layout completo (desenho + tabela + selo)
- **DXF**: Formato AutoCAD (vetorial, camadas separadas)
- **Memorial Descritivo**: Documento DOCX legal com descrição completa

### Stack Tecnológico

```
Frontend: React 19 + TypeScript 5.8
Build: Vite 6.2
Estilo: Tailwind CSS 4.x
Geoespacial: proj4 (conversão de coordenadas)
Parsing: PapaParse (CSV/TXT)
Exportação: jsPDF, html2canvas, docx, file-saver
Ícones: lucide-react
```

---

## Arquitetura do Sistema

### Hierarquia de Componentes

```
App (estado central)
├── ProjectSetup (tela inicial)
│   └── Formulário do Carimbo + Input de Dados
│
└── Layout Principal (após carregar dados)
    ├── Sidebar (painel esquerdo)
    │   ├── Aba Dados (upload/entrada manual)
    │   ├── Aba Selo (campos do carimbo)
    │   └── Aba Confrontantes (vizinhos por segmento)
    │
    └── PlantViewer (visualizador principal)
        ├── Barra de Ferramentas (esquerda, flutuante)
        ├── Container Canvas (SVG)
        │   ├── Grade UTM
        │   ├── Polígono
        │   ├── Pontos + rótulos
        │   ├── Rótulos de segmentos (distância/azimute)
        │   └── Textos personalizados
        │
        └── Painel Direito
            ├── Tabela de Coordenadas
            ├── Dados Cartográficos
            └── Bloco de Título (Carimbo CAD)
```

### Gerenciamento de Estado

**Estado Global** (`App.tsx`):
- `plantData`: Dados processados da planta (pontos, segmentos, área, perímetro)
- `titleData`: Dados do carimbo/selo
- `error`: Mensagens de erro

**Estado Local** (componentes):
- `PlantViewer`: modo, pan, zoom, offsets de texto, textos customizados
- `Sidebar`: aba ativa, pontos manuais
- `ProjectSetup`: aba ativa, pontos manuais

---

## Recursos Principais

### 1. Sistema de Coordenadas

#### Entrada
- **UTM direto**: Coordenadas em metros (Norte/Este)
- **WGS84**: Latitude/Longitude (de arquivos KML)

#### Processamento
- Conversão WGS84 → UTM via proj4
- Datum: SIRGAS 2000 (elipsoide GRS80)
- Cálculo automático de zona UTM e hemisfério
- Fórmula de zona: `floor((lng + 180) / 6) + 1`
- Meridiano Central: `(zona × 6) - 183`

#### Cálculos Geométricos

**Azimute**:
```javascript
deltaE = p2.e - p1.e
deltaN = p2.n - p1.n
azimuthRad = atan2(deltaE, deltaN)  // E primeiro, N segundo
if (azimuthRad < 0) azimuthRad += 2π
azimuthDeg = azimuthRad × (180/π)
```

**Distância**:
```javascript
distance = sqrt(deltaE² + deltaN²)
```

**Área (Fórmula de Shoelace)**:
```javascript
area = 0
for i in 0..n-1:
  j = (i + 1) % n
  area += points[i].e * points[j].n
  area -= points[j].e * points[i].n
return abs(area) / 2
```

### 2. Visualização SVG

#### Mapeamento de Coordenadas

```
Coordenadas UTM (entrada)
    ↓
Calcular limites (minE, maxE, minN, maxN)
    ↓
Adicionar padding dinâmico (15% da dimensão máxima, mín. 20m)
    ↓
Mapear para espaço SVG:
  x = e - minE + padding
  y = maxN - n + padding  ← Y invertido (SVG top = 0)
    ↓
Calcular viewBox para ajustar proporção do container
    ↓
Aplicar transformações pan/zoom
```

#### ViewBox Dinâmico

```javascript
// ViewBox base calculado dos dados
baseViewBox = { x, y, w, h }

// Ajustado para pan/zoom
currentViewBox = {
  x: baseViewBox.x + pan.x,
  y: baseViewBox.y + pan.y,
  w: baseViewBox.w / zoom,
  h: baseViewBox.h / zoom
}
```

### 3. Ferramentas Interativas

#### Modo Pan (Mover Vista)
- Arrastar canvas para mover visualização
- Conversão de pixels do cliente → unidades SVG
- Atualiza estado `pan`

#### Modo Move (Mover Textos)
- Arrastar rótulos de texto para reposicionar
- Armazena offsets como deltas: `textOffsets[id] = { x, y }`
- Aplica offset ao renderizar: `x={originalX + offset.x}`

#### Modo Add Text (Adicionar Texto)
- Clique para posicionar novo texto
- Converte coordenadas de clique para espaço SVG
- Entra em modo de edição imediatamente

#### Edição Inline
- Duplo clique em qualquer texto → input overlay
- Enter ou blur para confirmar
- Armazena em `textOverrides` ou `customTexts`

### 4. Exportação

#### PDF (html2canvas + jsPDF)
```
1. Captura container HTML como canvas (scale: 2)
2. Converte canvas para imagem PNG (dataURL)
3. Cria PDF no tamanho de papel selecionado
4. Adiciona imagem ao PDF
5. Download do arquivo
```

**Limitação**: Resultado é imagem raster, não PDF vetorial

#### DXF (AutoCAD)
```
Estrutura DXF:
0
SECTION
2
ENTITIES
  # Linhas do polígono (layer "Poligono")
  # Pontos dos vértices (layer "Vertices")
  # Textos dos rótulos (layer "Textos")
0
ENDSEC
0
EOF
```

Coordenadas UTM preservadas para uso em CAD.

#### Memorial Descritivo (DOCX)
Documento Word com:
- Cabeçalho centralizado
- Tabela de informações (imóvel, proprietário, área, etc.)
- Lista de confrontações (vizinhos agrupados)
- Descrição narrativa do perímetro
- Metadados técnicos (ART, SIRGAS 2000, UTM)
- Linha de assinatura do responsável técnico

---

## Estrutura de Arquivos

```
autoplan/
├── src/
│   ├── main.tsx                    # Ponto de entrada React
│   ├── App.tsx                     # Componente principal, gerencia estado
│   ├── index.css                   # Importações Tailwind
│   │
│   ├── components/
│   │   ├── ProjectSetup.tsx        # Tela de configuração inicial
│   │   ├── Sidebar.tsx             # Painel lateral (abas)
│   │   └── PlantViewer.tsx         # Visualizador principal + ferramentas
│   │
│   └── utils/
│       ├── parser.ts               # Parsing TXT/CSV/KML (PapaParse)
│       └── geo.ts                  # Cálculos geométricos + geração DXF
│
├── package.json                    # Dependências do projeto
├── vite.config.ts                  # Configuração Vite
├── tsconfig.json                   # Configuração TypeScript
├── index.html                      # HTML de entrada
├── .env.example                    # Exemplo de variáveis de ambiente
└── .gitignore                      # Arquivos ignorados pelo Git
```

### Responsabilidades dos Arquivos

| Arquivo | Responsabilidade | Linhas Chave |
|---------|------------------|--------------|
| `App.tsx` | Estado central, lógica de carregamento | 38-63 (handleDataLoaded) |
| `ProjectSetup.tsx` | Form do carimbo, upload/entrada manual | 89-119 (form), 15-26 (upload) |
| `Sidebar.tsx` | Painel lateral, abas de dados/título/confrontantes | 97-117 (tabs) |
| `PlantViewer.tsx` | Canvas SVG, ferramentas, exportação | 769-915 (SVG), 383-649 (exports) |
| `parser.ts` | Conversão de arquivos para array de Points | 4-30 (TXT), 32-80 (KML) |
| `geo.ts` | Cálculos geométricos, geração DXF | 63-80 (azimute), 82-91 (área), 139-163 (DXF) |

---

## Fluxo de Dados

### Pipeline de Processamento de Entrada

```
Upload de Arquivo / Entrada Manual
        ↓
parseTextData() ou parseKMLData()
        ↓
[Point[]] + opcional {zone, hemisphere}
        ↓
processPoints()
        ↓
PlantData {
  points: Point[]
  segments: Segment[]  ← azimutes/distâncias calculadas
  areaSqM, areaHa, perimeter
  zone, hemisphere
}
        ↓
App.setPlantData()
        ↓
Renderiza PlantViewer
```

### Fluxo de Atualização de Estado

```
Usuário edita campo do carimbo
        ↓
onChange → setTitleData()
        ↓
Re-render de componentes que usam titleData
        ↓
Reflexo imediato na visualização
```

```
Usuário adiciona confrontante
        ↓
onUpdateConfrontante(index, data)
        ↓
Atualiza plantData.segments[index].confrontante
        ↓
Re-render da tabela e rótulos SVG
```

---

## Modelos de Dados

### Interfaces TypeScript

```typescript
// Ponto individual
interface Point {
  id: string;        // Rótulo do vértice (ex: "V01")
  n: number;         // Norte (UTM, metros)
  e: number;         // Este (UTM, metros)
  lat?: number;      // WGS84 opcional (de KML)
  lng?: number;      // WGS84 opcional (de KML)
}

// Dados de confrontante (vizinho)
interface Confrontante {
  nome: string;      // Nome do proprietário vizinho
  matricula: string; // Matrícula do imóvel
  cns: string;       // CNS do cartório
  cpfCnpj: string;   // CPF ou CNPJ
}

// Segmento entre dois pontos
interface Segment {
  start: Point;              // Ponto inicial
  end: Point;                // Ponto final
  distance: number;          // Distância em metros
  azimuth: number;           // Azimute em graus decimais
  azimuthString: string;     // Azimute formatado "DD°MM'SS""
  confrontante?: Confrontante; // Vizinho opcional
}

// Dados completos da planta
interface PlantData {
  points: Point[];           // Vértices do polígono
  segments: Segment[];       // Segmentos calculados
  areaSqM: number;          // Área em metros quadrados
  areaHa: number;           // Área em hectares
  perimeter: number;        // Perímetro em metros
  zone?: number;            // Zona UTM (18-25 para Brasil)
  hemisphere?: 'N' | 'S';   // Hemisfério
}

// Dados do carimbo/selo
interface TitleData {
  owner: string;            // Proprietário
  cpf: string;              // CPF/CNPJ
  areaName: string;         // Nome da área/imóvel
  location: string;         // Localização
  municipio: string;        // Município
  insMunicipal: string;     // Inscrição Municipal
  uf: string;               // Estado (UF)
  matricula: string;        // Matrícula
  dwgName: string;          // Nome do arquivo DWG
  art: string;              // Número da ART
  cartorio: string;         // Nome do cartório
  cns: string;              // CNS do cartório
  desenho: string;          // Desenhista
  techResp: string;         // Responsável técnico
  crea: string;             // CREA/CAU
  scale: string;            // Escala (ex: "1/1500")
  date: string;             // Data
  folha: string;            // Número da folha
  paperSize: string;        // Tamanho do papel (A0-A4)
}
```

---

## Tecnologias Utilizadas

### Dependências Principais

```json
{
  "dependencies": {
    "@google/genai": "^1.29.0",           // Google Gemini (não usado atualmente)
    "@tailwindcss/vite": "^4.1.14",       // Tailwind CSS 4
    "@vitejs/plugin-react": "^5.0.4",     // Plugin React para Vite
    "docx": "^9.6.1",                     // Geração de DOCX
    "dotenv": "^17.2.3",                  // Variáveis de ambiente
    "express": "^4.21.2",                 // Server (se necessário)
    "file-saver": "^2.0.5",               // Download de blobs
    "html2canvas": "^1.4.1",              // HTML para canvas
    "jspdf": "^4.2.0",                    // Geração de PDF
    "lucide-react": "^0.546.0",           // Ícones SVG
    "motion": "^12.23.24",                // Animações (uso mínimo)
    "papaparse": "^5.5.3",                // Parser CSV/TXT
    "proj4": "^2.20.4",                   // Transformação de coordenadas
    "react": "^19.0.0",                   // React 19
    "react-dom": "^19.0.0",               // React DOM
    "vite": "^6.2.0"                      // Build tool
  },
  "devDependencies": {
    "@types/file-saver": "^2.0.7",
    "@types/papaparse": "^5.5.2",
    "@types/proj4": "^2.5.6",
    "autoprefixer": "^10.4.21",
    "tailwindcss": "^4.1.14",
    "typescript": "~5.8.2"
  }
}
```

### Configurações

#### vite.config.ts
```typescript
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') }
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true'
  }
});
```

#### tsconfig.json
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "jsx": "react-jsx",
    "moduleResolution": "bundler",
    "paths": { "@/*": ["./*"] }
  }
}
```

---

## Guia de Desenvolvimento

### Início Rápido

```bash
# Instalar dependências
npm install

# Iniciar servidor de desenvolvimento
npm run dev
# Acessar: http://localhost:3000

# Build para produção
npm run build

# Verificar tipos
npm run lint
```

### Tarefas Comuns

#### 1. Adicionar Campo ao Carimbo

**Passo 1**: Adicionar ao estado `titleData` (App.tsx e Sidebar.tsx)

**Passo 2**: Adicionar ao formulário em `ProjectSetup.tsx` (linhas 89-119):
```tsx
{Object.entries({
  // ... campos existentes
  novoCampo: 'Novo Campo',
}).map(([key, label]) => (
  <div key={key}>
    <label>{label}</label>
    <input name={key} value={titleData[key]} onChange={onTitleChange} />
  </div>
))}
```

**Passo 3**: Adicionar ao formulário em `Sidebar.tsx` (linhas 223-253)

**Passo 4**: Adicionar ao carimbo em `PlantViewer.tsx` (linhas 1017-1192):
```tsx
<div className="relative border border-[#1e293b] rounded-md p-1.5 pt-2.5">
  <span className="absolute -top-2 left-2 bg-white px-1 text-[8px]">
    Novo Campo:
  </span>
  <div className="text-[10px] font-bold text-center">
    <EditableField name="novoCampo" value={titleData.novoCampo} />
  </div>
</div>
```

#### 2. Adicionar Novo Formato de Exportação

**Exemplo: Exportar para JSON**

```typescript
// Em PlantViewer.tsx
const handleExportJSON = () => {
  if (!data) return;

  const jsonData = {
    planta: data,
    titulo: titleData,
    timestamp: new Date().toISOString()
  };

  const blob = new Blob(
    [JSON.stringify(jsonData, null, 2)],
    { type: 'application/json' }
  );

  saveAs(blob, `Planta_${titleData.owner.replace(/\s+/g, '_')}.json`);
};

// Adicionar botão na toolbar (linhas 676-702)
<button onClick={handleExportJSON} className="...">
  <FileCode className="w-4 h-4" /> Exportar JSON
</button>
```

#### 3. Modificar Cálculo de Azimute

Localização: `src/utils/geo.ts` (linhas 63-80)

```typescript
export function calculateAzimuthAndDistance(p1: Point, p2: Point) {
  const deltaE = p2.e - p1.e;
  const deltaN = p2.n - p1.n;

  // Modificar aqui para cálculo customizado
  const distance = Math.sqrt(deltaE * deltaE + deltaN * deltaN);

  let azimuthRad = Math.atan2(deltaE, deltaN);
  if (azimuthRad < 0) azimuthRad += 2 * Math.PI;
  const azimuthDeg = azimuthRad * (180 / Math.PI);

  return {
    distance,
    azimuth: azimuthDeg,
    azimuthString: formatAzimuth(azimuthDeg)
  };
}
```

#### 4. Adicionar Suporte a Novo Formato de Arquivo

**Exemplo: GeoJSON**

```typescript
// Em src/utils/parser.ts
export async function parseGeoJSON(jsonText: string): Promise<Point[]> {
  const geojson = JSON.parse(jsonText);
  const points: Point[] = [];

  const coordinates = geojson.features[0].geometry.coordinates[0];

  coordinates.forEach((coord: number[], index: number) => {
    const [lng, lat] = coord;
    const { n, e, zone, hemisphere } = convertWGS84toUTM(lat, lng);
    points.push({
      id: `V${(index + 1).toString().padStart(2, '0')}`,
      n, e, lat, lng
    });
  });

  return points;
}
```

```typescript
// Em App.tsx, atualizar handleDataLoaded
if (type === 'geojson') {
  points = await parseGeoJSON(data);
}
```

---

## Resolução de Problemas

### Problemas Comuns

#### ❌ "Erro ao processar dados"

**Causas Possíveis**:
1. Delimitador errado (vírgula em vez de ponto-e-vírgula)
2. Nomes de colunas não reconhecidos
3. Separador decimal incorreto
4. Menos de 3 pontos

**Soluções**:
```
✓ Verificar formato: ID;NORTE;ESTE
✓ Aceita variações: Vértice/Vertice, Norte/N, Este/E
✓ Decimal: vírgula ou ponto (conversão automática)
✓ Mínimo 3 pontos para formar polígono
```

#### ❌ Polígono não visível

**Causas**:
- Coordenadas em escala errada
- ViewBox com NaN
- Container com tamanho zero

**Debug**:
```javascript
// Em PlantViewer useEffect
console.log('Bounds:', { minE, maxE, minN, maxN });
console.log('Mapped points:', mappedPoints);
console.log('ViewBox:', baseViewBox);
```

#### ❌ Exportação PDF falha

**Soluções**:
1. Usar botão "Imprimir" → Salvar como PDF
2. Reduzir escala em html2canvas:
   ```javascript
   const scale = element.scrollHeight > 3000 ? 1 : 2;
   const canvas = await html2canvas(element, { scale });
   ```

#### ❌ DXF não abre no AutoCAD

**Solução**: Adicionar seções HEADER e TABLES
```javascript
let dxf = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n`;
dxf += `0\nSECTION\n2\nENTITIES\n`;
// ... entidades
dxf += `0\nENDSEC\n0\nEOF\n`;
```

#### ❌ Pan/Zoom não funciona

**Verificar**:
1. Modo correto selecionado (ícone de mão)
2. Eventos de mouse não bloqueados
3. Cálculo de ratioX/ratioY correto

**Debug**:
```javascript
console.log('Mode:', mode, 'Dragging:', isDragging);
console.log('Pan:', pan, 'Zoom:', zoom);
```

### Performance

#### Problema: Lag ao mover/zoom

**Otimizações**:

1. **Memoização**:
```tsx
const segments = useMemo(() =>
  data.segments.map(seg => ({ ...seg, midX, midY, angle })),
  [data.segments]
);
```

2. **React.memo** para sub-componentes:
```tsx
const MemoizedSegments = React.memo(({ segments }) => (
  <>
    {segments.map((seg, i) => (
      <SegmentLabel key={i} segment={seg} />
    ))}
  </>
));
```

3. **Indicador de carregamento**:
```tsx
const [exporting, setExporting] = useState(false);

const handleExportPDF = async () => {
  setExporting(true);
  try {
    // ... lógica de exportação
  } finally {
    setExporting(false);
  }
};

// No botão
<button disabled={exporting}>
  {exporting ? 'Gerando...' : 'Exportar PDF'}
</button>
```

### Compatibilidade de Navegadores

**Requisitos Mínimos**:
- Chrome 90+
- Firefox 88+
- Safari 14.1+
- Edge 90+

**Recursos Necessários**:
- ES2022
- SVG rendering
- FileReader API
- ResizeObserver
- Optional chaining (`?.`)

---

## Referências Técnicas

### Fórmulas Geoespaciais

#### Zona UTM
```
zona = floor((longitude + 180) / 6) + 1
```

Para Brasil: zonas 18-25 (hemisfério Sul)

#### Meridiano Central
```
MC = (zona × 6) - 183
```

Exemplo: Zona 24 → MC = -39° WGr

#### Conversão WGS84 → UTM (SIRGAS 2000)
```javascript
const utmProj = `+proj=utm +zone=${zone} +south
                 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0
                 +units=m +no_defs`;
const wgs84Proj = '+proj=longlat +datum=WGS84 +no_defs';
const [e, n] = proj4(wgs84Proj, utmProj, [lng, lat]);
```

### Dimensões de Papel

| Formato | Largura (mm) | Altura (mm) |
|---------|--------------|-------------|
| A4 | 297 | 210 |
| A3 | 420 | 297 |
| A2 | 594 | 420 |
| A1 | 841 | 594 |
| A0 | 1189 | 841 |

*Orientação: Paisagem (landscape)*

### Estrutura DXF Mínima

```
0           ← Código de grupo (início de entidade)
SECTION     ← Tipo de seção
2           ← Nome da seção
ENTITIES    ← Seção de entidades
0           ← Início de entidade
LINE        ← Tipo de entidade
8           ← Layer
Poligono    ← Nome do layer
10          ← X inicial
575577.86   ← Valor X
20          ← Y inicial
8502731.52  ← Valor Y
30          ← Z inicial
0.0         ← Valor Z
11          ← X final
...
0           ← Fim de seção
ENDSEC
0           ← Fim de arquivo
EOF
```

### Comandos Git Úteis

```bash
# Inicializar repositório (se ainda não é git)
git init

# Status
git status

# Adicionar arquivos
git add .

# Commit
git commit -m "Descrição das mudanças"

# Ver histórico
git log --oneline

# Criar branch
git checkout -b nome-da-branch

# Merge
git checkout main
git merge nome-da-branch
```

---

## Deployment

### Build de Produção

```bash
npm run build
```

Gera pasta `dist/` com:
- `index.html`
- `assets/*.js` (minificado)
- `assets/*.css` (Tailwind otimizado)

### Opções de Hospedagem

1. **Vercel** (recomendado)
   ```bash
   npm install -g vercel
   vercel
   ```

2. **Netlify**
   - Arrastar pasta `dist/` no dashboard
   - Ou conectar repositório Git

3. **GitHub Pages**
   ```bash
   npm run build
   git add dist -f
   git commit -m "Deploy"
   git subtree push --prefix dist origin gh-pages
   ```

4. **Servidor próprio** (nginx)
   ```nginx
   server {
     listen 80;
     server_name seu-dominio.com;
     root /var/www/autoplan/dist;
     index index.html;

     location / {
       try_files $uri $uri/ /index.html;
     }
   }
   ```

### Variáveis de Ambiente

Criar `.env.local` (não commitar):
```bash
GEMINI_API_KEY=sua_chave_aqui
APP_URL=https://seu-dominio.com
```

---

## Limitações Conhecidas

- ❌ Sem backend (totalmente client-side)
- ❌ Sem persistência de dados (apenas sessão)
- ❌ PDF é screenshot (texto não selecionável)
- ❌ Sem sistema de undo/redo
- ❌ GEMINI_API_KEY configurado mas não utilizado

## Oportunidades de Melhoria

- ✨ Integração com cloud storage
- ✨ Colaboração em tempo real
- ✨ Validação de coordenadas com IA (Gemini)
- ✨ Importação de GeoJSON, Shapefile
- ✨ Sistema de templates para carimbos
- ✨ Ferramentas de medição (distância, ângulo)
- ✨ Gerenciamento de camadas
- ✨ Preview de impressão com quebras de página

---

## Contatos e Suporte

### Documentação Adicional

Arquivos na pasta `memory/`:
- `MEMORY.md` - Visão geral
- `architecture.md` - Arquitetura técnica detalhada
- `development-guide.md` - Guias práticos de desenvolvimento
- `troubleshooting.md` - Resolução de problemas
- `index.md` - Índice de navegação

### Recursos Externos

- [React Docs](https://react.dev/)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [Vite Guide](https://vitejs.dev/guide/)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [proj4js](http://proj4js.org/)
- [IBGE - SIRGAS 2000](https://www.ibge.gov.br/geociencias/geodesia/sistemas-de-referencia.html)

---

**Documentação gerada em**: 2025-03-17
**Versão da aplicação**: 0.0.0
**Autor da documentação**: Claude Code Analysis
