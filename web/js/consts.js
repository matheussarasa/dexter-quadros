// Constantes compartilhadas (perfis iniciais, paletas, tipos de atividade).

export const DEFAULT_PROFILES = [
  { id: 'matheus', name: 'Matheus', full_name: null, role: 'Sócio Gestor', area: 'Gestão, produto, ideia e vibecoding', color: '#302D7D', initials: 'MS', pos: 1, trello_id: null },
  { id: 'vinicius', name: 'Vinícius', full_name: null, role: 'Sócio', area: 'Comercial e decisões de sócio', color: '#0D1F45', initials: 'VS', pos: 2, trello_id: null },
  { id: 'gregor', name: 'Gregor', full_name: null, role: 'Sócio', area: 'Comercial e decisões de sócio', color: '#4B5A75', initials: 'GF', pos: 3, trello_id: null },
  { id: 'lucas', name: 'Lucas', full_name: null, role: 'Desenvolvedor', area: 'Desenvolvimento e manutenção dos sistemas', color: '#4DC1EE', initials: 'LS', pos: 4, trello_id: null },
];

export const ROLES = ['Sócio Gestor', 'Sócio', 'Desenvolvedor'];

// Cor do projeto (quadradinho no menu, faixa do cabecalho). Chave gravada em boards.color.
export const BOARD_COLORS = {
  azul: '#302D7D', marinho: '#0D1F45', ciano: '#4DC1EE', ardosia: '#4B5A75',
  verde: '#2E9E6B', amarelo: '#E5B53A', laranja: '#E07B39', vermelho: '#D64545', roxo: '#7B5CC4', rosa: '#D9619C',
};
// Fundo do Trello -> cor do projeto
export const TRELLO_BG = { blue: 'azul', sky: 'ciano', green: 'verde', lime: 'verde', orange: 'laranja', red: 'vermelho', purple: 'roxo', pink: 'rosa', grey: 'ardosia', yellow: 'amarelo' };

// Cores de etiqueta: mesmas chaves do Trello (green, green_dark, green_light...). Tons ajustados a marca.
const BASE = {
  green: '#2E9E6B', yellow: '#E5B53A', orange: '#E07B39', red: '#D64545', purple: '#7B5CC4',
  blue: '#302D7D', sky: '#4DC1EE', lime: '#8BBF3F', pink: '#D9619C', black: '#0D1F45',
};
const NAMES = { green: 'Verde', yellow: 'Amarelo', orange: 'Laranja', red: 'Vermelho', purple: 'Roxo', blue: 'Azul', sky: 'Ciano', lime: 'Lima', pink: 'Rosa', black: 'Marinho' };
function mix(hex, other, t) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(other.slice(1), 16);
  const ch = (x, s) => (x >> s) & 255;
  const m = s => Math.round(ch(a, s) * (1 - t) + ch(b, s) * t);
  return '#' + ((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1);
}
export const LABEL_COLORS = {};
for (const [k, v] of Object.entries(BASE)) {
  LABEL_COLORS[k + '_light'] = { hex: mix(v, '#FFFFFF', 0.55), name: NAMES[k] + ' claro', dark: true };
  LABEL_COLORS[k] = { hex: v, name: NAMES[k], dark: k === 'yellow' || k === 'sky' || k === 'lime' };
  LABEL_COLORS[k + '_dark'] = { hex: mix(v, '#0D1F45', 0.35), name: NAMES[k] + ' escuro', dark: false };
}
// dark:true = texto Marinho por cima; false = texto branco
export function labelStyle(color) {
  const c = LABEL_COLORS[color];
  if (!c) return 'background:#E2E8F0;color:#4B5A75';
  return `background:${c.hex};color:${c.dark ? '#0D1F45' : '#FFFFFF'}`;
}
export function textOn(hex) {
  const n = parseInt((hex || '#302D7D').slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.62 ? '#0D1F45' : '#FFFFFF';
}

// Tipos de atividade (activity.type) e o que vai em activity.data.
// Todo data leva card_title quando ha cartao, para o historico sobreviver a exclusao.
export const ACT = {
  'board.create': 'criou o projeto', 'board.rename': 'renomeou o projeto', 'board.archive': 'arquivou o projeto', 'board.restore': 'restaurou o projeto',
  'list.create': 'criou a lista', 'list.rename': 'renomeou a lista', 'list.archive': 'arquivou a lista', 'list.restore': 'restaurou a lista', 'list.move': 'moveu a lista',
  'card.create': 'criou', 'card.move': 'moveu', 'card.move_board': 'moveu para outro projeto', 'card.rename': 'renomeou', 'card.archive': 'arquivou', 'card.restore': 'restaurou', 'card.delete': 'excluiu', 'card.copy': 'copiou',
  'card.due': 'mudou a entrega de', 'card.due_done': 'marcou a entrega de', 'card.start': 'mudou o início de',
  'card.member_add': 'adicionou membro em', 'card.member_remove': 'removeu membro de',
  'card.label_add': 'pôs etiqueta em', 'card.label_remove': 'tirou etiqueta de', 'card.desc': 'editou a descrição de',
  'checklist.add': 'adicionou checklist em', 'checklist.remove': 'removeu checklist de', 'item.check': 'marcou item em',
  'comment.add': 'comentou em', 'attachment.add': 'anexou em', 'field.set': 'preencheu campo em', 'automation.run': 'automação rodou em',
};

// Lista de concluidos: marcada a mao (lists.is_done) ou, sem marcacao, pelo nome (Feito, Concluido, Entregue...).
export const DONE_RE = /^(feito|feitos|conclu|done|entregue|finalizad)/i;
export const isDoneListRow = l => !!l && (l.is_done === true || (l.is_done == null && DONE_RE.test((l.name || '').trim())));

// Lista do que esta sendo feito agora, pelo nome; e lista so informativa ("Situação"), que nao e tarefa e nao entra em contagem.
export const DOING_RE = /^(em andamento|fazendo|em execu|em curso|em progresso|em desenvolvimento|em teste|doing|in progress)/i;
export const INFO_RE = /^situa[cç]/i;
