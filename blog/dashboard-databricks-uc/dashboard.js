import '../blog.js';
import { t, esc } from '../blog.js';
import * as d3 from 'd3';

// ---------------------------------------------------------------- shared data
const INK = '#9aa3b8', LINE = 'rgba(255,255,255,.12)', C1 = '#22d3ee', C2 = '#a78bfa', C3 = '#fb7185', C4 = '#fbbf24';
let DATA = null;

async function load() {
  if (DATA) return DATA;
  const [raw, div] = await Promise.all([fetch('/data/sinan_sp.json').then(r => r.json()), fetch('/data/geo/divisoes_sp.json').then(r => r.json())]);
  DATA = raw.map(m => ({ name: m.name, pop: m.pop || 0, series: m.series, casos: d3.sum(m.series.dengue || []), drs: +(div.mun[m.code]?.drs || 0) })).filter(r => r.drs);
  DATA.drsNames = div.drs;
  return DATA;
}

// ---------------------------------------------------------------- widget 1: row filter + column mask + object grant, live
const ROLES = [
  { id: 'estado', n: ['Diretoria estadual', 'State directorate'], g: 'saude_estado', note: ['Grupo com acesso total: o filtro devolve TRUE e a máscara não age.', 'Full-access group: the filter returns TRUE and the mask does nothing.'] },
  { id: 'drs7', n: ['Analista da DRS Campinas', 'Campinas DRS analyst'], g: 'analistas_drs', drs: 7, note: ['Está em acesso_drs com drs_id = 7: vê só os municípios da DRS Campinas e contagens abaixo de 5 viram NULL.', 'Listed in acesso_drs with drs_id = 7: sees only the Campinas DRS municipalities, and counts below 5 become NULL.'] },
  { id: 'drs1', n: ['Analista da Grande São Paulo', 'Greater São Paulo analyst'], g: 'analistas_drs', drs: 1, note: ['Mesma política, outra linha na tabela de acesso: outra fatia dos mesmos dados.', 'Same policy, another row in the access table: a different slice of the same data.'] },
  { id: 'none', n: ['Estagiário (sem GRANT)', 'Intern (no GRANT)'], g: '—', denied: true, note: ['Sem SELECT na tabela: nem a consulta roda. É a segurança de objeto (OLS), e vem antes de qualquer filtro.', 'No SELECT on the table: the query does not even run. That is object-level security (OLS), and it comes before any filter.'] },
];

