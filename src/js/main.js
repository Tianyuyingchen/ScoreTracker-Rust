/* ScoreTracker · Rust/Tauri 版前端主逻辑：状态、渲染、弹窗、导入导出 */

const $ = id => document.getElementById(id);

function inv(cmd, args) {
  if (!window.__TAURI__ || !window.__TAURI__.core) {
    return Promise.reject('Tauri 运行时未就绪');
  }
  return window.__TAURI__.core.invoke(cmd, args || {});
}

const state = {
  records: [],
  kind: 'score',
  idx: { score: 0, rank: 0 },
  chart: null,
  panelIndex: -1,
  editingId: 0,
  importPreview: null
};

const C = window.STCharts;
const T = window.STTheme;

/* ------------------------------- 通用 ------------------------------- */
let toastTimer = null;
function toast(msg, isErr) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); }, isErr ? 5200 : 3400);
}

function busy(on, title, sub) {
  const el = $('busy');
  el.classList.toggle('show', !!on);
  $('busyTitle').textContent = title || '处理中…';
  $('busySub').textContent = sub || '';
}

function openOverlay(id) {
  const el = $(id);
  el.classList.add('open');
}
function closeOverlay(id) {
  $(id).classList.remove('open');
}

function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function currentSpec() {
  return state.kind === 'score' ? C.SCORE_CHARTS[state.idx.score] : C.RANK_CHARTS[state.idx.rank];
}

/* ------------------------------- 主题 ------------------------------- */
function syncThemeButton() {
  const btn = $('btnTheme');
  btn.textContent = T.mode === 'dark' ? 'Light' : 'Dark';
  btn.title = T.mode === 'dark' ? '切换到浅色模式' : '切换到深色模式';
}

/* ------------------------------- 图表 ------------------------------- */
function showEmpty(text, hint) {
  const box = $('empty');
  box.hidden = false;
  $('emptyText').textContent = text;
  $('emptyHint').textContent = hint || '';
  $('chartHost').style.visibility = 'hidden';
}
function hideEmpty() {
  $('empty').hidden = true;
  $('chartHost').style.visibility = 'visible';
}

function ensureChart() {
  if (!state.chart) {
    state.chart = echarts.init($('chartHost'), null, { renderer: 'canvas' });
    state.chart.on('click', p => {
      if (p && typeof p.dataIndex === 'number') openPanel(p.dataIndex);
    });
  }
}

function destroyChart() {
  if (state.chart) { state.chart.dispose(); state.chart = null; }
}

function renderSubtabs() {
  const list = state.kind === 'score' ? C.SCORE_CHARTS : C.RANK_CHARTS;
  const active = state.kind === 'score' ? state.idx.score : state.idx.rank;
  const host = $('subtabs');
  host.innerHTML = '';
  list.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === active ? ' active' : '');
    b.textContent = s.label;
    b.title = s.label;
    b.addEventListener('click', () => {
      if (state.kind === 'score') state.idx.score = i; else state.idx.rank = i;
      renderSubtabs();
      renderChart();
    });
    host.appendChild(b);
  });
}

function renderChart() {
  const spec = currentSpec();
  const notice = $('notice');
  if (state.kind === 'rank') {
    notice.hidden = false;
    notice.textContent = '排名数值越小代表成绩越好';
  } else {
    notice.hidden = true;
  }

  if (state.records.length < 2) {
    destroyChart();
    showEmpty('记录不足 2 条，无法生成趋势图', '先在左侧「添加成绩」录入至少两次考试');
    return;
  }
  const pts = C.effectiveCount(spec, state.records);
  if (pts < 2) {
    destroyChart();
    showEmpty(
      '「' + spec.label + '」有效数据不足 2 条',
      spec.kind === 'rank' ? '单科排名为选填项，补填排名后即可生成折线' : '对应分数未填写完整'
    );
    return;
  }
  hideEmpty();
  ensureChart();
  const pal = T.palette();
  state.chart.setOption(C.buildOption(spec, state.records, pal), true);
}

