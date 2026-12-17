# V-Bucks Alerta

Rastreador independente de alertas de missão de Fortnite: Salve o Mundo que oferecem V-Bucks. Não gera, vende ou resgata V-Bucks, não pede credenciais da Epic e não sincroniza sua conta. Recompensas dependem de uma conta Fundadora elegível e das condições do jogo.

## Publicar gratuitamente no GitHub Pages

1. Extraia o ZIP. Crie um repositório **público e vazio**, por exemplo `vbucks-alerta`, no GitHub. A branch deve se chamar `main`.
2. Abra a pasta extraída `vbucks-alerta` no VS Code e abra o terminal. Execute os comandos abaixo (substitua `SEU_USUARIO` pelo seu usuário). Caso o Git solicite identificação, configure seu nome e e-mail antes do commit.

```bash
git init -b main
git add .
git commit -m "Cria V-Bucks Alerta"
git remote add origin https://github.com/SEU_USUARIO/vbucks-alerta.git
git push -u origin main
```

   Se preferir enviar pelo navegador, preserve todos os arquivos e subpastas, inclusive `.github/workflows/atualizar.yml`. Não envie apenas os arquivos HTML/CSS/JS.
3. No repositório: **Settings > Pages > Build and deployment > Source > GitHub Actions**. Não escolha `Deploy from a branch`: o workflow atualiza o JSON e publica o artefato explicitamente.
4. Abra a aba **Actions**, selecione **Atualizar missões e publicar**, clique em **Run workflow** e confirme `main`. Caso o repositório peça autorização para executar Actions, habilite-as. O workflow usa `GITHUB_TOKEN` automático, com permissão de escrita no repositório e no Pages; não é necessário criar um token pessoal. Se regras de proteção impedirem o commit automático, permita a operação ou adapte a estratégia de armazenamento.
5. Após a publicação, encontre o endereço na aba Pages ou no resultado do job. Para um repositório de projeto comum, será semelhante a `https://SEU_USUARIO.github.io/vbucks-alerta/`.

## Como a atualização funciona

A meia-noite UTC equivale às 21h em Brasília (UTC−3). O GitHub Actions tenta consultar às 21h07, 21h17, 21h37, 21h57 e 22h07, além de verificações distribuídas durante a rotação. Horários não são garantidos: os runners podem atrasar, o rastreador pode demorar a publicar e a fonte pode ficar indisponível. A página verifica o JSON publicado a cada 2 minutos enquanto aberta; o botão Atualizar dados relê o JSON, não dispara uma Action.

O Python consulta a página pública de HawkBucks, interpreta os dados e confere o timestamp UTC, a quantidade e a soma de recompensas. Se ela falhar, tenta confirmar apenas o estado de zero alertas no FortniteDB (junto com a data de expiração). Não há endpoint REST de alertas confirmado nesta versão. Este adaptador depende do HTML público de terceiros, respeita robots.txt e não contorna bloqueios; confira os termos e permissões das fontes antes de publicar e substitua por um feed/API autorizado quando disponível. Traduções são auxiliares; o nome original da missão aparece no cartão. O parser pode exigir manutenção se a fonte mudar.

O arquivo `dados/missoes.json` guarda a rotação e os detalhes das missões. `dados/historico.json` mantém uma observação por data UTC. Ambos são versionados no Git para acumular histórico sem banco de dados. O site não confunde falha de atualização com zero: uma rotação expirada aparece como aguardando confirmação. Uma falha do coletor preserva os dados anteriores e gera aviso no log do workflow. Confira a aba Actions se a página não atualizar. A lista real deve sempre ser confirmada no jogo.

A consulta inicial incluída no ZIP é de 17/12/2026 (03:00 UTC) e indicava zero alertas; também foi registrado o total de 50 V-Bucks em uma missão na rotação de 16/12/2026. Esses números são datados, não valores permanentes. O histórico começa com dois registros e cresce conforme as consultas; períodos incompletos são marcados como parciais, e dias sem registro não são tratados como zero.

## Testar localmente

Abra um terminal na pasta do projeto e execute:

```bash
python -m http.server 8000
```

No navegador, acesse `http://localhost:8000`. Não abra o HTML diretamente pelo Explorador de Arquivos, pois a leitura de JSON com `fetch()` pode ser bloqueada em `file://`.

Para executar o coletor localmente (requer acesso à internet):

```bash
python -m venv .venv
```

No PowerShell do Windows:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python atualizar_missoes.py
python -m unittest discover -s tests
```

O JavaScript inclui tema claro/escuro, pesquisa, filtros, ordenação por região, checklist e barra de progresso. O checklist é local ao navegador e reinicia na rotação UTC seguinte. Notificações são opcionais e funcionam apenas enquanto a página está aberta, em navegadores compatíveis que autorizem a permissão; não há serviço de push em segundo plano. O armazenamento local não é compartilhado entre dispositivos.

## Estrutura

```
index.html
style.css
script.js
icone.svg
atualizar_missoes.py
requirements.txt
dados/
  missoes.json
  historico.json
.github/workflows/atualizar.yml
tests/test_parser.py
```

## Fontes

- HawkBucks: https://hawkbucks.com/en/vbucks-missions
- FortniteDB: https://fortnitedb.com/
- Referência do projeto: https://freethevbucks.com/timed-missions/
- GitHub Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- Agendamento: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule

Projeto de fãs, sem vínculo com Epic Games. Fortnite e V-Bucks são marcas da Epic Games.