function govWidget(root) {
  let role = 'drs7';
  root.innerHTML = `<div class="tabs" id="roles"></div><p class="hint" id="rnote"></p>
    <div class="two"><div><div id="gtab"></div></div><div><svg id="gchart" viewBox="0 0 400 300" style="width:100%;height:auto"></svg></div></div>
    <p class="hint" id="gsql"></p>`;
  const draw = () => {
    const r = ROLES.find(x => x.id === role);
    root.querySelector('#roles').innerHTML = ROLES.map(x => `<button class="tab" data-r="${x.id}" aria-selected="${x.id === role}">${esc(t(...x.n))}</button>`).join('');
    root.querySelector('#rnote').innerHTML = `<b>${esc(r.g)}</b> · ${esc(t(...r.note))}`;
    const box = root.querySelector('#gtab'), svg = d3.select(root.querySelector('#gchart'));
    svg.selectAll('*').remove();
    if (r.denied) {
      box.innerHTML = `<pre><code>[INSUFFICIENT_PERMISSIONS] User does not have SELECT\non table gov.saude.casos_dengue_municipio.</code></pre>`;
      svg.append('text').attr('x', 200).attr('y', 150).attr('text-anchor', 'middle').attr('fill', C3).attr('font-size', 14).text(t('Nenhum dado devolvido', 'No data returned'));
      root.querySelector('#gsql').innerHTML = '';
      return;
    }
    // the same two functions that the SQL on this page defines, evaluated in the browser
    const filtro = row => r.id === 'estado' || row.drs === r.drs;
    const mascara = n => (r.id === 'estado' || n >= 5 ? n : null);
    const rows = DATA.filter(filtro).map(x => ({ ...x, casos_vis: mascara(x.casos) }));
    const top = rows.slice().sort((a, b) => b.casos - a.casos).slice(0, 8);
    box.innerHTML = `<table><thead><tr><th>${t('município', 'municipality')}</th><th>DRS</th><th class="n">${t('casos', 'cases')}</th></tr></thead><tbody>${top.map(x => `<tr><td>${esc(x.name)}</td><td>${x.drs}</td><td class="n">${x.casos_vis ?? '<span style="color:#fb7185">NULL</span>'}</td></tr>`).join('')}</tbody></table>
      <p class="hint">${t('linhas visíveis', 'visible rows')}: <b>${rows.length}</b> ${t('de', 'of')} ${DATA.length} · ${t('casos de dengue (soma de 52 semanas)', 'dengue cases (52-week sum)')}</p>`;
    // chart: total cases per DRS among visible rows
    const byDrs = d3.rollups(rows, v => d3.sum(v, x => x.casos), x => x.drs).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const x = d3.scaleLinear([0, d3.max(byDrs, d => d[1])], [120, 380]), y = d3.scaleBand(byDrs.map(d => d[0]), [14, 280]).padding(.3);
    svg.selectAll('rect').data(byDrs).join('rect').attr('x', 120).attr('y', d => y(d[0])).attr('height', y.bandwidth()).attr('rx', 4).attr('width', d => x(d[1]) - 120).attr('fill', C1).attr('fill-opacity', .75);
    svg.selectAll('.lb').data(byDrs).join('text').attr('x', 114).attr('y', d => y(d[0]) + y.bandwidth() / 2 + 4).attr('text-anchor', 'end').attr('fill', INK).attr('font-size', 10).text(d => (DATA.drsNames[d[0]] || '').slice(0, 20));
    svg.selectAll('.vl').data(byDrs).join('text').attr('x', d => x(d[1]) + 4).attr('y', d => y(d[0]) + y.bandwidth() / 2 + 4).attr('fill', '#d9e1f5').attr('font-size', 10).text(d => d3.format(',')(d[1]));
    root.querySelector('#gsql').innerHTML = `${t('O gráfico é desenhado só com as linhas que sobraram. O mesmo acontece no app: o D3 nunca vê o que o Unity Catalog não devolveu.', 'The chart is drawn only from the rows that survive. The same happens in the app: D3 never sees what Unity Catalog did not return.')}`;
  };
  root.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { role = b.dataset.r; draw(); } });
  document.addEventListener('blanglang', draw);
  draw();
}

// ---------------------------------------------------------------- widget 2: cost calculator
const PRICES = { pro: 14, ppu: 24, f64res: 5003, f64payg: 8410 };   // US list prices as reported by 2026 guides; editable below
// fixed, explicit rates: US$ 1 = R$ 5.80 (Portuguese readers); R$ 7.00 = EUR 1, hence US$ 1 = EUR 5.80 / 7.00 (Spanish readers)
const BRL_PER_USD = 5.8, BRL_PER_EUR = 7;
const CUR = () => { const l = document.documentElement.dataset.l; return l === 'pt' ? { c: 'BRL', s: 'R$', k: BRL_PER_USD, loc: 'pt-BR' } : l === 'es' ? { c: 'EUR', s: '€', k: BRL_PER_USD / BRL_PER_EUR, loc: 'es-ES' } : null; };
const LOC = { pt: 'pt-BR', es: 'es-ES' };
const num = (v, loc) => new Intl.NumberFormat(loc || LOC[document.documentElement.dataset.l] || 'en-US', { maximumFractionDigits: v < 10 ? 2 : 0, useGrouping: 'always' }).format(v);
const local = v => { const c = CUR(); return c ? `${c.s} ${num(v * c.k, c.loc)}` : ''; };
const usd = v => { const l = document.documentElement.dataset.l; return l === 'pt' ? `US$ ${num(v, 'pt-BR')}` : `US$${num(v)}`; };
// <span class="usd" data-v="14"> becomes "US$ 14 (R$ 81)" / "US$14 (€ 12)" / "US$14" depending on the language
const fillPrices = () => document.querySelectorAll('.usd').forEach(e => { const v = +e.dataset.v, c = local(v); e.textContent = c ? `${usd(v)} (${c})` : usd(v); });
document.addEventListener('blanglang', fillPrices); fillPrices();

