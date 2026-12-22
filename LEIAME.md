# Dexter Quadros

O Trello da Dexter, com código próprio e na marca: todos os projetos num menu só, quatro perfis e a visão de quem faz o quê. Roda na internet, e quem tem o link abre e mexe.

- **Endereço:** https://matheussarasa.github.io/dexter-quadros/ (`Abrir Dexter Quadros.bat`)
- **Banco:** Supabase, organização Dexter Tech, projeto `dexter-quadros` (São Paulo), na conta do Matheus (login com GitHub). Conexão em `web/config.js`; a chave anon é pública por natureza. Senha do banco e chaves no `.env` (fora do git).
- **Código:** `web/` é o site estático. Usa Preact + htm sem build e não precisa instalar nada para rodar.

## Perfis
Matheus (Sócio Gestor), Vinícius (Sócio), Gregor (Sócio), Lucas (Desenvolvedor). Na entrada, cada um escolhe quem é, e o navegador guarda a escolha. Todos mexem em tudo. A única exceção é excluir projeto de vez, que é só do Sócio Gestor; os outros arquivam. As responsabilidades de cada um ficam na página Equipe e são editáveis.

## O que tem (equivalente ao Trello Premium)
- **Quadro:** listas e cartões com arrastar, limite de cartões por lista, cor de lista, recolher lista, ordenar, mover e copiar lista, arquivar tudo, modelos de cartão e envelhecimento de cartão.
- **Cartão:**
  - descrição em markdown, etiquetas, membros, início e entrega com lembrete e concluído;
  - checklists com responsável e prazo por item, item que vira cartão;
  - anexos (arquivo até 50 MB ou link), capa (cor ou imagem) e campos personalizados (texto, número, data, caixa, lista);
  - comentários com @menção e reação, atividade;
  - seguir, mover, copiar, link do cartão, arquivar e excluir.
- **Visões:** Quadro, Tabela, Agenda, Linha do tempo e Painel. Também existem Agenda geral e Tabela geral, com todos os projetos.
- **Entregas:** página dos sócios (abre na equipe toda). Mostra o que está nas mãos de cada um agora (lista Em andamento), a conta de tarefas por projeto (fazendo, a fazer, atrasadas, sem responsável, entregues) e quem concluiu o quê por período, com gráficos e planilha. Clicar na pessoa ou no projeto filtra tudo. Cartão da lista Situação é informativo e não entra na conta; cartão com dois responsáveis conta para os dois. Concluído = entrega marcada ou cartão na lista de concluídos (Feito, Concluído; dá para marcar outra lista pelo menu da lista). O cartão guarda quando e quem concluiu. Histórico antigo preenchido com `node importar/preencher-conclusoes.mjs`.
- **Navegação e equipe:** filtro (palavra, membro, etiqueta, entrega), busca geral (Ctrl+K), notificações, Meus cartões, Equipe (quem faz o quê, com a matriz projeto x pessoa) e Arquivados.
- **Automação:** regras, botões de cartão e de projeto, agendados e comandos por data de entrega.
- **Projetos:** copiar projeto, modelos e exportar em JSON ou CSV. Para importar outro quadro do Trello: Criar, Projeto, Importar do Trello, usando o JSON exportado no Trello.

## Como roda e publica
- Testar neste PC sem mexer no banco: abrir com `?local` no fim do endereço (ex.: `http://localhost:8790/web/?local`), que roda em modo local só no navegador com os quadros de `web/dados-locais.json`.
- Publicar mudança: `bash publicar.sh "mensagem"`. Faz o commit, envia a pasta `web/` para o ramo `gh-pages` e o GitHub Pages atualiza em cerca de 1 minuto.
- Banco novo ou recriado: rodar `supabase/schema.sql` no SQL Editor do Supabase. Para importar de novo do Trello: `node importar/importar.mjs --supabase --arquivo importar/trello-sem-sopro.json` (o SOPRO fica de fora, pedido do Matheus), com `SUPABASE_URL` e `SUPABASE_KEY` em `.env` (fora do git). Reimportar sobrescreve o que foi editado no app nesses cartões.
- O plano gratuito do Supabase pausa o banco depois de 7 dias sem uso. O workflow `manter-acordado` dá um ping a cada 2 dias.

## Testes
`testes/smoke.js` (quadro e cartão), `testes/menus.js`, `testes/visoes.js` (prints de todas as visões), `testes/vista.html` (uma visão isolada) e `testes/automacao.html` rodam em modo local. `testes/tempo-real.js` usa o banco de verdade com dois navegadores (cria e apaga um projeto de teste). Rodar com o servidor local na porta 8780: `python -m http.server 8780`.

## O que falta / ideias
- Login com senha por perfil, se um dia o link precisar ficar fechado (hoje quem tem o link entra).
- Visão Mapa do Trello: não fiz (ninguém usa endereço nos cartões).
- Notificação por e-mail ou push (hoje é o sino dentro do app).