function resizeChart() {
  if (state.chart) state.chart.resize();
}

/* ------------------------------- 详情面板 ------------------------------- */
function vRow(k, v, extra) {
  return '<div class="p-row"><span class="p-k">' + k + '</span><span class="p-v">' + v +
    (extra ? '<small>' + extra + '</small>' : '') + '</span></div>';
}
function num(v) { return (v === null || v === undefined || v === '') ? '—' : C.fmtNum(v); }

function openPanel(index) {
  const r = state.records[index];
  if (!r) return;
  state.panelIndex = index;
  state.editingId = r.id;

  $('panelTitle').textContent = r.exam_name;
  $('panelSub').textContent = r.exam_date + '　·　第 ' + (index + 1) + ' 次考试';

  const sub = C.SUBJECTS;
  let html = '';
  html += '<div class="p-group"><div class="p-group-title">单科成绩</div>';
  sub.forEach(s => {
    if (s.key === 'chem' || s.key === 'bio') {
      html += vRow(s.name + '（赋后）', num(r[s.key + '_final']), '原始 ' + num(r[s.key + '_raw']));
    } else {
      html += vRow(s.name, num(r[s.key]));
    }
  });
  html += '</div>';

  html += '<div class="p-group"><div class="p-group-title">总分</div>';
  html += vRow('赋后总成绩', num(r.total_final), r.total_final != null ? '/ 750' : '');
  html += vRow('赋前原始总分', num(r.total_raw), r.total_raw != null ? '/ 750' : '');
  html += vRow('总成绩排名', num(r.total_rank));
  html += '</div>';

  html += '<div class="p-group"><div class="p-group-title">单科排名</div>';
  sub.forEach(s => { html += vRow(s.name, num(r[s.key + '_rank'])); });
  html += '</div>';

  html += '<div class="p-group"><div class="p-group-title">备注（点击可编辑）</div>' +
    '<textarea class="remark-box" id="remarkBox" readonly placeholder="点击这里填写备注">' +
    (r.remark || '') + '</textarea></div>';

  $('panelBody').innerHTML = html;
  $('panelFoot').hidden = true;
  $('panel').classList.add('open');
  $('panel').setAttribute('aria-hidden', 'false');

  const box = $('remarkBox');
  box.addEventListener('click', () => {
    if (!box.readOnly) return;
    box.readOnly = false;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    $('panelFoot').hidden = false;
  });
}

function closePanel() {
  $('panel').classList.remove('open');
  $('panel').setAttribute('aria-hidden', 'true');
  $('panelFoot').hidden = true;
  state.panelIndex = -1;
}

async function saveRemark() {
  const box = $('remarkBox');
  if (!box || box.readOnly) return;
  const id = state.editingId;
  try {
    state.records = await inv('save_remark', { id: id, remark: box.value });
    box.readOnly = true;
    $('panelFoot').hidden = true;
    renderChart();
    if ($('ovTable').classList.contains('open')) renderTable();
    toast('备注已保存');
  } catch (e) {
    toast('保存备注失败：' + e, true);
  }
}

/* ------------------------------- 确认框 ------------------------------- */
let confirmResolve = null;
function askConfirm(title, desc, yesText) {
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = desc || '';
  $('confirmYes').textContent = yesText || '确认';
  openOverlay('ovConfirm');
  return new Promise(resolve => { confirmResolve = resolve; });
}
function answerConfirm(v) {
  closeOverlay('ovConfirm');
  if (confirmResolve) { confirmResolve(v); confirmResolve = null; }
}

