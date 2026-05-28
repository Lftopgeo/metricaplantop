# AGENTE: Gerador de Plantas Topográficas Profissionais

Este documento contém a especificação técnica completa para a criação de um sistema de automação de plantas topográficas georreferenciadas, incluindo o desenho técnico, carimbo (selo), quadro de coordenadas e legendas.

---

## 🏗️ Stack Tecnológica Recomendada

- **Frontend:** React 19 + TypeScript.
- **Build Tool:** Vite 6.
- **Styling:** Tailwind CSS 4.x (Design moderno e premium).
- **Cálculos Geoespaciais:** `proj4` (Conversão Datum/Projeção).
- **Manipulação de Arquivos:** `papaparse` (CSV/TXT), `docx` (Word), `jspdf` (PDF), `file-saver`.

---

## 📐 Lógica Matemática e Geoespacial

### 1. Sistema de Coordenadas (UTM / SIRGAS 2000)
- **Conversão:** Transforma Latitude/Longitude (WGS84) para Norte/Este (UTM) usando Proj4.
- **Zona UTM:** Calculada automaticamente baseada na longitude: `floor((lng + 180) / 6) + 1`.
- **Meridiano Central:** `(zona * 6) - 183`.

### 2. Cálculos Geométricos (Planimetria)
- **Distância:** $\sqrt{(N2-N1)^2 + (E2-E1)^2}$
- **Azimute:** `atan2(deltaE, deltaN)` convertido para graus e formatado em `DD°MM'SS"`.
- **Área (Shoelace Formula):** $\frac{1}{2} |\sum (E_i \cdot N_{i+1} - E_{i+1} \cdot N_i)|$
- **Perímetro:** Soma das distâncias de todos os segmentos.

---

## 🎨 Componentes da Planta (Layout de Engenharia)

### 1. O Visualizador (Canvas SVG)
- **Mapeamento:** O SVG usa coordenadas invertidas no eixo Y. 
  - `svgX = E - minE + padding`
  - `svgY = maxN - N + padding`
- **Interatividade:** Implementar Pan (arrastar tela), Zoom (scroll) e Drag-and-Drop para rótulos de texto.
- **Grade (Grid):** Linhas de cruzetas em intervalos redondos (ex: a cada 10, 50 ou 100m) com coordenadas escritas nas bordas.

### 2. Quadro de Coordenadas e Confrontações (Tabela)
- **Colunas:** Vértice | Azimute | Distância (m) | Norte (m) | Este (m) | Confrontante.
- **Estilo:** Bordas duplas no cabeçalho e linhas zebradas (fundo alternado).

### 3. Legenda Técnica
- **Simbolismo:**
  - **Polígono:** Linha contínua com preenchimento semitransparente (ex: `indigo-500/20`).
  - **Vértices:** Círculos vermelhos com o ID (ex: V01, M01).
  - **Cotas:** Azimute e Distância escritos paralelamente a cada linha do polígono.

### 4. Carimbo / Selo (Padrão ABNT/CAD)
- **Campos Obrigatórios:**
  - **Proprietário:** Nome completo e CPF/CNPJ.
  - **Imóvel:** Nome da área, Município, UF, Matrícula e CNS.
  - **Dados Técnicos:** Área (m² e ha), Perímetro, Sistema de Coordenadas, Datum.
  - **Responsável:** Nome do Engenheiro, Registro CREA/CAU, Número da ART/TRT.
  - **Projeto:** Escala, Data, Formato da Folha (A0 a A4), Nome do Arquivo.

---

## 💾 Fluxos de Exportação

1. **Planta (PDF):** Captura do container SVG/HTML via `html2canvas` e inserção em um PDF `jsPDF` no formato da folha escolhida.
2. **Desenho (DXF):** Geração de arquivo vetorial texto puro com as seções `ENTITIES` contendo `LINE`, `POINT` e `TEXT`.
3. **Memorial Descritivo (DOCX):** Geração de texto narrativo: *"Inicia-se a descrição no vértice V01... segue com azimute X e distância Y até o vértice V02..."*.

---

## 📝 Exemplo de Prompt para Implementação

> "Aja como um engenheiro de software especialista em Geoprocessamento. Crie um componente React chamado `PlantViewer` que renderize um SVG técnico. O SVG deve representar um polígono de coordenadas UTM. Adicione uma grade (grid) de 50 em 50 metros. No canto direito, desenhe um selo de engenharia (carimbo) contendo as informações do proprietário e dados técnicos da área calculada automaticamente."

---

*Documento gerado para servir de base para AGENTES de IA na criação de sistemas topo-geodésicos.*