function costWidget(root) {
  const P = { devs: 30, viewers: 300, pro: PRICES.pro, ppu: PRICES.ppu, f64: PRICES.f64res, f64p: PRICES.f64payg, dbu: 0.7, wh: 4, hours: 10, days: 22, appDbu: 0.5 };
  const F = [
    ['devs', ['Desenvolvedores (licença Pro)', 'Developers (Pro licence)'], 1], ['viewers', ['Leitores do dashboard', 'Dashboard viewers'], 10],
    ['pro', ['Power BI Pro, US$/usuário/mês', 'Power BI Pro, US$/user/month'], .5], ['ppu', ['Premium por usuário, US$/usuário/mês', 'Premium Per User, US$/user/month'], .5],
    ['f64', ['Capacidade F64 reservada 1 ano, US$/mês', 'F64 capacity, 1-year reserved, US$/month'], 50], ['f64p', ['Capacidade F64 sob demanda, US$/mês', 'F64 capacity, pay-as-you-go, US$/month'], 50],
    ['dbu', ['Databricks: US$ por DBU (SQL serverless)', 'Databricks: US$ per DBU (serverless SQL)'], .05], ['wh', ['Warehouse: DBU/hora (2X-Small = 4)', 'Warehouse: DBU/hour (2X-Small = 4)'], 2],
    ['hours', ['Horas ligado por dia útil', 'Hours on per working day'], 1], ['days', ['Dias úteis por mês', 'Working days per month'], 1],
    ['appDbu', ['App: DBU/hora (médio = 0,5)', 'App: DBU/hour (medium = 0.5)'], .5]
  ];
  root.innerHTML = `<div class="fields" id="cf"></div><svg id="cc" viewBox="0 0 560 320" style="width:100%;height:auto"></svg><div id="ct"></div>`;
  const cf = root.querySelector('#cf');
  const build = () => { cf.innerHTML = F.map(([k, l, s]) => `<label>${esc(t(...l))}<input type="number" min="0" step="${s}" value="${P[k]}" data-k="${k}"></label>`).join(''); };
  const model = v => {
    const pbi = { A: P.f64 + P.devs * P.pro, B: P.f64p + P.devs * P.pro, C: P.devs * P.ppu + v * P.ppu, D: (P.devs + v) * P.pro };
    const dbx = P.wh * P.dbu * P.hours * P.days + P.appDbu * P.dbu * 730;   // warehouse hours + an always-on app
    return { ...pbi, dbx };
  };
  const draw = () => {
    const svg = d3.select(root.querySelector('#cc')); svg.selectAll('*').remove();
    const xs = d3.range(0, 1001, 20), ser = [['A', C1, t('Premium (F64 reservada) + devs Pro', 'Premium (reserved F64) + Pro devs')], ['B', C2, t('Premium (F64 sob demanda) + devs Pro', 'Premium (F64 pay-as-you-go) + Pro devs')], ['C', C4, t('Premium por usuário (todos)', 'Premium Per User (everyone)')], ['D', C3, t('Pro para todos', 'Pro for everyone')], ['dbx', '#34d399', t('Databricks (app + SQL serverless)', 'Databricks (app + serverless SQL)')]];
    const ymax = d3.max(xs, v => d3.max(ser, s => model(v)[s[0]]));
    const x = d3.scaleLinear([0, 1000], [56, 548]), y = d3.scaleLinear([0, ymax * 1.05], [280, 14]);
    const g = (sel, call) => svg.append('g').attr('transform', sel).call(call).call(a => { a.selectAll('text').attr('fill', INK); a.selectAll('line,path').attr('stroke', LINE); });
    g('translate(0,280)', d3.axisBottom(x).ticks(6)); g('translate(56,0)', d3.axisLeft(y).ticks(5).tickFormat(d => '$' + d3.format('.2s')(d)));
    svg.append('text').attr('x', 300).attr('y', 312).attr('fill', INK).attr('font-size', 10).attr('text-anchor', 'middle').text(t('leitores do dashboard', 'dashboard viewers'));
    ser.forEach(([k, c]) => svg.append('path').attr('d', d3.line().x(v => x(v)).y(v => y(model(v)[k]))(xs)).attr('fill', 'none').attr('stroke', c).attr('stroke-width', 2.2));
    svg.append('line').attr('x1', x(P.viewers)).attr('x2', x(P.viewers)).attr('y1', 14).attr('y2', 280).attr('stroke', '#fff').attr('stroke-dasharray', '3 4').attr('opacity', .5);
    const m = model(P.viewers), cu = CUR();
    root.querySelector('#ct').innerHTML = `<table><thead><tr><th>${t('Cenário', 'Scenario')} (${P.viewers} ${t('leitores', 'viewers')}, ${P.devs} devs)</th><th class="n">US$/${t('mês', 'month')}</th>${cu ? `<th class="n">${cu.s}/${t('mês', 'month')}</th>` : ''}<th class="n">US$/${t('ano', 'year')}</th>${cu ? `<th class="n">${cu.s}/${t('ano', 'year')}</th>` : ''}</tr></thead><tbody>${ser.map(([k, c, l]) => `<tr><td><span style="color:${c}">●</span> ${esc(l)}</td><td class="n">${num(m[k])}</td>${cu ? `<td class="n">${num(m[k] * cu.k, cu.loc)}</td>` : ''}<td class="n">${num(m[k] * 12)}</td>${cu ? `<td class="n">${num(m[k] * 12 * cu.k, cu.loc)}</td>` : ''}</tr>`).join('')}</tbody></table>${cu ? `<p class="hint">${cu.c === 'BRL' ? 'Câmbio fixo: US$ 1 = R$ 5,80.' : 'Cambio fijo: R$ 7,00 = € 1, con US$ 1 = R$ 5,80, es decir US$ 1 ≈ € 0,83.'}</p>` : ''}`;
  };
  cf.addEventListener('input', e => { const i = e.target.closest('[data-k]'); if (!i) return; P[i.dataset.k] = Math.max(0, +i.value || 0); draw(); });
  document.addEventListener('blanglang', () => { build(); draw(); });
  build(); draw();
}