/* ------------------------------- 表单 ------------------------------- */
const FORM_HTML = `
  <div class="err-summary" id="errSummary" hidden></div>

  <div class="field" data-field="exam_name">
    <label>考试名称<span class="must">*</span></label>
    <input data-key="exam_name" placeholder="如：高一上第一次月考" />
    <div class="msg"></div>
  </div>
  <div class="field" data-field="exam_date">
    <label>考试日期<span class="must">*</span></label>
    <input data-key="exam_date" type="date" />
    <div class="msg"></div>
  </div>

  <div class="field" data-field="chinese">
    <label>语文 最终分<span class="must">*</span><span style="opacity:.65">　满分 150</span></label>
    <input data-key="chinese" type="number" step="0.01" min="0" max="150" placeholder="0 - 150，可填小数" />
    <div class="msg"></div>
  </div>
  <div class="field" data-field="chinese_rank">
    <label>语文 单科排名<span style="opacity:.65">　选填</span></label>
    <input data-key="chinese_rank" type="number" step="1" min="0" placeholder="整数" />
    <div class="msg"></div>
  </div>

  <div class="field" data-field="math">
    <label>数学 最终分<span class="must">*</span><span style="opacity:.65">　满分 150</span></label>
    <input data-key="math" type="number" step="0.01" min="0" max="150" placeholder="0 - 150，可填小数" />
    <div class="msg"></div>
  </div>
  <div class="field" data-field="math_rank">
    <label>数学 单科排名<span style="opacity:.65">　选填</span></label>
    <input data-key="math_rank" type="number" step="1" min="0" placeholder="整数" />
    <div class="msg"></div>
  </div>

  <div class="field" data-field="english">
    <label>英语 最终分<span class="must">*</span><span style="opacity:.65">　满分 150</span></label>
    <input data-key="english" type="number" step="0.01" min="0" max="150" placeholder="0 - 150，可填小数" />
    <div class="msg"></div>
  </div>
  <div class="field" data-field="english_rank">
    <label>英语 单科排名<span style="opacity:.65">　选填</span></label>
    <input data-key="english_rank" type="number" step="1" min="0" placeholder="整数" />
    <div class="msg"></div>
  </div>

  <div class="field" data-field="physics">
    <label>物理 最终分<span class="must">*</span><span style="opacity:.65">　满分 100</span></label>
    <input data-key="physics" type="number" step="0.01" min="0" max="100" placeholder="0 - 100，可填小数" />
    <div class="msg"></div>
  </div>
  <div class="field" data-field="physics_rank">
    <label>物理 单科排名<span style="opacity:.65">　选填</span></label>
    <input data-key="physics_rank" type="number" step="1" min="0" placeholder="整数" />
    <div class="msg"></div>
  </div>

  <div class="field full" data-field="chem_raw">
    <label>化学<span class="must">*</span><span style="opacity:.65">　原始分（赋分前） / 赋后分 / 单科排名（选填）</span></label>
    <div class="row3">
      <input data-key="chem_raw" type="number" step="0.01" min="0" max="100" placeholder="原始分 0 - 100" />
      <input data-key="chem_final" type="number" step="0.01" min="0" max="100" placeholder="赋后分 0 - 100" />
      <input data-key="chem_rank" type="number" step="1" min="0" placeholder="单科排名（选填）" />
    </div>
    <div class="msg"></div>
  </div>

  <div class="field full" data-field="bio_raw">
    <label>生物<span class="must">*</span><span style="opacity:.65">　原始分（赋分前） / 赋后分 / 单科排名（选填）</span></label>
    <div class="row3">
      <input data-key="bio_raw" type="number" step="0.01" min="0" max="100" placeholder="原始分 0 - 100" />
      <input data-key="bio_final" type="number" step="0.01" min="0" max="100" placeholder="赋后分 0 - 100" />
      <input data-key="bio_rank" type="number" step="1" min="0" placeholder="单科排名（选填）" />
    </div>
    <div class="msg"></div>
  </div>

  <div class="field readonly">
    <label>赋后总成绩（Rust 自动计算）</label>
    <input id="previewFinal" readonly placeholder="保存时自动计算" />
  </div>
  <div class="field readonly">
    <label>赋前原始总分（Rust 自动计算）</label>
    <input id="previewRaw" readonly placeholder="保存时自动计算" />
  </div>

  <div class="field" data-field="total_rank">
    <label>总成绩全校排名<span class="must">*</span></label>
    <input data-key="total_rank" type="number" step="1" min="0" placeholder="整数，如 35" />
    <div class="msg"></div>
  </div>
  <div class="field" style="justify-content:flex-end">
    <div class="hint-line">单科排名为选填；不填则该科排名图暂无数据。</div>
  </div>

  <div class="field full" data-field="remark">
    <label>备注<span style="opacity:.65">　选填</span></label>
    <textarea data-key="remark" rows="3" placeholder="考后复盘、错题方向、心态记录…"></textarea>
    <div class="msg"></div>
  </div>
`;

