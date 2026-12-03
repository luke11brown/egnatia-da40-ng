/**
 * A small calculator for the practice page. Its own parser: nothing typed is ever run as code.
 * Accepts + − × ÷ (also - * x /), ^, brackets, √ (or sqrt), a decimal point or a decimal comma,
 * and thousands commas as the exercises print them (1,750).
 * Returns null for anything incomplete or invalid (including division by zero).
 */
export function evaluate(src: string): number | null {
  const s = src.replace(/sqrt/gi, '√').replace(/\s+/g, '');
  if (!s) return null;
  let i = 0;
  const peek = () => s[i];
  const eat = (cs: string) => (cs.includes(s[i] ?? '\0') ? s[i++] : null);

  const number = (): number | null => {
    // a comma followed by exactly three digits is a thousands separator (the exercises print 1,750 ft);
    // any other comma is a decimal comma (1,5 = 1.5)
    const k = /^\d{1,3}(,\d{3})+(?!\d)(\.\d*)?/.exec(s.slice(i));
    if (k) { i += k[0].length; return parseFloat(k[0].replace(/,/g, '')); }
    const m = /^(\d+([.,]\d*)?|[.,]\d+)/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0].replace(',', '.'));
  };
  const primary = (): number | null => {
    if (eat('(')) {
      const v = expr();
      if (v === null || !eat(')')) return null;
      return v;
    }
    if (eat('√')) {
      const v = unary();
      return v === null || v < 0 ? null : Math.sqrt(v);
    }
    return number();
  };
  const power = (): number | null => {
    const b = primary();
    if (b === null) return null;
    if (eat('^')) {
      const e = unary();
      return e === null ? null : Math.pow(b, e);
    }
    return b;
  };
  const unary = (): number | null => {
    if (eat('-−–')) { const v = unary(); return v === null ? null : -v; }
    if (eat('+')) return unary();
    return power();
  };
  const term = (): number | null => {
    let v = unary();
    while (v !== null && peek() && '*×x/÷'.includes(peek())) {
      const op = s[i++];
      const r = unary();
      if (r === null) return null;
      v = '/÷'.includes(op) ? v / r : v * r;
    }
    return v;
  };
  function expr(): number | null {
    let v = term();
    while (v !== null && peek() && '+-−–'.includes(peek())) {
      const op = s[i++];
      const r = term();
      if (r === null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const v = expr();
  return v !== null && i === s.length && Number.isFinite(v) ? v : null;
}

/** up to 6 decimals, trailing zeros dropped, a real minus sign */
export function show(v: number): string {
  const t = (Math.round(v * 1e6) / 1e6).toString();
  return t.startsWith('-') ? `−${t.slice(1)}` : t;
}

/**
 * One number typed in an answer box, read the same way as the calculator reads numbers:
 * a comma followed by exactly three digits is a thousands separator (1,750 = 1750), any other comma is a
 * decimal comma (1,5 = 1.5); −, – and - are minus signs. NaN when empty or not a plain number.
 */
export function parseNumber(t: string): number {
  const v = t.trim().replace(/\s+/g, '').replace(/[−–]/g, '-');
  if (v === '') return NaN;
  const m = /^([+-]?)(\d{1,3}(?:,\d{3})+)(\.\d*)?$/.exec(v);
  if (m) return Number(m[1] + m[2].replace(/,/g, '') + (m[3] ?? ''));
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(v)) return NaN;
  return Number(v.replace(',', '.'));
}