// ---------------------------------------------------------------- widget 3: from dragging fields to code
// Each "field well" choice below changes (1) the SQL on the metric view, (2) the D3 code and (3) the chart. The chart is drawn by running the displayed code.
const PAL = [C1, C2, C3, C4];
const DIS = ['dengue', 'chikungunya', 'zika', 'leptospirosis'];
const PORTE = ['<20k', '20–100k', '100–500k', '500k+'];
const porte = r => PORTE[r.pop < 2e4 ? 0 : r.pop < 1e5 ? 1 : r.pop < 5e5 ? 2 : 3];
const DIMS = { drs: { mv: 'DRS', key: r => DATA.drsNames[r.drs] }, porte: { mv: 'Porte', key: porte } };
const MEAS = {
  casos: { mv: 'Casos', n: ['Casos', 'Cases'], f: rs => d3.sum(rs, r => r.casos), g: ['SUM(casos)', 'DAX: Casos = SUM(fato[casos])'] },
  incidencia: { mv: 'Incidência', n: ['Incidência por 100 mil', 'Incidence per 100k'], f: rs => d3.sum(rs, r => r.casos) / d3.sum(rs, r => r.pop) * 1e5 },
  populacao: { mv: 'População', n: ['População', 'Population'], f: rs => d3.sum(rs, r => r.pop) },
};
const q = (a, b) => t(a, b);

function barCode(dim, meas) {
  return `// ${q('1. DADOS: cada linha do resultado da consulta vira um objeto', '1. DATA: every row of the query result becomes an object')} { ${dim}, ${meas} }
const data = rows;   // ${q('no app', 'in the app')}: const { data } = useAnalyticsQuery('${dim}_${meas}', {});

// ${q('2. ESCALAS: o campo vira posição', '2. SCALES: the field becomes a position')}
//    ${q('medida (Valores)', 'measure (Values)')}  -> ${q('comprimento da barra', 'bar length')}   -> scaleLinear
//    ${q('dimensão (Eixo)', 'dimension (Axis)')} -> ${q('uma faixa por categoria', 'one band per category')} -> scaleBand
const x = d3.scaleLinear([0, d3.max(data, d => d.${meas})], [120, 500]);
const y = d3.scaleBand(data.map(d => d.${dim}), [10, 280]).padding(0.25);

// ${q('3. MARCAS: um retângulo por linha. É o "visual" que você arrastava, agora escrito', '3. MARKS: one rectangle per row. It is the visual you used to drag, now written out')}
svg.selectAll('rect').data(data).join('rect')
  .attr('x', 120)
  .attr('y', d => y(d.${dim}))
  .attr('width', d => x(d.${meas}) - 120)
  .attr('height', y.bandwidth())
  .attr('fill', PAL[0]);

// ${q('4. RÓTULOS: o nome da categoria e o valor', '4. LABELS: the category name and the value')}
svg.selectAll('.c').data(data).join('text').attr('x', 114).attr('y', d => y(d.${dim}) + y.bandwidth() / 2 + 4)
  .attr('text-anchor', 'end').text(d => d.${dim});
svg.selectAll('.v').data(data).join('text').attr('x', d => x(d.${meas}) + 6).attr('y', d => y(d.${dim}) + y.bandwidth() / 2 + 4)
  .text(d => d3.format(',.0f')(d.${meas}));`;
}