function buildForm(record) {
  const grid = $('formGrid');
  grid.innerHTML = FORM_HTML;
  const r = record || {};
  grid.querySelectorAll('[data-key]').forEach(el => {
    const k = el.dataset.key;
    let v = r[k];
    if (v === null || v === undefined) v = '';
    el.value = v === '' ? (k === 'exam_date' ? todayStr() : '') : v;
  });
  $('errSummary').hidden = true;
  grid.querySelectorAll('.field').forEach(f => f.classList.remove('bad'));
  grid.querySelectorAll('.msg').forEach(m => m.textContent = '');

  grid.querySelectorAll('input[data-key], textarea[data-key]').forEach(el => {
    el.addEventListener('input', () => {
      const f = el.closest('.field');
      if (f) f.classList.remove('bad');
      const m = f && f.querySelector('.msg');
      if (m) m.textContent = '';
      schedulePreview();
    });
  });
  schedulePreview();
}

let previewTimer = null;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    const rec = readForm();
    try {
      const [raw, fin] = await inv('preview_totals', { record: rec });
      $('previewRaw').value = raw === null || raw === undefined ? '' : C.fmtNum(raw);
      $('previewFinal').value = fin === null || fin === undefined ? '' : C.fmtNum(fin);
    } catch (e) { /* 预览失败不影响录入 */ }
  }, 160);
}

function parseRank(raw, key, errs) {
  if (raw === '') return null;
  const n = Number(raw);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0) {
    errs[key] = '需为非负整数';
    return null;
  }
  return n;
}

function readForm() {
  const rec = {
    id: state.editingId || 0,
    exam_name: '', exam_date: '', remark: '',
    chinese: null, chinese_rank: null, math: null, math_rank: null,
    english: null, english_rank: null, physics: null, physics_rank: null,
    chem_raw: null, chem_final: null, chem_rank: null,
    bio_raw: null, bio_final: null, bio_rank: null,
    total_raw: null, total_final: null, total_rank: null
  };
  const errs = {};
  $('formGrid').querySelectorAll('[data-key]').forEach(el => {
    const k = el.dataset.key;
    const raw = el.value.trim();
    if (k === 'exam_name') rec.exam_name = el.value;
    else if (k === 'exam_date') rec.exam_date = raw;
    else if (k === 'remark') rec.remark = el.value;
    else if (k.endsWith('_rank')) {
      const v = parseRank(raw, k, errs);
      rec[k] = v;
    } else {
      if (raw === '') rec[k] = null;
      else {
        const n = Number(raw);
        if (!isFinite(n)) { errs[k] = '需为数字'; rec[k] = null; }
        else rec[k] = n;
      }
    }
  });
  rec._clientErrors = errs;
  return rec;
}

function markField(key, msg) {
  const f = $('formGrid').querySelector('.field[data-field="' + key + '"]');
  if (!f) {
    const alt = $('formGrid').querySelector('[data-key="' + key + '"]');
    if (alt && alt.closest('.field')) alt.closest('.field').classList.add('bad');
    return;
  }
  f.classList.add('bad');
  const m = f.querySelector('.msg');
  if (m) m.textContent = msg;
}

