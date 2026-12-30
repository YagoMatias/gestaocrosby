// PDF da notificação extrajudicial: o mesmo texto e papel timbrado da Recuperação de Crédito,
// com o demonstrativo dos boletos vencidos em anexo (Yago, 29/12/2026).
import jsPDF from 'jspdf';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
export const WHATSAPP_ACORDO = '71 99100-3428';

export function documentoBonito(v) {
  const n = String(v || '').replace(/\D/g, '');
  if (n.length === 14) return { tipo: 'CNPJ', n: n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') };
  if (n.length === 11) return { tipo: 'CPF', n: n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') };
  return { tipo: 'CNPJ', n: v || '—' };
}

async function imagem(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Não consegui carregar o papel timbrado da notificação');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * dados = { razao, cpfCnpj, endereco, titulos: [{ fatura, parcela, vencimento, dias, valor }], valor, acordo?: { data, parcelas, saldo } }
 * renegociacao = a carta é pelo não cumprimento da renegociação, que será cancelada (Yago, 29/12/2026)
 */
export async function gerarPdfNotificacao(dados, { renegociacao = false } = {}) {
  const [fundoPaginaImg, assinaturaImg] = await Promise.all([imagem('/tanaka-cabecalho.png.png'), imagem('/tanaka-assinatura.png.jpg')]);
  const hoje = new Date();
  const docu = documentoBonito(dados.cpfCnpj);
  const faturas = [...new Set(dados.titulos.map((t) => t.fatura))];
  const d = {
    razao_social: dados.razao,
    tipoDoc: docu.tipo,
    cnpj: docu.n,
    endereco: dados.endereco,
    valor: brl(dados.valor),
    descricao_origem: `faturas nº ${faturas.join(', ')}`,
    dia: hoje.getDate(),
    mes: MESES[hoje.getMonth()],
    ano: hoje.getFullYear(),
    whatsapp: WHATSAPP_ACORDO,
  };

  const gerarConteudoPDF = (fs) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const mL = 25;
    const cW = pageW - mL - 25;
    const lh = fs * 0.5; // line height proporcional
    const bottomLimit = pageH - 35; // espaço do rodapé
    let y = 0;

    // Helper: renderizar parágrafo com **negrito** e justificado
    const renderParagraph = (text, indentFirst = true) => {
      doc.setFontSize(fs);
      const firstIndent = indentFirst ? 15 : 0;
      const parts = text.split(/(\*\*.*?\*\*)/);
      const segments = parts
        .filter((p) => p)
        .map((p) => {
          if (p.startsWith('**') && p.endsWith('**'))
            return { text: p.slice(2, -2), bold: true };
          return { text: p, bold: false };
        });
      const words = [];
      for (const seg of segments) {
        for (const w of seg.text.split(/\s+/).filter(Boolean)) {
          words.push({ text: w, bold: seg.bold });
        }
      }
      const lines = [];
      let curLine = [],
        curW = 0,
        isFirst = true;
      for (const word of words) {
        doc.setFont('times', word.bold ? 'bold' : 'normal');
        const ww = doc.getTextWidth(word.text);
        const sp = curLine.length > 0 ? doc.getTextWidth(' ') : 0;
        const maxW = isFirst ? cW - firstIndent : cW;
        if (curW + sp + ww > maxW && curLine.length > 0) {
          lines.push({ words: curLine, width: curW, indented: isFirst });
          curLine = [word];
          curW = ww;
          isFirst = false;
        } else {
          curW += sp + ww;
          curLine.push(word);
        }
      }
      if (curLine.length > 0)
        lines.push({
          words: curLine,
          width: curW,
          indented: isFirst,
          isLast: true,
        });
      for (const line of lines) {
        if (y > bottomLimit) {
          doc.addPage();
          y = 30;
        }
        const lx = mL + (line.indented ? firstIndent : 0);
        const lmw = line.indented ? cW - firstIndent : cW;
        const extra =
          !line.isLast && line.words.length > 1
            ? (lmw - line.width) / (line.words.length - 1)
            : 0;
        let cx = lx;
        for (let i = 0; i < line.words.length; i++) {
          doc.setFont('times', line.words[i].bold ? 'bold' : 'normal');
          doc.text(line.words[i].text, cx, y);
          cx += doc.getTextWidth(line.words[i].text);
          if (i < line.words.length - 1)
            cx += doc.getTextWidth(' ') + extra;
        }
        y += lh;
      }
      y += lh * 0.4;
    };

    // ─── Fundo da página ───
    if (fundoPaginaImg)
      doc.addImage(fundoPaginaImg, 'PNG', 0, 0, pageW, pageH);
    y = 30;

    // ─── Título ───
    doc.setTextColor(0, 0, 0);
    doc.setFont('times', 'bold');
    doc.setFontSize(fs + 3);
    doc.text('NOTIFICAÇÃO EXTRAJUDICIAL', pageW / 2, y, {
      align: 'center',
    });
    const tw = doc.getTextWidth('NOTIFICAÇÃO EXTRAJUDICIAL');
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.line(pageW / 2 - tw / 2, y + 1.5, pageW / 2 + tw / 2, y + 1.5);

    // ─── Data e destinatário ───
    y += lh * 2;
    doc.setFont('times', 'normal');
    doc.setFontSize(fs);
    doc.text(
      `Natal/RN, ${d.dia} de ${d.mes} de ${d.ano}.`,
      mL,
      y,
    );
    y += lh;
    const destLines = doc.splitTextToSize(
      `À ${d.razao_social}`,
      cW,
    );
    doc.text(destLines, mL, y);
    y += destLines.length * lh;
    doc.text(`${d.tipoDoc}: ${d.cnpj}`, mL, y);
    y += lh;
    if (d.endereco) {
      const endLines = doc.splitTextToSize(
        `Endereço: ${d.endereco}`,
        cW,
      );
      doc.text(endLines, mL, y);
      y += endLines.length * lh;
    }
    doc.setFont('times', 'bold');
    doc.text(renegociacao ? 'Ref.: Descumprimento de renegociação de dívida' : 'Ref.: Inadimplemento de obrigação comercial', mL, y);
    y += lh * 1.5;
    doc.setFont('times', 'normal');
    doc.text('Prezado(a) Senhor(a),', mL, y);
    y += lh * 1.8;

    // ─── Corpo ───
    renderParagraph(
      `A empresa **CROSBY CR VESTUÁRIO LTDA**, pessoa jurídica de direito privado, inscrita no CNPJ sob nº **17.177.680/0001-16**, com sede na Rua São José, nº 2189, Lote 61, Lagoa Nova, Natal/RN, CEP: 59.063-150, vem, por meio da presente, **NOTIFICAR** Vossa Senhoria acerca da existência de débito decorrente de operações comerciais realizadas entre as partes.`,
    );
    if (renegociacao) {
      const a = dados.acordo;
      const n = dados.titulos.length;
      renderParagraph(
        `Em virtude do inadimplemento, as partes celebraram **renegociação** da dívida${a?.data ? `, em ${dataBr(a.data)}` : ''}. A renegociação **não vem sendo cumprida**: ${n === 1 ? 'está vencida e não paga 1 parcela' : `estão vencidas e não pagas ${n} parcelas`}, no valor de **${d.valor}**, conforme demonstrativo detalhado que segue em anexo.`,
      );
      renderParagraph(
        `O não pagamento das parcelas vencidas no prazo abaixo implicará o **cancelamento da renegociação**, com a cobrança integral do débito${a?.saldo ? `, cujo saldo em aberto nesta data é de **${brl(a.saldo)}**` : ''}, e não apenas das parcelas em atraso.`,
      );
    } else {
      renderParagraph(
        `Conforme apurado em nossos registros, permanece em aberto o valor de **${d.valor}**, referente a ${d.descricao_origem}, conforme demonstrativo detalhado que segue em anexo.`,
      );
    }
    renderParagraph(
      `O inadimplemento da obrigação caracteriza violação contratual e enseja a incidência das penalidades legais cabíveis, nos termos dos artigos 389 e 395 do Código Civil, incluindo perdas e danos, juros, correção monetária e honorários advocatícios.`,
    );
    renderParagraph(
      `Diante disso, fica Vossa Senhoria **NOTIFICADO(A)** a promover a quitação integral ${renegociacao ? 'das parcelas vencidas' : 'do débito'} no prazo improrrogável de **72 (setenta e duas) horas**, contadas do recebimento desta notificação.`,
    );
    renderParagraph(
      `Fica desde já consignado que o não adimplemento no prazo acima estipulado ensejará a adoção imediata das medidas judiciais cabíveis, incluindo o ajuizamento de **ação de execução ou cobrança**, conforme o caso, com a incidência de atualização monetária do débito; juros de mora; **honorários advocatícios**; custas processuais e demais implicações legais, sem prejuízo de eventual **protesto do título e/ou inscrição nos órgãos de proteção ao crédito (SPC/Serasa)**.`,
    );
    renderParagraph(
      `Caso o pagamento já tenha sido realizado, solicitamos o envio do respectivo comprovante para imediata regularização.`,
    );
    renderParagraph(
      `Ressaltamos que permanecemos à disposição para eventual composição amigável, a fim de evitar a adoção das **medidas judiciais acima descritas**, através do contato de whatsapp **${d.whatsapp}** e e-mail "felipetanakaadvocacia@gmail.com".`,
    );

    // ─── Fecho e assinatura ───
    y += lh;
    doc.setFont('times', 'normal');
    doc.setFontSize(fs);
    doc.text('Atenciosamente,', pageW / 2, y, { align: 'center' });
    y += lh * 1.5;

    if (assinaturaImg) {
      const assW = 45;
      const assH = 22;
      const assX = (pageW - assW) / 2;
      if (y + assH + 15 > bottomLimit) {
        doc.addPage();
        y = 30;
      }
      doc.addImage(assinaturaImg, 'JPEG', assX, y, assW, assH);
      y += assH + 3;
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(fs);
    doc.text('CROSBY CR VESTUÁRIO LTDA', pageW / 2, y, { align: 'center' });
    y += lh;
    doc.setFont('times', 'normal');
    doc.text('P/P', pageW / 2, y, { align: 'center' });

    // Aplicar fundo nas páginas extras
    const totalPages = doc.internal.getNumberOfPages();
    if (fundoPaginaImg && totalPages > 1) {
      for (let p = 2; p <= totalPages; p++) {
        doc.setPage(p);
        doc.addImage(fundoPaginaImg, 'PNG', 0, 0, pageW, pageH);
      }
    }

    return { doc, pages: totalPages };
  };

  // cabe em 1 página: reduz a letra até caber
  let fontSize = 11;
  let r = gerarConteudoPDF(fontSize);
  while (r.pages > 1 && fontSize > 8) {
    fontSize -= 0.5;
    r = gerarConteudoPDF(fontSize);
  }
  demonstrativo(r.doc, dados, fundoPaginaImg);
  return r.doc;
}

function demonstrativo(doc, dados, fundo) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const col = [25, 80, 120, pageW - 25];
  let y;
  const pagina = () => {
    doc.addPage();
    doc.addImage(fundo, 'PNG', 0, 0, pageW, pageH);
    doc.setTextColor(0, 0, 0);
    doc.setFont('times', 'bold');
    doc.setFontSize(12);
    doc.text('DEMONSTRATIVO DO DÉBITO', pageW / 2, 45, { align: 'center' });
    doc.setFontSize(10);
    doc.text(doc.splitTextToSize(dados.razao, pageW - 50)[0], pageW / 2, 51, { align: 'center' });
    y = 61;
    doc.text('Fatura / parcela', col[0], y);
    doc.text('Vencimento', col[1], y);
    doc.text('Dias de atraso', col[2], y);
    doc.text('Valor', col[3], y, { align: 'right' });
    doc.line(col[0], y + 1.5, col[3], y + 1.5);
    doc.setFont('times', 'normal');
    y += 7;
  };
  pagina();
  for (const t of dados.titulos) {
    if (y > pageH - 45) pagina();
    doc.text(`${t.fatura} / ${t.parcela}`, col[0], y);
    doc.text(dataBr(t.vencimento), col[1], y);
    doc.text(String(t.dias), col[2], y);
    doc.text(brl(t.valor), col[3], y, { align: 'right' });
    y += 5.5;
  }
  doc.line(col[0], y - 2.5, col[3], y - 2.5);
  doc.setFont('times', 'bold');
  doc.text(`Total sem juros e multa (${dados.titulos.length} boleto${dados.titulos.length > 1 ? 's' : ''})`, col[0], y + 3);
  doc.text(brl(dados.valor), col[3], y + 3, { align: 'right' });
}
