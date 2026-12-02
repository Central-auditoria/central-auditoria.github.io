// Leitor do texto copiado da tabela "Inventário" da plataforma da empresa.
// Se o texto colado trouxer a linha de cabeçalho, as colunas são identificadas pelo nome
// (a ordem não importa). Sem cabeçalho, assume a ordem padrão da plataforma:
//   % Falta | % Sobra | Ciclo | Falta + Sobra | % Danificado | % Vencido |
//   Danificado + Vencido | Meta Operacional | Desvio | % Indicador Operacional | Faturamento
// Funciona com texto separado por TAB (cópia de tabela) ou por espaços/linhas.

export const COLUNAS_ESPERADAS =
  '% Falta, % Sobra, Ciclo, Falta + Sobra, % Danificado, % Vencido, Danificado + Vencido, ' +
  'Meta Operacional, Desvio, % Indicador Operacional, Faturamento';

const RE_PCT = /^-?\d+(?:\.\d{3})*(?:,\d+)?%$|^-?\d+(?:\.\d+)?%$/;
const RE_FAT = /^R?\$?-?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?$|^R?\$?-?\d+(?:,\d{1,2})?$/;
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

export function parsePlataforma(texto) {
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
        const dv = p('danifVenc') ?? ((p('danificado') ?? 0) + (p('vencido') ?? 0));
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

  // 2) Alternativa: sem cabeçalho, assume a ordem padrão da plataforma
  const tokens = ciclos.size ? [] : original.split(/[\t\r\n ]+/).filter(Boolean);

  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(RE_CICLO);
    if (!m) continue;
    const ano = Number(m[1]), cic = Number(m[2]);
    if (cic < 1 || cic > 13) continue;
    // só é "ciclo" se estiver cercado pelas colunas esperadas
    if (i < 2 || i + 8 >= tokens.length) continue;
    const antes = [tokens[i - 2], tokens[i - 1]];
    const depois = tokens.slice(i + 1, i + 9);
    const pcts = [...antes, ...depois.slice(0, 7)];
    if (!pcts.every(t => RE_PCT.test(t)) || !RE_FAT.test(depois[7])) {
      avisos.push(`Linha do ciclo ${tokens[i]} não está no formato esperado e foi ignorada.`);
      continue;
    }
    const codigo = tokens[i];
    if (ciclos.has(codigo)) continue;
    ciclos.set(codigo, {
      codigo, ano, ciclo: cic, rotulo: rotuloCiclo(ano, cic),
      falta: pct(antes[0]), sobra: pct(antes[1]),
      faltaSobra: pct(depois[0]), danificado: pct(depois[1]), vencido: pct(depois[2]),
      danifVenc: pct(depois[3]), meta: pct(depois[4]), desvio: pct(depois[5]),
      indicador: pct(depois[6]), faturamento: fatNum(depois[7]),
    });
  }

  const lista = [...ciclos.values()].sort((a, b) => (b.ano * 100 + b.ciclo) - (a.ano * 100 + a.ciclo));

  // Conferência de consistência: Danificado + Vencido ≈ coluna Danificado+Vencido
  for (const c of lista) {
    if (c.danificado !== null && c.vencido !== null && Math.abs((c.danificado + c.vencido) - c.danifVenc) > 0.00025) {
      avisos.push(`Ciclo ${c.rotulo}: % Danificado + % Vencido não bate com a coluna Danificado + Vencido. Confira as colunas coladas.`);
    }
  }
  return { filial, ciclos: lista, avisos };
}

// Converte os ciclos escolhidos nos valores dos campos do relatório.
export function paraCamposRelatorio(parsed, atual, anterior) {
  const campos = {};
  if (parsed.filial) campos.filial = parsed.filial;
  if (atual) {
    campos.cicloAtual = atual.rotulo;
    campos.fatAtual = formatarFat(atual.faturamento);
    campos.indAtual = formatarPct(atual.danifVenc);   // o relatório soma falta/sobra da base Procfit
    campos.meta = formatarPct(atual.meta);
  }
  if (anterior) {
    campos.cicloAnt = anterior.rotulo;
    campos.fatAnt = formatarFat(anterior.faturamento);
    campos.indAnt = formatarPct(anterior.danifVenc);
    campos.resAntInput = formatarPct(anterior.indicador);
  }
  return campos;
}