async function submitForm() {
  const rec = readForm();
  const clientErrs = rec._clientErrors || {};
  delete rec._clientErrors;

  $('formGrid').querySelectorAll('.field').forEach(f => f.classList.remove('bad'));
  $('formGrid').querySelectorAll('.msg').forEach(m => m.textContent = '');

  if (Object.keys(clientErrs).length) {
    Object.keys(clientErrs).forEach(k => markField(k, clientErrs[k]));
    $('errSummary').hidden = false;
    $('errSummary').textContent = '请检查标红的输入项（' + Object.keys(clientErrs).length + ' 项）';
    toast('请检查标红的输入项', true);
    return;
  }

  const btn = $('btnFormSave');
  btn.disabled = true;
  try {
    const list = state.editingId
      ? await inv('update_record', { record: rec })
      : await inv('add_record', { record: rec });
    state.records = list;
    closeOverlay('ovForm');
    renderChart();
    if ($('ovTable').classList.contains('open')) renderTable();
    if (state.panelIndex >= 0) {
      state.panelIndex = Math.min(state.panelIndex, state.records.length - 1);
      openPanel(state.panelIndex);
    }
    toast(state.editingId ? '记录已更新' : '成绩已保存');
    state.editingId = 0;
  } catch (e) {
    let map = null;
    try { map = JSON.parse(String(e)); } catch (err) { map = null; }
    if (map && typeof map === 'object') {
      const keys = Object.keys(map);
      keys.forEach(k => markField(k, map[k]));
      $('errSummary').hidden = false;
      $('errSummary').textContent = '请检查标红的输入项（' + keys.length + ' 项）：' +
        keys.map(k => map[k]).join('；');
      toast('请检查标红的输入项（' + keys.length + ' 项）', true);
    } else {
      toast('保存失败：' + e, true);
    }
  } finally {
    btn.disabled = false;
  }
}

function openForm(mode, record) {
  state.editingId = mode === 'edit' && record ? record.id : 0;
  $('formTitle').textContent = mode === 'edit' ? '编辑成绩' : '添加成绩';
  buildForm(record || null);
  openOverlay('ovForm');
}

/* ------------------------------- 数据表 ------------------------------- */
function renderTable() {
  const host = $('tableWrap');
  if (!state.records.length) {
    host.innerHTML = '<div class="table-empty">还没有成绩记录，先添加一条吧</div>';
    return;
  }
  const head = '<tr><th>考试名称</th><th>日期</th><th>语文</th><th>数学</th><th>英语</th><th>物理</th>' +
    '<th>化学(原)</th><th>化学(赋后)</th><th>生物(原)</th><th>生物(赋后)</th>' +
    '<th>赋前总分</th><th>赋后总分</th><th>总排名</th><th>操作</th></tr>';
  const rows = state.records.map((r, i) => {
    const career = '<tr data-i="' + i + '">' +
      '<td class="name" title="' + (r.exam_name || '') + '">' + (r.exam_name || '') + '</td>' +
      '<td>' + (r.exam_date || '') + '</td>' +
      '<td>' + num(r.chinese) + '</td>' +
      '<td>' + num(r.math) + '</td>' +
      '<td>' + num(r.english) + '</td>' +
      '<td>' + num(r.physics) + '</td>' +
      '<td>' + num(r.chem_raw) + '</td>' +
      '<td>' + num(r.chem_final) + '</td>' +
      '<td>' + num(r.bio_raw) + '</td>' +
      '<td>' + num(r.bio_final) + '</td>' +
      '<td>' + num(r.total_raw) + '</td>' +
      '<td>' + num(r.total_final) + '</td>' +
      '<td>' + num(r.total_rank) + '</td>' +
      '<td class="ops"><button class="mini-btn" data-edit="' + i + '">编辑</button>' +
      '<button class="mini-btn del" data-del="' + i + '">删除</button></td>' +
      '</tr>';
    return career;
  }).join('');
  host.innerHTML = '<table class="dt"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';

  host.querySelectorAll('[data-edit]').forEach(b => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.edit);
      closeOverlay('ovTable');
      openForm('edit', state.records[i]);
    });
  });
  host.querySelectorAll('[data-del]').forEach(b => {
    b.addEventListener('click', async () => {
      const i = Number(b.dataset.del);
      const r = state.records[i];
      const ok = await askConfirm('删除记录', '确认删除「' + r.exam_name + '」这条记录吗？删除后不可恢复。', '删除');
      if (!ok) return;
      try {
        state.records = await inv('delete_record', { id: r.id });
        renderTable();
        renderChart();
        if (state.panelIndex >= 0) closePanel();
        toast('已删除该条记录');
      } catch (e) {
        toast('删除失败：' + e, true);
      }
    });
  });
}

