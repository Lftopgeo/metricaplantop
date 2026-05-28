# AutoPlan - Gerador de Plantas Topográficas

## Comandos Principais
- Iniciar o servidor de desenvolvimento: `npm run dev` (roda na porta padrão do Vite, geralmente 5173)
- Instalar dependências: `npm install`
- Fazer build para produção: `npm run build`
- Pré-visualizar o build localmente: `npm run preview`

## Stack Tecnológica
- **Frontend/Core**: React 19, TypeScript, Vite
- **Estilização**: Tailwind CSS, Vanilla CSS
- **Ícones**: Lucide React
- **Integração Geoespacial**: Proj4 (para conversão UTM/WGS84), Mapbox GL JS (para visualização de satélite)
- **Geração e Exportação**: jsPDF & html2canvas (PDFs), docx (Memoriais Descritivos), código próprio em utils/geo.ts (DXF)
- **Armazenamento**: LocalStorage para estado do projeto e persistência de dados.

## Padrões de Código e Arquitetura

### Estrutura de Arquivos
- `/src/components/`: Componentes visuais do React.
  - `PlantViewer.tsx`: O coração do aplicativo, lidando com a renderização principal do SVG da planta, manipulação do selo, cálculo da área por UTM e lógica da interface do usuário (Toolbar, Zoom, Pan).
  - `Sidebar.tsx`: Painel lateral esquerdo para carregar arquivos (TXT, KML), inserir inputs manuais, selecionar camadas visíveis e histórico de versão (revisões locais).
  - `ProjectSetup.tsx`: Tela inicial ou modal de configuração para carregar dados não carregados.
- `/src/utils/`: Lógica central, parsers e serviços que não são componentes UI.
  - `geo.ts`: Core matemático para geodésia e topografia. Trabalha com conversões de coordenadas UTM, azimetres GMS, distâncias, malha/grid profissional e conversão DXF.
  - `parser.ts`: Funções para interpretar `.txt`, `.csv` e `.kml` contendo os pontos do poligonal.
  - `storage.ts`: Funções de persistência no LocalStorage (auto-save e auto-revision do projeto).

### Dependências Críticas (God Nodes)
- **`geo.ts`** é o nó mais crítico — importado por App.tsx, Sidebar.tsx, PlantViewer.tsx, storage.ts e parser.ts. Qualquer mudança aqui tem impacto em todo o projeto.
- **`storage.ts`** é consumido por App.tsx, Sidebar.tsx, ProjectSetup.tsx e PlantViewer.tsx.
- **`App.tsx`** é o orquestrador com 9 imports e 8 handlers de estado centralizados.

### Problemas Arquiteturais Conhecidos
- **Vazamento de responsabilidade**: `PlantViewer.tsx` importa `storage.ts` diretamente — lógica de persistência vazou para dentro do componente de renderização. Idealmente, save/load deveria ficar só em App.tsx.
- **Duplicação entre ProjectSetup e Sidebar**: Os handlers `handleFileUpload`, `handleAddPoint`, `handlePointChange`, `handleRemovePoint` e `handleManualSubmit` são idênticos nos dois componentes. Candidatos a extração em hook ou componente compartilhado.

### Fluxo Principal de Dados
```
Arquivo (TXT/KML)
  → parser.ts [parseTextData / parseKMLData]
  → geo.ts [processPoints → calculateAzimuthAndDistance → calculateArea]
  → App.tsx [setPlantData]
  → PlantViewer.tsx [updateViewBox → renderSVG]
  → Export [PDF / DXF / DOCX]
```

### Regras de Estilo e Diretrizes
1. **Tipagem e TypeScript**: Use TypeScript rigoroso. Sempre defina as Props das interfaces de componentes e das utilidades.
2. **Uso de Flex/Grid no Tailwind**: Dê preferência a `flex` ou `grid` via Tailwind para posicionamento das UIs (Sidebars, Menus), no caso do SVG de desenho usar matemática absoluta em React.
3. **Padrão em Planta (Tamanho e Escala)**: A "área de impressão" (PlantViewer) usa CSS baseado em `mm` (milímetros) equivalentes aos papéis A4, A3, A2, A1 e A0 usando lógicas responsivas por "aspect ratio".
4. **Funcionalidades Topográficas**: Cálculos de perímetro, formatação correta de área (PT-BR: `m²`) e Norte verdadeiro (N/E) devem seguir a rigorosidade matemática de coordenadas do sistema SIRGAS2000 no utilitário `geo.ts`.
5. **Componentização Limitada no Render do SVG**: No `PlantViewer.tsx`, a maioria da planta é mapeada e renderizada via nós literais SVG (`<svg>`, `<polygon>`, `<circle>`, `<text>`) ao invés de micro-componentes, pois precisam compartilhar instâncias de eventos (Zoom, Pan, Drag) e state. Cuidado com o balanceamento de Tags!
6. **Alertas e Tratamento de Erros**: Qualquer falha de parsing de arquivo topográfico (sem 3 pontos mínimo, etc.) deve gerar um throw error gerenciável que será renderizado pela caixa de notificação no componente final.