function lineCode(meas, legend) {
  return `// ${q('1. DADOS: uma linha por semana', '1. DATA: one row per week')}${legend ? q(' e por agravo', ' and per disease') : ''}: { semana, ${legend ? 'agravo, ' : ''}${meas} }
const data = rows;   // ${q('no app', 'in the app')}: const { data } = useAnalyticsQuery('${meas}_por_semana', {});

// ${q('2. ESCALAS: semana (Eixo) -> posição X; medida (Valores) -> posição Y', '2. SCALES: week (Axis) -> X position; measure (Values) -> Y position')}
const x = d3.scaleLinear([1, 52], [50, 510]);
const y = d3.scaleLinear([0, d3.max(data, d => d.${meas})], [270, 14]);
const line = d3.line().x(d => x(d.semana)).y(d => y(d.${meas}));
${legend ? `
// ${q('3. LEGENDA: o campo da legenda vira uma cor e uma linha por grupo', '3. LEGEND: the legend field becomes a colour and one line per group')}
const groups = d3.group(data, d => d.agravo);        // Map { 'dengue' => [...], 'zika' => [...] }
const color = d3.scaleOrdinal([...groups.keys()], PAL);
svg.selectAll('path.s').data(groups).join('path').attr('class', 's')
  .attr('d', ([, rowsOfGroup]) => line(rowsOfGroup)).attr('fill', 'none').attr('stroke', ([k]) => color(k)).attr('stroke-width', 2.2);
svg.selectAll('.lg').data(groups.keys()).join('text').attr('x', 56).attr('y', (k, i) => 24 + i * 14).style('fill', k => color(k)).text(k => k);` : `
// ${q('3. MARCAS: uma única linha, sem legenda', '3. MARKS: a single line, no legend')}
svg.append('path').attr('d', line(data)).attr('fill', 'none').attr('stroke', PAL[0]).attr('stroke-width', 2.2);`}

// ${q('4. EIXOS', '4. AXES')}
svg.append('g').attr('transform', 'translate(0,270)').call(d3.axisBottom(x).ticks(8));
svg.append('g').attr('transform', 'translate(50,0)').call(d3.axisLeft(y).ticks(5, '~s'));`;
}