/* ------------------------------- PNG ------------------------------- */
async function savePng() {
  if (state.records.length < 2) { toast('记录不足 2 条，无法导出图表', true); return; }
  const spec = currentSpec();
  if (C.effectiveCount(spec, state.records) < 2) {
    toast('「' + spec.label + '」有效数据不足 2 条（' +
      (spec.kind === 'rank' ? '单科排名尚未填写' : '对应分数未填写完整') + '）', true);
    return;
  }
  const pal = T.palette();
  try {
    const dataUrl = state.chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: pal.bg });
    const name = '图表_' + spec.label.replace(/[\s（）()]/g, '');
    const path = await inv('save_png', { dataUrl: dataUrl, name: name });
    toast('已保存 PNG：' + path);
  } catch (e) {
    toast('保存 PNG 失败：' + e, true);
  }
}

/* ------------------------------- PDF ------------------------------- */
function drawTablePage(records, light) {
  const W = 1600;
  const rowH = 46;
  const padX = 46;
  const cols = [
    { title: '考试名称', w: 240, left: true },
    { title: '日期', w: 118 },
    { title: '语文', w: 72 }, { title: '数学', w: 72 }, { title: '英语', w: 72 }, { title: '物理', w: 72 },
    { title: '化学(原)', w: 92 }, { title: '化学(赋后)', w: 100 },
    { title: '生物(原)', w: 92 }, { title: '生物(赋后)', w: 100 },
    { title: '赋前总分', w: 96 }, { title: '赋后总分', w: 96 }, { title: '总排名', w: 86 }
  ];
  const tableW = cols.reduce((a, c) => a + c.w, 0);
  const H = 200 + rowH * (records.length + 1) + 60;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Math.max(H, 600);
  const ctx = cv.getContext('2d');
  const p = light;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cv.width, cv.height);

  ctx.fillStyle = p.primary;
  ctx.font = '600 40px "Microsoft YaHei"';
  ctx.fillText('ScoreTracker 成绩报表', padX, 78);

  ctx.fillStyle = p.text2;
  ctx.font = '20px "Microsoft YaHei"';
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  ctx.fillText('生成时间：' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
    ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + '　｜　共 ' + records.length + ' 条考试记录', padX, 112);

  const x0 = (cv.width - tableW) / 2;
  const y0 = 150;
  ctx.font = '19px "Microsoft YaHei"';

  // 表头
  ctx.fillStyle = p.s2;
  ctx.fillRect(x0, y0, tableW, rowH);
  ctx.fillStyle = p.primary;
  let x = x0;
  cols.forEach(c => {
    ctx.fillText(c.title, c.left ? x + 12 : x + c.w / 2 - ctx.measureText(c.title).width / 2, y0 + 30);
    x += c.w;
  });

  // 数据行
  records.forEach((r, i) => {
    const y = y0 + rowH * (i + 1);
    if (i % 2 === 1) {
      ctx.fillStyle = '#FAFBFC';
      ctx.fillRect(x0, y, tableW, rowH);
    }
    ctx.fillStyle = p.text;
    let cx = x0;
    const cells = [
      r.exam_name, r.exam_date,
      num(r.chinese), num(r.math), num(r.english), num(r.physics),
      num(r.chem_raw), num(r.chem_final), num(r.bio_raw), num(r.bio_final),
      num(r.total_raw), num(r.total_final), num(r.total_rank)
    ];
    cells.forEach((v, j) => {
      const c = cols[j];
      const txt = String(v == null ? '' : v);
      if (c.left) {
        ctx.fillText(txt.length > 14 ? txt.slice(0, 14) + '…' : txt, cx + 12, y + 30);
      } else {
        ctx.fillText(txt, cx + c.w / 2 - ctx.measureText(txt).width / 2, y + 30);
      }
      cx += c.w;
    });
  });

  // 网格线（弱）
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1;
  for (let i = 0; i <= records.length + 1; i++) {
    const y = y0 + rowH * i;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + tableW, y); ctx.stroke();
  }
  let lx = x0;
  ctx.beginPath(); ctx.moveTo(lx, y0); ctx.lineTo(lx, y0 + rowH * (records.length + 1)); ctx.stroke();
  cols.forEach(c => { lx += c.w; ctx.beginPath(); ctx.moveTo(lx, y0); ctx.lineTo(lx, y0 + rowH * (records.length + 1)); ctx.stroke(); });

  return { data: cv.toDataURL('image/jpeg', 0.95), width: cv.width, height: cv.height };
}

