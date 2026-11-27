/* 图表：11 张成绩图 + 7 张排名图定义、ECharts option 构建、导出用离屏渲染 */

const SUBJECTS = [
  { key: 'chinese', name: '语文', full: 150, color: 'chinese' },
  { key: 'math', name: '数学', full: 150, color: 'math' },
  { key: 'english', name: '英语', full: 150, color: 'english' },
  { key: 'physics', name: '物理', full: 100, color: 'physics' },
  { key: 'chem', name: '化学', full: 100, color: 'chem' },
  { key: 'bio', name: '生物', full: 100, color: 'bio' }
];

const FULL_TOTAL = 750;

const SCORE_CHARTS = [
  {
    id: 'multi', label: '六科最终得分', kind: 'score',
    series: SUBJECTS.map(s => ({
      name: s.name,
      key: s.key === 'chem' ? 'chem_final' : s.key === 'bio' ? 'bio_final' : s.key,
      full: s.full, color: s.color
    }))
  },
  { id: 'total_final', label: '赋后总成绩', kind: 'score', series: [{ name: '赋后总成绩', key: 'total_final', full: FULL_TOTAL, color: 'primary' }] },
  { id: 'total_raw', label: '赋前总成绩', kind: 'score', series: [{ name: '赋前总成绩', key: 'total_raw', full: FULL_TOTAL, color: 'primary' }] },
  { id: 'chinese', label: '语文 最终得分', kind: 'score', series: [{ name: '语文', key: 'chinese', full: 150, color: 'chinese' }] },
  { id: 'math', label: '数学 最终得分', kind: 'score', series: [{ name: '数学', key: 'math', full: 150, color: 'math' }] },
  { id: 'english', label: '英语 最终得分', kind: 'score', series: [{ name: '英语', key: 'english', full: 150, color: 'english' }] },
  { id: 'physics', label: '物理 最终得分', kind: 'score', series: [{ name: '物理', key: 'physics', full: 100, color: 'physics' }] },
  { id: 'chem_final', label: '化学 最终得分（赋后）', kind: 'score', series: [{ name: '化学（赋后）', key: 'chem_final', full: 100, color: 'chem' }] },
  { id: 'bio_final', label: '生物 最终得分（赋后）', kind: 'score', series: [{ name: '生物（赋后）', key: 'bio_final', full: 100, color: 'bio' }] },
  { id: 'chem_raw', label: '化学 赋分前原始分', kind: 'score', series: [{ name: '化学（赋前）', key: 'chem_raw', full: 100, color: 'chem' }] },
  { id: 'bio_raw', label: '生物 赋分前原始分', kind: 'score', series: [{ name: '生物（赋前）', key: 'bio_raw', full: 100, color: 'bio' }] }
];

const RANK_CHARTS = [
  {
    id: 'rank_multi', label: '六科单科排名', kind: 'rank',
    series: SUBJECTS.map(s => ({ name: s.name, key: s.key + '_rank', color: s.color }))
  },
  { id: 'rank_chinese', label: '语文 单科排名', kind: 'rank', series: [{ name: '语文排名', key: 'chinese_rank', color: 'chinese' }] },
  { id: 'rank_math', label: '数学 单科排名', kind: 'rank', series: [{ name: '数学排名', key: 'math_rank', color: 'math' }] },
  { id: 'rank_english', label: '英语 单科排名', kind: 'rank', series: [{ name: '英语排名', key: 'english_rank', color: 'english' }] },
  { id: 'rank_physics', label: '物理 单科排名', kind: 'rank', series: [{ name: '物理排名', key: 'physics_rank', color: 'physics' }] },
  { id: 'rank_chem', label: '化学 单科排名', kind: 'rank', series: [{ name: '化学排名', key: 'chem_rank', color: 'chem' }] },
  { id: 'rank_bio', label: '生物 单科排名', kind: 'rank', series: [{ name: '生物排名', key: 'bio_rank', color: 'bio' }] }
];

function fmtNum(v) {
  if (v === null || v === undefined || v === '' || !isFinite(v)) return '—';
  const n = Number(v);
  let s = n.toFixed(2);
  s = s.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  return s;
}

function shortName(name, max) {
  const n = String(name || '');
  const m = max || 9;
  return n.length > m ? n.slice(0, m) + '…' : n;
}

/** 该图有效数据点数量（null 不算） */
function effectiveCount(spec, records) {
  return records.filter(r => spec.series.some(s => {
    const v = r[s.key];
    return v !== null && v !== undefined && v !== '';
  })).length;
}

