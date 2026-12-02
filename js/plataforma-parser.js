// Leitor do texto copiado da tabela "Inventário" da plataforma da empresa.
// Ordem esperada das colunas (como exibidas na plataforma):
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

  const tokens = original.split(/[\t\r\n ]+/).filter(Boolean);
  const ciclos = new Map();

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
    if (Math.abs((c.danificado + c.vencido) - c.danifVenc) > 0.00025) {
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