async function exportPdf() {
  if (state.records.length < 2) { toast('记录不足 2 条，无法导出 PDF', true); return; }
  const light = T.light();
  busy(true, '正在生成 PDF…', '先渲染成绩明细表，再依次嵌入 18 张图表');
  try {
    const pages = [];
    pages.push(drawTablePage(state.records, light));
    const all = C.SCORE_CHARTS.concat(C.RANK_CHARTS);
    for (let i = 0; i < all.length; i++) {
      const spec = all[i];
      busy(true, '正在生成 PDF…', '图表 ' + (i + 1) + ' / ' + all.length + '：' + spec.label);
      let page = null;
      if (C.effectiveCount(spec, state.records) >= 2) {
        page = C.renderExportImage(spec, state.records, light, 1500, 760);
      } else {
        page = drawPlaceholderPage(spec, light, 1500, 760);
      }
      pages.push(page);
    }
    const path = await inv('export_pdf', { pages: pages });
    busy(false);
    toast('已导出 PDF：' + path);
  } catch (e) {
    busy(false);
    toast('PDF 导出失败：' + e, true);
  }
}

function drawPlaceholderPage(spec, p, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = p.text;
  ctx.font = '600 30px "Microsoft YaHei"';
  const t1 = spec.label;
  ctx.fillText(t1, 60, 70);
  ctx.fillStyle = p.text2;
  ctx.font = '22px "Microsoft YaHei"';
  ctx.fillText('该图表有效数据不足 2 条，未生成折线', 60, h / 2);
  return { data: cv.toDataURL('image/jpeg', 0.92), width: w, height: h };
}

/* ------------------------------- CSV ------------------------------- */
async function exportCsv() {
  if (!state.records.length) { toast('还没有成绩记录', true); return; }
  try {
    const path = await inv('export_csv');
    toast('已导出 CSV：' + path);
  } catch (e) {
    toast(String(e).includes('取消') ? '已取消导出' : '导出失败：' + e, true);
  }
}

async function startImport() {
  try {
    const preview = await inv('choose_import_csv');
    state.importPreview = preview;
    const conflicts = preview.conflicts || [];
    const warnings = preview.warnings || [];
    let html = '<div style="font-size:13.5px;line-height:1.9">' +
      '共读取 <b>' + preview.rows.length + '</b> 条记录。' +
      (conflicts.length
        ? '<br/>其中 <b style="color:var(--danger)">' + conflicts.length + '</b> 条考试名称与现有数据重复：'
        : '<br/>没有重复的考试名称，可直接导入。');
    if (conflicts.length) {
      html += '<ul class="import-list">' + conflicts.slice(0, 12).map(n => '<li>' + n + '</li>').join('') +
        (conflicts.length > 12 ? '<li>… 等 ' + conflicts.length + ' 条</li>' : '') + '</ul>';
      html += '<div style="font-size:12.5px;color:var(--text2);margin-top:8px">请选择处理方式：<b>覆盖</b> = 用 CSV 中的值替换同名记录；<b>跳过</b> = 保留原有记录。</div>';
    }
    if (warnings.length) {
      html += '<div style="font-size:12.5px;color:var(--text2);margin-top:8px">提示：' +
        warnings.slice(0, 5).join('；') + '</div>';
    }
    html += '</div>';
    $('importBody').innerHTML = html;
    $('importFoot').querySelector('#btnImportSkip').hidden = conflicts.length === 0;
    $('importFoot').querySelector('#btnImportOverwrite').hidden = conflicts.length === 0;
    $('importFoot').querySelector('#btnImportOverwrite').textContent = conflicts.length ? '覆盖重复并导入' : '导入';
    openOverlay('ovImport');
  } catch (e) {
    toast(String(e).includes('取消') ? '已取消导入' : '导入失败：' + e, true);
  }
}

