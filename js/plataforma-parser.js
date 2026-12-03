// Leitor do texto copiado da tabela "Inventário" da plataforma da empresa.
// Se o texto colado trouxer a linha de cabeçalho, as colunas são identificadas pelo nome
// (a ordem não importa). Sem cabeçalho (o caso da cópia da tabela da plataforma), usa a ordem configurada;
// o padrão é a ordem real da tela (ver ORDEM_PADRAO). Aceita texto separado por TAB (cópia de tabela)
// ou por espaços/linhas; com TAB, cada célula é um valor (o status pode ter espaços).

export const CAMPOS = {
  ciclo: 'Ciclo', status: 'Status', dataBalanco: 'Data de balanço', dataTransmissao: 'Dt. Transmissão',
  dias: 'Dias', periodo: '% Período',
  falta: '% Falta', sobra: '% Sobra', faltaSobra: 'Falta + Sobra',
  danificado: '% Danificado', vencido: '% Vencido', danifVenc: 'Danificado + Vencido',
  meta: 'Meta Operacional', desvio: 'Desvio', indicador: '% Indicador Operacional', faturamento: 'Faturamento',
};
// Campos informativos (texto livre, não são usados nem validados)
const LIVRES = new Set(['status', 'dataBalanco', 'dataTransmissao', 'dias', 'periodo']);
// Ordem padrão da plataforma, na ordem em que as colunas aparecem na tela
export const ORDEM_PADRAO = ['ciclo','status','dataBalanco','dataTransmissao','dias','periodo',
  'falta','sobra','faltaSobra','danificado','vencido','danifVenc','meta','desvio','indicador','faturamento'];

export const COLUNAS_ESPERADAS =
  'Ciclo, Status, Data de balanço, Dt. Transmissão, Dias, % Período, % Falta, % Sobra, Falta + Sobra, ' +
  '% Danificado, % Vencido, Danificado + Vencido, Meta Operacional, Desvio, % Indicador Operacional, Faturamento';

const RE_PCT = /^-?\d+(?:\.\d{3})*(?:,\d+)?%$|^-?\d+(?:\.\d+)?%$/;
const RE_FAT = /^R?\$?-?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?$|^R?\$?-?\d+(?:,\d{1,2})?$/;
// Campo sem dado na plataforma (ex.: "--"): a coluna existe, mas o valor não
const RE_VAZIO = /^(?:-{1,3}|—|–|n\/?a|s\/?d)$/i;
const RE_CICLO = /^(20\d{2})(\d{1,2})$/;
const RE_FILIAL = /^\s*(?:filial\s*:?\s*)?(\d{1,4})\s*[-–—]\s*([A-Za-z]{2})\s*[-–—]\s*(.+?)\s*$/i;

function limpar(t) {
  return String(t ?? '')
    .replace(/−|–|—/g, '-')   // sinais de menos unicode -> "-"
    .replace(/ /g, ' ')
    .replace(/R\$\s+/g, 'R$');               // "R$ 2.951.255" vira um token só
}

function pct(token) {                        // "0,28%" -> 0.0028
  return Number(token.replace('%', '').replace(/\./g, '').replace(',', '.')) / 100;
}

function fatNum(token) {                     // "R$2.951.255" -> 2951255
  const s = token.replace(/R\$|\s/g, '').replace(/\./g, '').replace(',', '.');
  return Number(s);
}

export function formatarPct(n) {             // 0.0028 -> "0,28%"
  return (n * 100).toFixed(2).replace('.', ',') + '%';
}

