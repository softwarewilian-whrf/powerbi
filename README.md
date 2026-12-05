# Dashboard de Análise Comercial

Dashboard estático para GitHub Pages, com dados lidos de uma planilha Google Sheets por meio de Google Apps Script.

## Estrutura
- `index.html`: estrutura da aplicação.
- `styles.css`: identidade visual híbrida (menu escuro, conteúdo claro).
- `app.js`: filtros, KPIs, gráficos e atualização automática a cada 60 segundos.
- `Code.gs`: API de leitura do Google Sheets.

## 1. Publicar a API do Google Sheets
1. Abra https://script.google.com/ e crie um novo projeto.
2. Substitua o conteúdo do editor pelo arquivo `Code.gs`.
3. Confirme o ID da planilha em `SPREADSHEET_ID`.
4. Se necessário, preencha `SHEET_NAME` com o nome exato da guia. Vazio significa primeira guia.
5. Clique em **Implantar > Nova implantação**.
6. Selecione **Aplicativo da Web**.
7. Executar como: **Eu**.
8. Quem pode acessar: **Qualquer pessoa**.
9. Autorize o acesso e copie a URL terminada em `/exec`.

> A implantação pública permite que qualquer pessoa com a URL consulte os dados fornecidos pela API. Não use esta configuração para planilhas com informações confidenciais.

## 2. Configurar o site
1. Abra `app.js`.
2. Substitua `COLE_A_URL_DA_IMPLANTACAO_DO_APPS_SCRIPT_AQUI` em `CONFIG.API_URL` pela URL `/exec` copiada.
3. Salve os arquivos.

## 3. Publicar no GitHub Pages
1. Crie um repositório no GitHub, por exemplo `dashboard-comercial`.
2. Envie `index.html`, `styles.css` e `app.js` para a raiz do repositório. O `Code.gs` pode ficar no repositório como referência, mas não é executado pelo GitHub Pages.
3. No repositório, abra **Settings > Pages**.
4. Em Build and deployment, escolha **Deploy from a branch**.
5. Selecione `main` e `/ (root)` e salve.
6. Aguarde a publicação. O endereço será semelhante a `https://SEU-USUARIO.github.io/dashboard-comercial/`.

## Observações técnicas
- A atualização automática consulta a API a cada 60 segundos, sem recarregar a página.
- O intervalo pode ser alterado em `CONFIG.REFRESH_MS` no `app.js` (valor em milissegundos).
- Os gráficos usam Chart.js via CDN.
- A planilha deve ter os títulos das colunas na primeira linha.
- Os campos numéricos podem estar formatados como moeda ou percentual; o painel normaliza valores em formato brasileiro.
- O ranking individual de vendedores não foi incluído porque o esquema informado não apresenta uma coluna de nome e valor de venda por vendedor.
- A primeira versão usa somas das linhas filtradas para os indicadores. Se a planilha repetir valores acumulados em cada linha, os KPIs acumulados deverão ser ajustados para usar o último registro do período, evitando dupla contagem.