async function commitImport(mode) {
  if (!state.importPreview) return;
  try {
    state.records = await inv('commit_import', { rows: state.importPreview.rows, mode: mode });
    closeOverlay('ovImport');
    state.importPreview = null;
    renderChart();
    toast('导入完成，当前共 ' + state.records.length + ' 条记录');
  } catch (e) {
    toast('导入失败：' + e, true);
  }
}

/* ------------------------------- 事件绑定 ------------------------------- */
function bindEvents() {
  $('sideNav').addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'add') openForm('add', null);
    else if (act === 'csv') exportCsv();
    else if (act === 'png') savePng();
    else if (act === 'pdf') exportPdf();
    else if (act === 'import') startImport();
  });

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const kind = tab.dataset.main;
      if (kind === state.kind) return;
      state.kind = kind;
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
      renderSubtabs();
      renderChart();
    });
  });

  $('btnTheme').addEventListener('click', () => {
    T.toggle();
    syncThemeButton();
    renderChart();
  });

  $('btnTable').addEventListener('click', () => {
    renderTable();
    openOverlay('ovTable');
  });

  document.querySelectorAll('[data-close]').forEach(b => {
    b.addEventListener('click', () => closeOverlay(b.dataset.close));
  });
  document.querySelectorAll('.overlay').forEach(ov => {
    ov.addEventListener('click', e => { if (e.target === ov) closeOverlay(ov.id); });
  });

  $('btnFormSave').addEventListener('click', submitForm);
  $('panelClose').addEventListener('click', closePanel);
  $('btnRemarkSave').addEventListener('click', saveRemark);
  $('btnRemarkCancel').addEventListener('click', closePanel);

  $('btnImportSkip').addEventListener('click', () => commitImport('skip'));
  $('btnImportOverwrite').addEventListener('click', () => commitImport('overwrite'));
  $('confirmYes').addEventListener('click', () => answerConfirm(true));
  $('confirmNo').addEventListener('click', () => answerConfirm(false));

  window.addEventListener('resize', resizeChart);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if ($('ovConfirm').classList.contains('open')) { answerConfirm(false); return; }
      if ($('panel').classList.contains('open')) closePanel();
      document.querySelectorAll('.overlay.open').forEach(ov => closeOverlay(ov.id));
    }
  });
}

function updateSideFoot() {
  const el = document.querySelector('.side-foot');
  if (el) el.textContent = 'v1.0.0 · 共 ' + state.records.length + ' 条记录 · 纯本地';
}

/* ------------------------------- 启动 ------------------------------- */
async function boot() {
  T.init();
  syncThemeButton();
  bindEvents();
  renderSubtabs();
  try {
    state.records = await inv('get_records');
    updateSideFoot();
    renderChart();
  } catch (e) {
    toast('读取数据失败：' + e, true);
    showEmpty('读取数据失败', String(e));
  }
}

document.addEventListener('DOMContentLoaded', boot);

/* 供自检/调试调用的入口（不影响正常使用） */
window.STApp = {
  state, openPanel, openForm, renderTable, renderChart, openOverlay, closeOverlay,
  savePng, exportPdf, exportCsv, startImport, saveRemark, submitForm, currentSpec, askConfirm
};
