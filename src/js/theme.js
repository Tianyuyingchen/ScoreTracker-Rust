/* 主题：颜色只在这里定义一次，CSS 变量与 ECharts 共用（踩坑复盘 #4：避免"只换一半"） */
const PALETTES = {
  light: {
    bg: '#F7F8FA', s1: '#FFFFFF', s2: '#F2F3F6',
    text: '#2D333F', text2: '#646B79', ph: '#9AA0AC',
    primary: '#5B86C2', primaryHover: '#4A74B0',
    hover: '#E8EBF2', border: '#E1E4EB', danger: '#D47B7B',
    chart: { chinese: '#5B86C2', math: '#66A89A', english: '#B89667', physics: '#917BBE', chem: '#D48A7B', bio: '#689E7B' }
  },
  dark: {
    bg: '#1A1D24', s1: '#242831', s2: '#2C303A',
    text: '#E5E7EB', text2: '#A8AEB8', ph: '#787E8A',
    primary: '#6B97D4', primaryHover: '#7CA4DB',
    hover: '#353A47', border: '#383D48', danger: '#C97070',
    chart: { chinese: '#6B97D4', math: '#72B8A9', english: '#C7A474', physics: '#9E89CC', chem: '#DD9789', bio: '#74AD88' }
  }
};

const STTheme = {
  mode: 'light',
  palette() { return PALETTES[this.mode]; },
  light() { return PALETTES.light; },
  apply(mode) {
    this.mode = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', this.mode);
    try { localStorage.setItem('st_theme', this.mode); } catch (e) {}
    const p = this.palette();
    const root = document.documentElement.style;
    const vars = {
      '--bg': p.bg, '--s1': p.s1, '--s2': p.s2, '--text': p.text, '--text2': p.text2,
      '--ph': p.ph, '--primary': p.primary, '--primary-hover': p.primaryHover,
      '--hover': p.hover, '--border': p.border, '--danger': p.danger
    };
    Object.keys(vars).forEach(k => root.setProperty(k, vars[k]));
    return this.mode;
  },
  init() {
    let saved = 'light';
    try { saved = localStorage.getItem('st_theme') || 'light'; } catch (e) {}
    return this.apply(saved);
  },
  toggle() {
    return this.apply(this.mode === 'dark' ? 'light' : 'dark');
  }
};
window.STTheme = STTheme;