export function formatarFat(n) {             // 2951255 -> "R$ 2.951.255,00"
  return 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function rotuloCiclo(ano, ciclo) {    // (2026, 3) -> "2026-03"
  return `${ano}-${String(ciclo).padStart(2, '0')}`;
}


function semAcento(t) {
  return String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Identifica a coluna pelo nome do cabeçalho. Retorna a chave do campo ou null.
function campoDoCabecalho(nome) {
  const h = semAcento(nome);
  if (!h) return null;
  if (h === 'ciclo') return 'ciclo';
  if (h.includes('faturam')) return 'faturamento';
  if (h.startsWith('meta')) return 'meta';
  if (h.includes('desvio')) return 'desvio';
  if (h.includes('indicador')) return 'indicador';
  if (h.includes('+') && h.includes('falta')) return 'faltaSobra';
  if (h.includes('danific') && (h.includes('+') || !h.startsWith('%'))) return 'danifVenc';
  if (h.includes('venc') && h.includes('+')) return 'danifVenc';
  if (h.replace('% ', '%') === '%danificado') return 'danificado';
  if (h.replace('% ', '%') === '%vencido') return 'vencido';
  if (h.replace('% ', '%') === '%falta') return 'falta';
  if (h.replace('% ', '%') === '%sobra') return 'sobra';
  return null;
}

// Lê linhas separadas por TAB usando o cabeçalho. Retorna null se não houver cabeçalho utilizável.
function lerPorCabecalho(original) {
  const linhas = original.split(/\r?\n/);
  let idxCab = -1, mapa = null;
  for (let i = 0; i < linhas.length; i++) {
    const celulas = linhas[i].split('\t').map(c => c.trim());
    if (celulas.length < 2 || !celulas.some(c => semAcento(c) === 'ciclo')) continue;
    const m = celulas.map(campoDoCabecalho);
    if (m.includes('ciclo') && m.includes('faturamento')) { idxCab = i; mapa = m; break; }
  }
  if (!mapa) return null;
  const linhasDados = [];
  for (let i = idxCab + 1; i < linhas.length; i++) {
    const celulas = linhas[i].split('\t').map(c => c.trim());
    if (celulas.length < mapa.length) continue;
    const reg = {};
    mapa.forEach((campo, j) => { if (campo && !(campo in reg)) reg[campo] = celulas[j]; });
    if (reg.ciclo && RE_CICLO.test(reg.ciclo)) linhasDados.push(reg);
  }
  return { mapa, linhasDados };
}

export function parsePlataforma(texto, ordemColunas = null) {
  const original = limpar(texto);
  const avisos = [];

  // Filial: linha como "399 - PR - IBIPORA GETULIO VARGAS"
  let filial = null;
  for (const linha of original.split(/[\r\n]+/)) {
    const m = linha.match(RE_FILIAL);
    if (m && !RE_PCT.test(linha.trim())) {
      // se o texto veio numa linha só, corta antes das colunas de dados (% , ciclo, R$)
      const nome = m[3].split(/\s+(?=-?\d[\d.,]*%|20\d{2}\d{1,2}\b|R\$)/)[0].trim();
      filial = `${m[1]} - ${m[2].toUpperCase()} - ${nome.toUpperCase()}`;
      break;
    }
  }

  const ciclos = new Map();

  // 1) Preferencial: usa os nomes do cabeçalho (a ordem das colunas não importa)
  const porCab = lerPorCabecalho(original);
  if (porCab) {
    const tem = campo => porCab.mapa.includes(campo);
    const faltando = ['faturamento', 'indicador'].filter(c => !tem(c)).map(c => ({ faturamento: 'Faturamento', indicador: '% Indicador Operacional' }[c]));
    if (!tem('danifVenc') && !(tem('danificado') && tem('vencido'))) faltando.push('Danificado + Vencido');
    if (faltando.length) avisos.push('Coluna(s) não encontrada(s) no cabeçalho colado: ' + faltando.join(', ') + '.');
    for (const r of porCab.linhasDados) {
      try {
        const m = r.ciclo.match(RE_CICLO);
        const ano = Number(m[1]), cic = Number(m[2]);
        if (cic < 1 || cic > 13 || ciclos.has(r.ciclo)) continue;
        const p = c => (r[c] !== undefined && RE_PCT.test(r[c])) ? pct(r[c]) : null;
        const dv = p('danifVenc') ?? ((p('danificado') !== null && p('vencido') !== null) ? p('danificado') + p('vencido') : null);
        const fat = r.faturamento !== undefined && RE_FAT.test(limpar(r.faturamento).replace(/\s/g, '')) ? fatNum(limpar(r.faturamento)) : NaN;
        if (Number.isNaN(fat) || p('indicador') === null) { avisos.push(`Linha do ciclo ${r.ciclo} sem faturamento/indicador legíveis: ignorada.`); continue; }
        ciclos.set(r.ciclo, {
          codigo: r.ciclo, ano, ciclo: cic, rotulo: rotuloCiclo(ano, cic),
          falta: p('falta'), sobra: p('sobra'), faltaSobra: p('faltaSobra'),
          danificado: p('danificado'), vencido: p('vencido'), danifVenc: dv,
          meta: p('meta') ?? 0.006, desvio: p('desvio'), indicador: p('indicador'), faturamento: fat,
        });
      } catch (e) { avisos.push(`Linha do ciclo ${r.ciclo} não pôde ser lida.`); }
    }
  }

  // 2) Sem cabeçalho: usa a ordem de colunas configurada (padrão: ordem original da plataforma)
  const ordem = Array.isArray(ordemColunas) && ordemColunas.includes('ciclo') ? ordemColunas : ORDEM_PADRAO;
  const separador = original.includes('\t') ? /[\t\r\n]+/ : /[\r\n ]+/;
  const tokens = ciclos.size ? [] : original.split(separador).map(t => t.trim()).filter(Boolean);
  const N = ordem.length, iCiclo = ordem.indexOf('ciclo');

  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(RE_CICLO);
    if (!m) continue;
    const ano = Number(m[1]), cic = Number(m[2]);
    if (cic < 1 || cic > 13) continue;
    const ini = i - iCiclo;
    if (ini < 0 || ini + N > tokens.length) continue;
    const linha = tokens.slice(ini, ini + N);
    const valida = ordem.every((campo, k) => !campo || campo === 'ciclo' || LIVRES.has(campo) ||
      RE_VAZIO.test(linha[k]) || (campo === 'faturamento' ? RE_FAT.test(linha[k]) : RE_PCT.test(linha[k])));
    if (!valida) {
      avisos.push(`Linha do ciclo ${tokens[i]} não combina com a ordem de colunas configurada e foi ignorada.`);
      continue;
    }
    const codigo = tokens[i];
    if (ciclos.has(codigo)) continue;
    const r = {};
    ordem.forEach((campo, k) => { if (campo) r[campo] = linha[k]; });
    const p = c => (r[c] !== undefined && RE_PCT.test(r[c])) ? pct(r[c]) : null;
    const dv = p('danifVenc') ?? ((p('danificado') !== null && p('vencido') !== null) ? p('danificado') + p('vencido') : null);
    ciclos.set(codigo, {
      codigo, ano, ciclo: cic, rotulo: rotuloCiclo(ano, cic),
      falta: p('falta'), sobra: p('sobra'), faltaSobra: p('faltaSobra'),
      danificado: p('danificado'), vencido: p('vencido'), danifVenc: dv,
      meta: p('meta') ?? 0.006, desvio: p('desvio'), indicador: p('indicador'),
      faturamento: (r.faturamento !== undefined && RE_FAT.test(r.faturamento)) ? fatNum(r.faturamento) : NaN,
      lido: ordem.map((campo, k) => ({ campo, valor: linha[k] })),
    });
  }

  const lista = [...ciclos.values()].sort((a, b) => (b.ano * 100 + b.ciclo) - (a.ano * 100 + a.ciclo));

  // Conferência de consistência: Danificado + Vencido ≈ coluna Danificado+Vencido
  for (const c of lista) {
    if (c.danificado !== null && c.vencido !== null && Math.abs((c.danificado + c.vencido) - c.danifVenc) > 0.00025) {
      avisos.push(`Ciclo ${c.rotulo}: % Danificado + % Vencido não bate com a coluna Danificado + Vencido. Confira as colunas coladas.`);
    }
  }
  // Conferência aritmética: % Indicador Operacional = Falta + Sobra + (Danificado + Vencido)
  for (const c of lista) {
    if (c.faltaSobra !== null && c.indicador !== null && c.danifVenc !== null && Math.abs(c.faltaSobra + c.danifVenc - c.indicador) > 0.00025) {
      avisos.push(`Ciclo ${c.rotulo}: Falta + Sobra + Danificado + Vencido não bate com o % Indicador Operacional. Confira se a ordem das colunas está correta.`);
    }
    if (c.indicador !== null && c.indicador < c.danifVenc - 0.00025) {
      avisos.push(`Ciclo ${c.rotulo}: o % Indicador Operacional (${formatarPct(c.indicador)}) é menor que Danificado + Vencido (${formatarPct(c.danifVenc)}). Provável ordem de colunas trocada.`);
    }
  }
  return { filial, ciclos: lista, avisos };
}

// Converte os ciclos escolhidos nos valores dos campos do relatório.
export function paraCamposRelatorio(parsed, atual, anterior) {
  const campos = {};
  const ok = n => n !== null && n !== undefined && !Number.isNaN(n);
  if (parsed.filial) campos.filial = parsed.filial;
  if (atual) {
    campos.cicloAtual = atual.rotulo;
    if (ok(atual.faturamento)) campos.fatAtual = formatarFat(atual.faturamento);
    if (ok(atual.danifVenc)) campos.indAtual = formatarPct(atual.danifVenc);   // o relatório soma falta/sobra da base Procfit
    if (ok(atual.meta)) campos.meta = formatarPct(atual.meta);
  }
  if (anterior) {
    campos.cicloAnt = anterior.rotulo;
    if (ok(anterior.faturamento)) campos.fatAnt = formatarFat(anterior.faturamento);
    if (ok(anterior.danifVenc)) campos.indAnt = formatarPct(anterior.danifVenc);
    if (ok(anterior.indicador)) campos.resAntInput = formatarPct(anterior.indicador);
  }
  return campos;
}
