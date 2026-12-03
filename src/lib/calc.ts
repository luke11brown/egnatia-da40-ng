/**
 * A small calculator for the practice page. Its own parser: nothing typed is ever run as code.
 * Accepts + − × ÷ (also - * x /), ^, brackets, √ (or sqrt), a decimal point or a decimal comma.
 * Returns null for anything incomplete or invalid (including division by zero).
 */
export function evaluate(src: string): number | null {
  const s = src.replace(/sqrt/gi, '√').replace(/\s+/g, '');
  if (!s) return null;
  let i = 0;
  const peek = () => s[i];
  const eat = (cs: string) => (cs.includes(s[i] ?? '\0') ? s[i++] : null);

  const number = (): number | null => {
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