function fieldWidget(root) {
  const S = { v: 'bar', dim: 'drs', meas: 'casos', legend: true };
  root.innerHTML = `<div class="tabs" id="fv"></div><div class="fields" id="ff"></div><svg class="gsvg" id="fs" viewBox="0 0 520 300" style="width:100%;height:auto"></svg><div id="fx"></div>`;
  const draw = () => {
    if (S.v === 'line' && S.meas === 'populacao') S.meas = 'casos';
    const isBar = S.v === 'bar', dimK = DIMS[S.dim], mK = MEAS[S.meas];
    root.querySelector('#fv').innerHTML = [['bar', t('Barras', 'Bars')], ['line', t('Linhas', 'Lines')]].map(([k, n]) => `<button class="tab" data-v="${k}" aria-selected="${S.v === k}">${n}</button>`).join('');
    const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
    root.querySelector('#ff').innerHTML =
      (isBar ? `<label>${t('Eixo (dimensão)', 'Axis (dimension)')}<select data-f="dim">${opt({ drs: 'DRS', porte: t('Porte do município', 'Municipality size') }, S.dim)}</select></label>`
             : `<label>${t('Legenda', 'Legend')}<select data-f="legend">${opt({ 1: t('Agravo (uma linha por agravo)', 'Disease (one line per disease)'), 0: t('Sem legenda (só dengue)', 'No legend (dengue only)') }, S.legend ? 1 : 0)}</select></label>`)
      + `<label>${t('Valores (medida)', 'Values (measure)')}<select data-f="meas">${opt(Object.fromEntries(Object.entries(MEAS).filter(([k]) => isBar || k !== 'populacao').map(([k, v]) => [k, t(...v.n)])), S.meas)}</select></label>`;

    // the rows a SQL warehouse would return for the query shown below
    let rows;
    if (isBar) {
      rows = d3.rollups(DATA, rs => mK.f(rs), r => dimK.key(r)).map(([k, v]) => ({ [S.dim]: k, [S.meas]: v }));
      rows = S.dim === 'porte' ? rows.sort((a, b) => PORTE.indexOf(a.porte) - PORTE.indexOf(b.porte)) : rows.sort((a, b) => b[S.meas] - a[S.meas]).slice(0, 10);
    } else {
      const pop = d3.sum(DATA, r => r.pop), list = S.legend ? DIS : ['dengue'];
      rows = list.flatMap(d => d3.range(52).map(i => { const c = d3.sum(DATA, r => (r.series[d] || [])[i] || 0); return { semana: i + 1, ...(S.legend ? { agravo: d } : {}), [S.meas]: S.meas === 'casos' ? c : c / pop * 1e5 }; }));
    }
    const code = isBar ? barCode(S.dim, S.meas) : lineCode(S.meas, S.legend);
    const svg = d3.select(root.querySelector('#fs')); svg.selectAll('*').remove();
    try { new Function('d3', 'svg', 'rows', 'PAL', code)(d3, svg, rows, PAL); } catch (e) { svg.append('text').attr('y', 20).attr('fill', C3).text(e.message); }

    const sql = isBar
      ? `-- ${t('metric view: a regra da medida mora na view, a consulta só escolhe campos', 'metric view: the measure rule lives in the view, the query just picks fields')}
SELECT \`${dimK.mv}\` AS ${S.dim}, MEASURE(\`${mK.mv}\`) AS ${S.meas}
FROM gov.saude.mv_dengue
GROUP BY ALL
ORDER BY ${S.dim === 'porte' ? S.dim : S.meas + ' DESC'}${S.dim === 'porte' ? '' : '\nLIMIT 10'}`
      : `-- ${t('materialized view: semana × agravo já resumidos e atualizados em agendamento', 'materialized view: week × disease already summarised and refreshed on a schedule')}
SELECT semana, ${S.legend ? 'agravo, ' : ''}${S.meas === 'casos' ? 'SUM(casos) AS casos' : 'SUM(casos) / MAX(populacao) * 100000 AS incidencia'}
FROM gov.saude.mv_casos_semana
${S.legend ? '' : "WHERE agravo = 'dengue'\n"}GROUP BY ALL
ORDER BY semana`;
    root.querySelector('#fx').innerHTML = `<h4>${t('1 · A consulta (o que você arrastaria para os poços de campo)', '1 · The query (what you would drag into the field wells)')}</h4><pre><code>${esc(sql)}</code></pre>
      <h4>${t('2 · O código D3 (é exatamente este texto que desenhou o gráfico acima)', '2 · The D3 code (this exact text drew the chart above)')}</h4><pre><code>${esc(code)}</code></pre>
      <h4>${t('3 · A primeira linha do resultado, como o código a recebe', '3 · The first row of the result, as the code receives it')}</h4><pre><code>${esc(JSON.stringify(rows[0]))}</code></pre>`;
  };
  root.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { S.v = b.dataset.v; draw(); } });
  root.addEventListener('change', e => { const f = e.target.closest('[data-f]'); if (!f) return; if (f.dataset.f === 'legend') S.legend = f.value === '1'; else S[f.dataset.f] = f.value; draw(); });
  document.addEventListener('blanglang', draw);
  draw();
}

(async function () {
  try { await load(); } catch { document.querySelectorAll('.wload').forEach(e => { e.textContent = 'Could not load the data.'; }); return; }
  govWidget(document.getElementById('gov'));
  fieldWidget(document.getElementById('fields'));
  costWidget(document.getElementById('cost'));
})();
