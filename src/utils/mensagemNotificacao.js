// Mensagem do WhatsApp que acompanha o PDF da notificação extrajudicial (Yago, 29/12/2026).
// Sem link (o PDF vai anexado à mão) e sem emoji (chegava quebrado no WhatsApp do computador).
// Cada cliente recebe um texto diferente: mensagem igual para vários números faz o WhatsApp bloquear.

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');

/** "51.432.705 STELLA AGUIAR" → "Stella Aguiar" */
export function nomeLimpo(nome) {
  const minusculas = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  const t = String(nome || '').replace(/\b\d[\d.\-/ ]{5,}\d\b/g, ' ').replace(/\s+/g, ' ').trim();
  return (t || String(nome || '')).toLowerCase().split(' ').map((p, i) => (i && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ').replace(/\b(Ltda|Me|Epp|Eireli)\b/g, (s) => s.toUpperCase());
}

const SAUDACAO = [
  (o, n) => `${o}, *${n}*.`,
  (o, n) => `*${n}*, ${o.toLowerCase()}.`,
  (o, n) => `${o}. Mensagem para o responsável por *${n}*.`,
  (o, n) => `Prezado(a) *${n}*, ${o.toLowerCase()}.`,
];

const DEBITO = [
  (v) => `Segue em anexo a *notificação extrajudicial* referente aos seus boletos vencidos com a Crosby, no total de *${v}*.`,
  (v) => `Estamos encaminhando a *notificação extrajudicial* do seu débito em aberto com a Crosby. O valor vencido hoje é de *${v}*.`,
  (v) => `Consta em aberto com a Crosby o valor de *${v}* em boletos vencidos. Por isso, enviamos em anexo a *notificação extrajudicial*.`,
  (v) => `O documento em anexo é uma *notificação extrajudicial* da Crosby, sobre o débito vencido de *${v}*.`,
  (v) => `Como não houve pagamento dos boletos vencidos, que somam *${v}*, a Crosby formaliza a cobrança pela *notificação extrajudicial* em anexo.`,
  (v) => `Sobre a pendência de *${v}* com a Crosby: o caso passou para a fase de *notificação extrajudicial*, e o documento segue em anexo.`,
  (v) => `Enviamos a *notificação extrajudicial* da Crosby, com o demonstrativo dos boletos vencidos. O total é de *${v}*.`,
];
const RENEGOCIACAO = [
  (v) => `Segue em anexo a *notificação extrajudicial* pelo *não cumprimento da renegociação* feita com a Crosby. As parcelas vencidas somam *${v}*.`,
  (v) => `A renegociação feita com a Crosby *não está sendo cumprida*: há *${v}* em parcelas vencidas. Enviamos em anexo a *notificação extrajudicial*.`,
  (v) => `O documento em anexo é uma *notificação extrajudicial* sobre o seu acordo com a Crosby, que está com *${v}* em *parcelas vencidas e não pagas*.`,
  (v) => `Como as parcelas da sua renegociação com a Crosby não foram pagas, e já somam *${v}*, formalizamos a cobrança pela *notificação extrajudicial* em anexo.`,
  (v) => `Sobre o acordo firmado com a Crosby: as parcelas vencidas chegam a *${v}*. Pelo *descumprimento da renegociação*, segue em anexo a *notificação extrajudicial*.`,
];

const PRAZO = [
  'O prazo para pagamento é de *72 horas*, a contar do recebimento. Depois disso, serão adotadas as medidas judiciais cabíveis.',
  'Pedimos a regularização em até *72 horas*. Sem o pagamento, o caso segue para as medidas judiciais.',
  'A partir do recebimento, são *72 horas* para quitar. Passado o prazo, a cobrança poderá seguir pela via judicial.',
  'O pagamento deve ser feito em *72 horas*, para evitar a cobrança judicial.',
  'Fica concedido o prazo de *72 horas* para a quitação, sob pena das medidas judiciais previstas na notificação.',
];
const PRAZO_RENEG = [
  'O prazo para pagar as parcelas vencidas é de *72 horas*. Sem o pagamento, a *renegociação será cancelada* e o débito será cobrado por inteiro.',
  'Pedimos o pagamento das parcelas vencidas em até *72 horas*. Depois disso, o *acordo será cancelado* e a cobrança passa a ser do saldo total.',
  'São *72 horas*, a partir do recebimento, para colocar as parcelas em dia. Passado o prazo, *cancelamos a renegociação* e cobramos o débito integral.',
];

// Sem número de telefone no fim: o cliente responde SIM na própria conversa (Yago, 29/12/2026)
const FECHO = [
  'Leia o documento com atenção.\n\nPara negociar ainda de forma amigável, digite *SIM* abaixo.',
  'Pedimos que leia o documento com atenção.\n\nSe quiser negociar de forma amigável, responda *SIM* aqui.',
  'Confira o documento em anexo.\n\nAinda dá para negociar de forma amigável: digite *SIM* abaixo.',
  'Leia com atenção o documento enviado.\n\nPara resolver de forma amigável, é só responder *SIM*.',
  'Se já pagou, nos envie o comprovante.\n\nPara negociar ainda de forma amigável, digite *SIM* aqui na conversa.',
  'É importante ler o documento completo.\n\nQuer negociar de forma amigável? Digite *SIM* abaixo.',
];

/** O texto muda conforme o número da notificação: vizinhos na fila não repetem nenhuma parte. */
export function mensagemNotificacao(n, { renegociacao = false, agora = new Date() } = {}) {
  const i = Number(n.id) || 0;
  const h = agora.getHours();
  const ola = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const pega = (l) => l[i % l.length];
  return [
    pega(SAUDACAO)(ola, nomeLimpo(n.nome)),
    pega(renegociacao ? RENEGOCIACAO : DEBITO)(brl(n.valor)),
    pega(renegociacao ? PRAZO_RENEG : PRAZO),
    pega(FECHO),
  ].join('\n\n');
}

export const nomeDoPdf = (n) => `Notificacao Extrajudicial - ${nomeLimpo(n.nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w ]/g, '').trim()} - ${n.code}.pdf`;