function valueOf(rec, key) {
  const v = rec ? rec[key] : null;
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}

function buildOption(spec, records, pal, sizeHint) {
  const multi = spec.series.length > 1;
  const isRank = spec.kind === 'rank';
  const categories = records.map(r => shortName(r.exam_name, 10));

  const series = spec.series.map(s => ({
    name: s.name,
    type: 'line',
    smooth: 0.35,
    symbol: 'circle',
    symbolSize: 7,
    connectNulls: false,
    showSymbol: true,
    lineStyle: { width: 2.2, color: pal.chart[s.color] || pal.primary },
    itemStyle: { color: pal.chart[s.color] || pal.primary, borderWidth: 0 },
    emphasis: { focus: 'series', scale: 1.25 },
    data: records.map(r => valueOf(r, s.key))
  }));

  const axisText = { color: pal.text2, fontSize: 12 };
  const splitLine = { lineStyle: { color: pal.border, type: [3, 4], width: 1 } };

  return {
    backgroundColor: 'transparent',
    animation: true,
    animationDuration: 600,
    grid: { left: 58, right: 30, top: multi ? 78 : 34, bottom: 62 },
    legend: multi ? {
      show: true, top: 10, left: 'center', icon: 'roundRect',
      itemWidth: 16, itemHeight: 8, itemGap: 18,
      textStyle: { color: pal.text2, fontSize: 12 }
    } : { show: false },
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: pal.s1,
      borderColor: pal.border,
      borderWidth: 1,
      padding: [10, 13],
      textStyle: { color: pal.text, fontSize: 12.5, lineHeight: 19 },
      extraCssText: 'border-radius:10px;box-shadow:0 8px 26px rgba(0,0,0,.14);max-width:320px;',
      formatter: function (p) {
        const rec = records[p.dataIndex];
        if (!rec) return '';
        const s = spec.series.find(x => x.name === p.seriesName) || spec.series[0];
        const head = '<div style="font-weight:600;margin-bottom:1px">' + rec.exam_name + '</div>' +
          '<div style="color:' + pal.text2 + ';font-size:11.5px;margin-bottom:5px">' + rec.exam_date + '</div>';
        const line1 = '<div>' + p.marker + ' ' + (multi ? p.seriesName : '') +
          (isRank ? '排名：' + fmtNum(p.value) : '分数：' + fmtNum(p.value)) + '</div>';
        let line2 = '';
        if (!isRank) {
          const full = s.full || FULL_TOTAL;
          const rate = (Number(p.value) / full) * 100;
          line2 = '<div style="color:' + pal.text2 + '">得分率：' + rate.toFixed(1) + '%（' +
            fmtNum(p.value) + '/' + fmtNum(full) + '）</div>';
        } else {
          line2 = '<div style="color:' + pal.text2 + '">排名越小成绩越好</div>';
        }
        return head + line1 + line2;
      }
    },
    xAxis: {
      type: 'category',
      data: categories,
      boundaryGap: true,
      axisLine: { lineStyle: { color: pal.border } },
      axisTick: { show: false },
      axisLabel: { color: pal.text2, fontSize: 12, margin: 12, interval: 0, hideOverlap: true },
      splitLine: { show: false }
    },
    yAxis: {
      type: 'value',
      scale: true,
      inverse: isRank,
      name: isRank ? '排名' : '分数',
      nameTextStyle: { color: pal.text2, fontSize: 12, padding: [0, 0, 6, -28] },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: pal.text2, fontSize: 12 },
      splitLine,
      min: isRank ? null : undefined,
      max: null
    },
    series
  };
}

/** 离屏渲染单张图，返回 {data(jpeg dataURL), width, height} —— 供 PDF 导出使用 */
function renderExportImage(spec, records, pal, w, h) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + w + 'px;height:' + h + 'px;background:' + pal.bg + ';';
  document.body.appendChild(host);
  let chart = null;
  try {
    chart = echarts.init(host, null, { renderer: 'canvas', width: w, height: h });
    const opt = buildOption(spec, records, pal);
    opt.animation = false;
    opt.grid.top = 78;
    chart.setOption(opt);
    const data = chart.getDataURL({ type: 'jpeg', pixelRatio: 1, backgroundColor: '#FFFFFF', quality: 0.95 });
    return { data, width: w, height: h };
  } finally {
    if (chart) chart.dispose();
    host.remove();
  }
}

window.STCharts = { SUBJECTS, SCORE_CHARTS, RANK_CHARTS, FULL_TOTAL, buildOption, effectiveCount, valueOf, fmtNum, renderExportImage, shortName };
