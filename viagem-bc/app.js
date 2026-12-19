/* BC 2026/27 — PWA do roteiro. Sem backend: dados em data.json, escolhas no localStorage. */
'use strict';

const LS_KEY = 'bc2627-v1';
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WD_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const TIPOS = {
  restaurante: { nome: 'Restaurante', cor: '#e4572e', emoji: '🍽️' },
  cafe:        { nome: 'Café',        cor: '#9c5a2b', emoji: '☕' },
  atracao:     { nome: 'Atração',     cor: '#7b2cbf', emoji: '🎡' },
  praia:       { nome: 'Praia',       cor: '#0096c7', emoji: '🏖️' },
  parque:      { nome: 'Parque',      cor: '#2a9d8f', emoji: '🌳' },
  compras:     { nome: 'Compras',     cor: '#e09b00', emoji: '🛍️' },
  hospedagem:  { nome: 'Hospedagem',  cor: '#222222', emoji: '🏠' }
};
const CAMADAS = [
  { nome: 'Restaurantes', tipos: ['restaurante'], cor: 'ff2e57e4' },
  { nome: 'Cafés', tipos: ['cafe'], cor: 'ff2b5a9c' },
  { nome: 'Atrações', tipos: ['atracao'], cor: 'ffbf2c7b' },
  { nome: 'Praias e parques', tipos: ['praia', 'parque'], cor: 'ffc79600' },
  { nome: 'Compras', tipos: ['compras'], cor: 'ff009be0' }
];

let D = null;          // data.json
let S = {};            // estado salvo
let PL = {};           // lugares por id
let map = null, mapLayer = null;
const ui = { comer: { cozinha: '', prime: '', feriado: false, dia: '', cidade: '' }, mapa: { dia: '', prime: '', tipos: null }, editHoras: false, gsFaltam: false };

/* ---------- utilidades ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n0 = (v) => Math.round(Number(v) || 0).toLocaleString('pt-BR');
const numIn = (v) => { if (v === '' || v == null) return null; const s = String(v).trim(); const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isNaN(n) ? null : n; };
const ddmm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const wdOf = (iso) => new Date(iso + 'T12:00:00').getDay();
const enc = encodeURIComponent;

function agora() {
  const q = new URLSearchParams(location.search).get('hoje');
  if (q) { const d = new Date(q.length <= 10 ? q + 'T09:00:00' : q); if (!isNaN(d)) return d; }
  return new Date();
}
function isoLocal(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function hhmmNow(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- estado ---------- */
function loadState() {
  try { S = JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch { S = {}; }
  for (const k of ['feito', 'real', 'cen', 'salvos', 'voucher', 'preco', 'diaEdit', 'betoHora', 'betoFeito']) S[k] = S[k] || {};
  S.tema = S.tema || 'auto';
  S.origem = S.origem || 'hospedagem';
  if (S.rateio == null) S.rateio = 0;
  if (!Array.isArray(S.check)) S.check = null;
}
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { toast('Não foi possível salvar no aparelho'); } }

/* ---------- dados resolvidos ---------- */
function cen(k) { return S.cen[k] || D.cenarios[k].padrao; }
function primeOn() { return cen('prime') === 'com'; }

function lugar(id) {
  if (id === 'hospedagem') return hospLugar();
  const base = PL[id]; if (!base) return null;
  const o = S.preco[id] || {};
  return { ...base, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) };
}
function hosp() { return S.hosp || { ...D.meta.hospedagemPadrao }; }
function hospLugar() {
  const h = hosp();
  return { id: 'hospedagem', nome: h.nome || 'Hospedagem', tipo: 'hospedagem', endereco: h.endereco, lat: h.lat, lng: h.lng, prime: { tem: false }, semMapa: h.lat == null };
}

function resolveDay(d) {
  let r = { ...d };
  if (d.blocoPorCenario) {
    const blocoId = d.blocoPorCenario.opcoes[cen(d.blocoPorCenario.cenario)];
    r = { ...d, ...D.blocos[blocoId], blocoId, cenarioDia: d.blocoPorCenario.cenario };
  }
  r.wd = wdOf(d.id);
  return r;
}
function dias() { return D.dias.map(resolveDay); }
function diaById(id) { const d = D.dias.find((x) => x.id === id); return d ? resolveDay(d) : null; }

function dayGas(day) {
  const e = S.diaEdit[day.id] || {};
  if (day.gasolinaCenario) {
    if (cen('pomerode') === 'carona') return Number(S.rateio) || 0;
    return e.gasolina ?? day.gasolinaCenario.carro;
  }
  return e.gasolina ?? day.gasolina ?? 0;
}
function dayPed(day) {
  const e = S.diaEdit[day.id] || {};
  return (day.pedagio || 0) + (e.estacionamento ?? day.estacionamento ?? 0);
}

/* Prime: vale para este lugar neste dia? */
function primeStatus(l, day) {
  if (!l || !l.prime || !l.prime.tem) return { tem: false, ok: false, txt: 'Sem Prime' };
  if (!D.prime.cidadesCobertas.includes(l.cidade)) return { tem: true, ok: false, txt: 'Prime não cobre ' + l.cidade };
  if (!day) return { tem: true, ok: true, txt: l.prime.horario };
  if (l.prime.dias && !l.prime.dias.includes(day.wd)) return { tem: true, ok: false, txt: 'Prime não vale na ' + WD_LONG[day.wd] };
  if (day.feriado) {
    if (l.prime.feriado === 'nao') return { tem: true, ok: false, txt: 'Prime não aceita em feriado' };
    if (l.prime.feriado !== 'sim') return { tem: true, ok: true, warn: true, txt: 'Feriado: aceite do Prime não informado, confirmar' };
  }
  return { tem: true, ok: true, txt: 'Prime vale hoje · ' + (l.prime.horario || '') };
}

function attPrecos(l) {
  const sem = l.precoSemPrime ?? 0;
  const com = l.precoComPrime ?? sem;
  return { sem: Number(sem) || 0, com: Number(com) || 0 };
}

function calcDay(day, comPrime) {
  const r = { comida: 0, comidaBruta: 0, atr: 0, atrBruta: 0, gas: dayGas(day), ped: dayPed(day), usos: [], foraSoma: 0 };
  for (const ref of day.refeicoes || []) {
    const l = lugar(ref.principal); if (!l) continue;
    const preco = Number(l.preco) || 0;
    if (ref.soma === false) { r.foraSoma += preco; continue; }
    r.comidaBruta += preco;
    const st = primeStatus(l, day);
    if (comPrime && st.ok && l.economiaPrime) { r.comida += preco - l.economiaPrime; r.usos.push({ id: l.id, nome: l.nome, eco: Number(l.economiaPrime) || 0, dia: day.id }); }
    else r.comida += preco;
  }
  for (const a of day.atracoes || []) {
    if (a.soma === false) continue;
    const l = lugar(a.lugar); if (!l) continue;
    const p = attPrecos(l);
    r.atrBruta += p.sem;
    const st = primeStatus(l, day);
    if (comPrime && st.ok && p.com < p.sem) { r.atr += p.com; r.usos.push({ id: l.id, nome: l.nome, eco: p.sem - p.com, dia: day.id }); }
    else r.atr += p.sem;
  }
  r.total = r.comida + r.atr + r.gas + r.ped;
  return r;
}

function calcTotais(comPrime) {
  const t = { comida: 0, atr: 0, gas: 0, ped: 0, assinatura: comPrime ? D.prime.assinatura : 0, usos: [], porDia: [] };
  for (const d of dias()) {
    const c = calcDay(d, comPrime);
    t.comida += c.comida; t.atr += c.atr; t.gas += c.gas; t.ped += c.ped; t.usos.push(...c.usos); t.porDia.push({ d, c });
  }
  t.total = t.comida + t.atr + t.gas + t.ped + t.assinatura;
  return t;
}

function duplicadosPrime() {
  const usos = calcTotais(true).usos; const m = {};
  for (const u of usos) (m[u.id] = m[u.id] || []).push(u.dia);
  return Object.entries(m).filter(([, ds]) => ds.length > 1).map(([id, ds]) => ({ id, nome: lugar(id).nome, dias: ds }));
}

function breakEven() {
  const usos = calcTotais(true).usos; let acc = 0;
  for (let i = 0; i < usos.length; i++) { acc += usos[i].eco; if (acc >= D.prime.assinatura) return { n: i + 1, uso: usos[i], acc }; }
  return null;
}

/* Em quais dias (cenário atual) o lugar aparece */
function diasDoLugar(id) {
  const out = [];
  for (const d of dias()) {
    let papel = null;
    for (const r of d.refeicoes || []) { if (r.principal === id) papel = 'principal'; else if (r.reserva === id && !papel) papel = 'reserva'; }
    if (!papel && (d.atracoes || []).some((a) => a.lugar === id)) papel = 'programa';
    if (!papel && (d.programacao || []).some((p) => p.lugar === id)) papel = 'programa';
    if (papel) out.push({ dia: d.id, papel });
  }
  return out;
}
function lugaresDoDia(d) {
  const s = new Set();
  (d.programacao || []).forEach((p) => p.lugar && s.add(p.lugar));
  (d.refeicoes || []).forEach((r) => { r.principal && s.add(r.principal); r.reserva && s.add(r.reserva); });
  (d.atracoes || []).forEach((a) => s.add(a.lugar));
  return [...s];
}

/* ---------- links Google / Waze ---------- */
const hasCoord = (l) => l && l.lat != null && l.lng != null;
function urlMaps(l) {
  if (l.place_id) return `https://www.google.com/maps/search/?api=1&query=${enc(l.nome)}&query_place_id=${enc(l.place_id)}`;
  if (hasCoord(l)) return `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${enc(l.nome + ' ' + (l.cidade || l.endereco || ''))}`;
}
function urlRota(l) {
  let u = 'https://www.google.com/maps/dir/?api=1';
  if (S.origem === 'hospedagem' && l.id !== 'hospedagem') {
    const h = hosp();
    if (h.lat != null && h.lng != null) u += `&origin=${h.lat},${h.lng}`;
    else if (h.endereco) u += `&origin=${enc(h.endereco)}`;
  }
  if (hasCoord(l)) u += `&destination=${l.lat},${l.lng}`;
  else u += `&destination=${enc(l.endereco || l.nome)}`;
  if (l.place_id) u += `&destination_place_id=${enc(l.place_id)}`;
  return u;
}
const urlWaze = (l) => `https://waze.com/ul?ll=${l.lat},${l.lng}&navigate=yes`;

function linkBtns(l, small = true) {
  if (!l || (l.semMapa && !(l.id === 'hospedagem' && l.endereco))) return '';
  const c = small ? ' small' : '';
  let h = `<a class="btn gm${c}" href="${urlMaps(l)}" target="_blank" rel="noopener">📍 Google Maps</a>`;
  h += `<a class="btn${c}" href="${urlRota(l)}" target="_blank" rel="noopener">🧭 Rota</a>`;
  if (hasCoord(l)) h += `<a class="btn waze${c}" href="${urlWaze(l)}" target="_blank" rel="noopener">🚗 Waze</a>`;
  return `<div class="btn-row">${h}</div>`;
}

/* ---------- componentes ---------- */
function primeBadge(l) {
  return l.prime && l.prime.tem ? '<span class="badge prime">★ Prime</span>' : '<span class="badge noprime">Sem Prime</span>';
}
function notaTxt(l) { return l.nota ? `⭐ ${String(l.nota).replace('.', ',')}${l.avaliacoes ? ` (${n0(l.avaliacoes)})` : ''}` : ''; }
function feriadoTxt(f) { return f === 'sim' ? 'Sim' : f === 'nao' ? 'Não' : 'Não informado'; }
function diasTxt(arr) {
  if (!arr) return 'conferir';
  if (arr.length === 7) return 'Todos os dias';
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => arr.includes(d)).map((d) => WD[d]).join(', ');
}

function voucherBox(l, day) {
  if (!l.prime || !l.prime.tem) return '';
  const usado = S.voucher[l.id];
  if (usado && usado !== day.id) return `<div class="alert bad">⚠️ Voucher Prime deste lugar já usado em ${ddmm(usado)}. Só existe 1 por estabelecimento no ano: aqui vai sem desconto.</div>`;
  return `<label class="check"><input type="checkbox" class="cb" data-act="voucher" data-id="${l.id}" data-dia="${day.id}" ${usado === day.id ? 'checked' : ''}><span>Usei o voucher Prime aqui</span></label>`;
}

function placeCard(l, day, papel, extraObs) {
  if (!l) return '';
  const st = primeStatus(l, day);
  const isRef = l.tipo === 'restaurante' || l.tipo === 'cafe';
  const preco = isRef ? Number(l.preco) || 0 : attPrecos(l).sem;
  let stHtml = '';
  if (st.tem) stHtml = st.ok ? `<span class="badge ${st.warn ? 'warn' : 'ok'}">${st.warn ? '⚠️' : '✅'} ${esc(st.txt)}</span>` : `<span class="badge bad">❌ ${esc(st.txt)}</span>`;
  return `<div class="card ${papel === 'reserva' ? 'sub' : ''}">
    <div class="muted small">${papel === 'reserva' ? 'Reserva' : esc(papel || '')}</div>
    <h3>${esc(l.nome)}</h3>
    <div class="muted small">${esc([l.cozinha, l.bairro, l.cidade].filter(Boolean).join(' · '))}</div>
    <div class="badges">${primeBadge(l)} ${stHtml} ${l.nota ? `<span class="badge">${notaTxt(l)}</span>` : ''}</div>
    ${l.prime && l.prime.tem ? `<div class="small"><b>Regra:</b> ${esc(l.prime.regra)}</div>` : ''}
    ${isRef ? `<div class="kv"><span>Preço médio p/ 2</span><b>${preco ? brl(preco) : 'preencher'}</b></div>` : ''}
    ${isRef && l.economiaPrime ? `<div class="kv"><span>Economia com Prime</span><b class="neg">− ${brl(l.economiaPrime)}</b></div>` : ''}
    ${l.reservar ? '<div class="alert warn">📞 Reservar com antecedência</div>' : ''}
    ${extraObs ? `<div class="small muted">${esc(extraObs)}</div>` : ''}
    ${l.obs ? `<div class="small muted">${esc(l.obs)}</div>` : ''}
    ${day ? voucherBox(l, day) : ''}
    ${linkBtns(l)}
  </div>`;
}

function segmented(key, extra = '') {
  const c = D.cenarios[key];
  return `<div class="seg" role="group" aria-label="${esc(c.titulo)}">${Object.entries(c.opcoes).map(([v, t]) =>
    `<button data-act="cen" data-k="${key}" data-v="${v}" class="${cen(key) === v ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>${extra}`;
}
function rateioField() {
  if (cen('pomerode') !== 'carona') return '';
  return `<label>Rateio da carona (opcional)<div class="money-in"><span>R$</span><input inputmode="decimal" data-edit="rateio" value="${S.rateio || ''}" placeholder="0,00"></div></label>`;
}

function periodoDe(h) { const n = parseInt(h, 10); return n < 12 ? 'Manhã' : n < 18 ? 'Tarde' : 'Noite'; }

function programacaoHtml(day) {
  let html = ''; let per = '';
  const items = [...(day.programacao || [])].sort((a, b) => a.hora.localeCompare(b.hora));
  html += '<ul class="tl">';
  items.forEach((p, i) => {
    const pp = periodoDe(p.hora);
    if (pp !== per) { per = pp; html += `</ul><div class="periodo">${pp}</div><ul class="tl">`; }
    const key = day.id + '|' + p.hora + '|' + i;
    const done = !!S.feito[key];
    const l = p.lugar ? lugar(p.lugar) : null;
    html += `<li class="${done ? 'done' : ''}"><div class="hora">${esc(p.hora)}</div>
      <div class="txt">${esc(p.texto)}${l && l.prime && l.prime.tem ? ' <span class="badge prime">★</span>' : ''}
      ${l && !(l.semMapa && l.id !== 'hospedagem') ? `<div class="links"><a class="btn gm small" href="${urlMaps(l)}" target="_blank" rel="noopener">📍 Maps</a><a class="btn small" href="${urlRota(l)}" target="_blank" rel="noopener">🧭 Rota</a>${hasCoord(l) ? `<a class="btn waze small" href="${urlWaze(l)}" target="_blank" rel="noopener">🚗 Waze</a>` : ''}</div>` : ''}</div>
      <input type="checkbox" class="cb" aria-label="Feito" data-act="feito" data-k="${esc(key)}" ${done ? 'checked' : ''}></li>`;
  });
  html += '</ul>';
  return html.replace('<ul class="tl"></ul>', '');
}

function custoDiaHtml(day) {
  const p = primeOn();
  const c = calcDay(day, p); const cs = calcDay(day, false);
  const real = S.real[day.id];
  const rows = [['Comida', c.comida], ['Atrações', c.atr], ['Gasolina', c.gas], ['Pedágio / estac.', c.ped]];
  return `<div class="card">
    <h3>💰 Custo previsto (${p ? 'com Prime' : 'sem Prime'})</h3>
    ${rows.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${brl(v)}</b></div>`).join('')}
    <hr><div class="kv"><span><b>Total do dia</b></span><span class="big">${brl(c.total)}</span></div>
    ${p && cs.total > c.total ? `<div class="small muted">Sem Prime seria ${brl(cs.total)} (economia ${brl(cs.total - c.total)})</div>` : ''}
    ${c.foraSoma ? `<div class="small muted">Fora da soma: ${brl(c.foraSoma)} (almoço sem Prime)</div>` : ''}
    <label>Gasto real do dia<div class="money-in"><span>R$</span><input inputmode="decimal" data-edit="real" data-dia="${day.id}" value="${real ?? ''}" placeholder="0,00"></div></label>
    ${real != null && real !== '' ? `<div class="kv"><span>Diferença (real − previsto)</span><b class="${real - c.total > 0 ? 'pos' : 'neg'}">${brl(real - c.total)}</b></div>` : ''}
  </div>`;
}

function dayDetail(day, opts = {}) {
  const dupAvisos = duplicadosPrime().filter((x) => x.dias.includes(day.id)).map((x) => `O voucher Prime do ${x.nome} está planejado em mais de um dia (${x.dias.map(ddmm).join(' e ')}). Só pode usar 1 vez.`);
  let h = '';
  h += `<h1>${opts.hoje ? 'Hoje · ' : ''}${WD[day.wd]} ${ddmm(day.id)}${day.feriado ? ' <span class="badge warn">Feriado</span>' : ''}</h1>`;
  h += `<p class="big" style="font-size:1.2rem">${esc(day.titulo)}</p>`;
  if (day.cenarioDia) h += `<div class="card tight"><div class="small muted">Cenário de quarta 06/01</div>${segmented('dia06')}</div>`;
  if (day.cenarioTransporte) h += `<div class="card tight"><div class="small muted">Como ir a Pomerode</div>${segmented('pomerode')}${rateioField()}</div>`;
  if (day.beto) h += `<a class="btn primary block" href="#/beto" style="margin:8px 0">🎢 Abrir roteiro interno do Beto Carrero</a>`;

  const avisos = [...dupAvisos, ...(day.avisos || [])];
  if (avisos.length) h += avisos.map((a) => `<div class="alert warn">⚠️ ${esc(a)}</div>`).join('');

  if (opts.betoTimeline) h += `<h2>🎢 Linha do tempo no parque</h2><div class="card">${betoTimelineHtml(true)}</div>`;

  h += `<h2>🕒 Programação</h2><div class="card">${programacaoHtml(day)}</div>`;

  if ((day.refeicoes || []).length) {
    h += '<h2>🍽️ Onde comer</h2>';
    for (const r of day.refeicoes) {
      h += `<div class="periodo">${esc(r.tipo)}${r.soma === false ? ' · fora da soma' : ''}</div>`;
      h += placeCard(lugar(r.principal), day, 'Principal');
      if (r.reserva) h += placeCard(lugar(r.reserva), day, 'reserva', r.obsReserva);
    }
  }
  const atrs = (day.atracoes || []).map((a) => lugar(a.lugar)).filter(Boolean).filter((l) => l.tipo !== 'praia');
  if (atrs.length) {
    h += '<h2>🎟️ Atrações do dia</h2>';
    h += atrs.map((l) => atracaoCard(l, day)).join('');
  }
  if ((day.deslocamentos || []).length) h += `<h2>🚗 Deslocamentos</h2><div class="card"><ul class="dots">${day.deslocamentos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  h += custoDiaHtml(day);
  return h;
}

/* ---------- telas ---------- */
const views = {};

views.hoje = () => {
  const now = agora(); const hoje = isoLocal(now);
  const ini = D.meta.inicio, fim = D.meta.fim;
  let h = '';
  if (hoje < ini) {
    const alvo = ini + 'T00:00:00';
    h += `<div class="card center hl"><div class="muted">Faltam para a viagem</div><div class="huge" data-cd="${alvo}"></div><div class="muted">Saída: ${WD[wdOf(ini)]} ${ddmm(ini)}</div></div>`;
    h += dayDetail(diaById(ini), {});
  } else if (hoje > fim) {
    h += `<div class="card center"><h1>Viagem encerrada 🌊</h1><p>Veja o resumo de gastos e o roteiro.</p><a class="btn primary" href="#/custos">Ver custos</a></div>`;
  } else {
    const d = diaById(hoje);
    h += dayDetail(d, { hoje: true, betoTimeline: !!d.beto });
  }
  return h;
};

views.roteiro = () => {
  const hoje = isoLocal(agora());
  const p = primeOn();
  let h = `<h1>Roteiro · 13 dias</h1><div class="daylist">`;
  for (const d of dias()) {
    const c = calcDay(d, p);
    const keys = (d.programacao || []).map((x, i) => d.id + '|' + x.hora + '|' + i);
    const feitos = keys.filter((k) => S.feito[k]).length;
    const pct = keys.length ? Math.round((feitos / keys.length) * 100) : 0;
    h += `<a class="card ${d.id === hoje ? 'today' : ''}" href="#/dia/${d.id}">
      <div class="datebox"><small>${WD[d.wd]}</small><b>${d.id.slice(8, 10)}</b><small>${d.id.slice(5, 7) === '12' ? 'dez' : 'jan'}</small></div>
      <div><b>${esc(d.titulo)}</b>${d.feriado ? ' <span class="badge warn">Feriado</span>' : ''}
        <div class="muted small">${(d.refeicoes || []).filter((r) => /jantar/i.test(r.tipo)).map((r) => '🍽️ ' + esc(lugar(r.principal).nome)).join(' ') || '&nbsp;'}</div>
        <div class="progress"><i style="width:${pct}%"></i></div></div>
      <div class="small" style="text-align:right"><b>${brl(c.total)}</b><div class="muted">${feitos}/${keys.length}</div></div></a>`;
  }
  return h + '</div>';
};

views.dia = (id) => { const d = diaById(id); if (!d) return '<p>Dia não encontrado.</p>'; return `<a href="#/roteiro" class="btn ghost small">← Roteiro</a>` + dayDetail(d); };

views.comer = () => {
  const f = ui.comer;
  const all = Object.values(PL).map((x) => lugar(x.id)).filter((l) => l.tipo === 'restaurante' || l.tipo === 'cafe');
  const cozinhas = [...new Set(all.map((l) => l.cozinha))].sort();
  const cidades = [...new Set(all.map((l) => l.cidade))].sort();
  const list = all.filter((l) => {
    if (f.cozinha && l.cozinha !== f.cozinha) return false;
    if (f.prime === 'sim' && !(l.prime && l.prime.tem)) return false;
    if (f.prime === 'nao' && l.prime && l.prime.tem) return false;
    if (f.feriado && !(l.prime && l.prime.feriado === 'sim')) return false;
    if (f.cidade && l.cidade !== f.cidade) return false;
    if (f.dia !== '') { const ds = l.prime && l.prime.tem ? l.prime.dias : l.funcionamentoDias; if (ds && !ds.includes(Number(f.dia))) return false; }
    return true;
  });
  let h = `<h1>Restaurantes e cafés</h1>
  <div class="filters">
    <label>Tipo de comida<select data-filter="cozinha"><option value="">Todos</option>${cozinhas.map((c) => `<option ${f.cozinha === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label>Prime<select data-filter="prime"><option value="">Todos</option><option value="sim" ${f.prime === 'sim' ? 'selected' : ''}>Prime: sim</option><option value="nao" ${f.prime === 'nao' ? 'selected' : ''}>Prime: não</option></select></label>
    <label>Dia da semana<select data-filter="dia"><option value="">Qualquer</option>${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${String(f.dia) === String(d) ? 'selected' : ''}>${WD_LONG[d]}</option>`).join('')}</select></label>
    <label>Cidade<select data-filter="cidade"><option value="">Todas</option>${cidades.map((c) => `<option ${f.cidade === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
  </div>
  <label class="check"><input type="checkbox" class="cb" data-filter="feriado" ${f.feriado ? 'checked' : ''}><span>Só os que aceitam Prime em feriado</span></label>
  <p class="muted small">${list.length} de ${all.length} lugares</p>`;
  h += list.map(restCard).join('') || '<div class="card">Nenhum lugar com esses filtros.</div>';
  h += `<h2>🚫 Não ir</h2><div class="card"><ul class="clean">${D.descartados.map((x) => `<li style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${esc(x.nome)}</b><div class="muted small">${esc(x.motivo)}</div></li>`).join('')}</ul></div>`;
  return h;
};

function restCard(l) {
  const ds = diasDoLugar(l.id);
  const pr = l.prime && l.prime.tem;
  const usado = S.voucher[l.id];
  return `<div class="card">
    <h3>${esc(l.nome)}</h3>
    <div class="muted small">${esc([l.bairro, l.cidade].filter(Boolean).join(' · '))}</div>
    <div class="badges"><span class="badge">${esc(l.cozinha)}</span>${primeBadge(l)}${l.nota ? `<span class="badge">${notaTxt(l)}</span>` : ''}${usado ? `<span class="badge warn">Voucher usado ${ddmm(usado)}</span>` : ''}</div>
    ${pr ? `<div class="kv"><span>Prime</span><b style="white-space:normal;text-align:right">${esc(l.prime.regra)}</b></div>
      <div class="kv"><span>Dias do Prime</span><b>${diasTxt(l.prime.dias)}</b></div>
      <div class="kv"><span>Horário do Prime</span><b style="white-space:normal;text-align:right">${esc(l.prime.horario)}</b></div>
      <div class="kv"><span>Aceita em feriado</span><b>${feriadoTxt(l.prime.feriado)}</b></div>` : `<div class="kv"><span>Horário</span><b style="white-space:normal;text-align:right">${esc(l.horario || 'conferir')}</b></div>`}
    <div class="kv"><span>Preço médio p/ 2</span><b>${Number(l.preco) ? brl(l.preco) : 'preencher'}</b></div>
    ${pr ? `<div class="kv"><span>Economia com Prime</span><b class="neg">${brl(l.economiaPrime)}</b></div>` : ''}
    ${ds.length ? `<div class="small">📅 No roteiro: ${ds.map((x) => `<a href="#/dia/${x.dia}">${ddmm(x.dia)}</a> (${x.papel})`).join(', ')}</div>` : ''}
    ${l.obs ? `<div class="small muted">${esc(l.obs)}</div>` : ''}
    ${l.site ? `<div class="small"><a href="${esc(l.site)}" target="_blank" rel="noopener">${esc(l.site.replace(/^https?:\/\//, ''))}</a></div>` : ''}
    ${linkBtns(l)}
    <details><summary>✎ Editar valores</summary>
      <div class="row2">
        <label>Preço p/ 2 (R$)<input inputmode="decimal" data-edit="preco" data-id="${l.id}" data-f="preco" value="${l.preco ?? ''}"></label>
        ${pr ? `<label>Economia Prime (R$)<input inputmode="decimal" data-edit="preco" data-id="${l.id}" data-f="economiaPrime" value="${l.economiaPrime ?? ''}"></label>` : ''}
      </div>
    </details>
  </div>`;
}

function atracaoCard(l, day) {
  const p = attPrecos(l); const pr = l.prime && l.prime.tem;
  const st = day ? primeStatus(l, day) : null;
  const semPreco = l.precoSemPrime == null;
  return `<div class="card">
    <h3>${TIPOS[l.tipo].emoji} ${esc(l.nome)}</h3>
    <div class="muted small">${esc([l.bairro, l.cidade].filter(Boolean).join(' · '))}</div>
    <div class="badges">${primeBadge(l)}${l.nota ? `<span class="badge">${notaTxt(l)}</span>` : ''}${l.opcional ? '<span class="badge">Opcional</span>' : ''}${st && st.tem ? `<span class="badge ${st.ok ? 'ok' : 'bad'}">${st.ok ? '✅' : '❌'} ${esc(st.txt)}</span>` : ''}</div>
    <div class="kv"><span>Preço (casal)</span><b>${semPreco ? 'preencher' : p.sem === 0 ? (l.precoConferir ? 'conferir' : 'Grátis') : brl(p.sem)}</b></div>
    ${pr && !semPreco ? `<div class="kv"><span>Com Prime</span><b class="neg">${brl(p.com)}</b></div>` : ''}
    ${pr ? `<div class="small"><b>Regra do Prime:</b> ${esc(l.prime.regra)}</div>` : ''}
    <div class="kv"><span>Funcionamento</span><b style="white-space:normal;text-align:right">${esc(l.horario || 'conferir')}</b></div>
    ${(l.dicas || []).length ? `<ul class="dots small">${l.dicas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${l.coordConferida === false ? `<div class="small muted">📌 Posição no mapa ${esc(l.coordFonte)}.</div>` : ''}
    ${linkBtns(l)}
    ${l.tipo === 'atracao' || l.tipo === 'parque' ? `<details><summary>✎ Editar preços</summary><div class="row2">
      <label>Sem Prime (R$)<input inputmode="decimal" data-edit="preco" data-id="${l.id}" data-f="precoSemPrime" value="${l.precoSemPrime ?? ''}"></label>
      ${pr ? `<label>Com Prime (R$)<input inputmode="decimal" data-edit="preco" data-id="${l.id}" data-f="precoComPrime" value="${l.precoComPrime ?? ''}"></label>` : ''}</div></details>` : ''}
  </div>`;
}

views.atracoes = () => {
  const all = Object.values(PL).map((x) => lugar(x.id));
  const pagas = all.filter((l) => (l.tipo === 'atracao' || l.tipo === 'parque') && (l.prime.tem || (l.precoSemPrime ?? 0) > 0 || l.precoConferir || l.precoSemPrime == null));
  const outras = all.filter((l) => !pagas.includes(l) && l.tipo !== 'restaurante' && l.tipo !== 'cafe');
  const cb = D.comboAllesRoda;
  let h = '<h1>Atrações</h1>';
  h += pagas.map((l) => atracaoCard(l)).join('');
  h += `<div class="card sub"><h3>🔁 ${esc(cb.nome)} (só comparação)</h3><div class="kv"><span>Combo (R$ ${cb.precoPessoa}/pessoa)</span><b>${brl(cb.precoCasal)}</b></div><div class="kv"><span>Separado com Prime</span><b class="neg">${brl(cb.separadoComPrime)}</b></div><p class="small muted">${esc(cb.obs)}</p></div>`;
  h += '<h2>📍 Passeios, praias e compras (grátis)</h2>';
  h += outras.map((l) => atracaoCard(l)).join('');
  return h;
};

/* ---------- Beto Carrero ---------- */
function betoItems() {
  return D.betoCarrero.timeline.map((t) => ({ ...t, hora: S.betoHora[t.id] || t.hora })).sort((a, b) => a.hora.localeCompare(b.hora));
}
function betoNextId() {
  const now = agora();
  if (isoLocal(now) !== D.betoCarrero.data) return null;
  const hm = hhmmNow(now);
  const it = betoItems().find((t) => t.hora >= hm && !S.betoFeito[t.id]);
  return it ? it.id : null;
}
function betoTimelineHtml(compact) {
  const nextId = betoNextId(); const now = agora(); const isDay = isoLocal(now) === D.betoCarrero.data; const hm = hhmmNow(now);
  return `<ul class="tl">${betoItems().map((t) => {
    const done = !!S.betoFeito[t.id];
    const cls = [done ? 'done' : '', t.id === nextId ? 'next' : '', isDay && t.hora < hm && t.id !== nextId ? 'past' : '', t.tipo === 'show' ? 'show' : ''].join(' ');
    const meta = [t.area && '📍 ' + t.area, t.descricao, t.alturaMin && '📏 mín. ' + t.alturaMin, t.intensidade && '⚡ ' + t.intensidade].filter(Boolean).join(' · ');
    return `<li class="${cls}"><div class="hora">${!compact && ui.editHoras ? `<input type="time" data-edit="betoHora" data-id="${t.id}" value="${t.hora}">` : esc(t.hora)}</div>
      <div class="txt">${t.id === nextId ? '<span class="badge warn">PRÓXIMO</span> ' : ''}<b>${esc(t.titulo)}</b>${meta ? `<div class="meta">${esc(meta)}</div>` : ''}${t.obs ? `<div class="meta">💡 ${esc(t.obs)}</div>` : ''}</div>
      <input type="checkbox" class="cb" aria-label="Feito" data-act="betoFeito" data-id="${t.id}" ${done ? 'checked' : ''}></li>`;
  }).join('')}</ul>`;
}

views.beto = () => {
  const B = D.betoCarrero; const hp = B.horariosParque; const l = lugar('beto-carrero');
  const items = betoItems();
  let h = `<div class="alert bad sticky-alert">⏰ Filas dos brinquedos fecham às ${hp.filasFecham.replace(':00', 'h')}</div>`;
  h += `<h1>🎢 Beto Carrero · ${WD[wdOf(B.data)]} ${ddmm(B.data)}</h1>`;
  h += `<div class="card tight small"><div class="kv"><span>Bilheteria</span><b>${hp.bilheteria}</b></div><div class="kv"><span>Início das atividades</span><b>${hp.inicio}</b></div><div class="kv"><span>Filas fecham</span><b>${hp.filasFecham}</b></div><div class="kv"><span>Encerramento</span><b>${hp.encerramento}</b></div></div>`;
  h += '<h2>🎭 Shows</h2><div class="cd">' + B.shows.map((id) => { const t = items.find((x) => x.id === id); return `<div class="card"><div class="small"><b>${esc(t.titulo)}</b></div><div class="muted small">${t.hora}</div><div class="t" data-cd="${B.data}T${t.hora}:00" data-cd-fim="1"></div></div>`; }).join('') + '</div>';
  h += `<p class="small muted">${esc(B.avisoShows)}</p>`;
  h += `<div class="btn-row"><a class="btn primary" href="${B.links.mapa}" target="_blank" rel="noopener">🗺️ Mapa oficial do parque</a><a class="btn" href="${B.links.atracoes}" target="_blank" rel="noopener">📋 Lista oficial de atrações</a></div>`;
  h += linkBtns(l, false);
  h += `<h2>🕒 Linha do tempo</h2><button class="btn small" data-act="editHoras">${ui.editHoras ? '✔ Concluir edição' : '✎ Editar horários'}</button>${ui.editHoras ? ' <button class="btn small ghost" data-act="resetHoras">Restaurar originais</button>' : ''}<div class="card">${betoTimelineHtml(false)}</div>`;
  h += `<h2>➕ Opcionais (frio na barriga médio)</h2><div class="card"><ul class="dots">${B.opcionais.map((o) => `<li><b>${esc(o.nome)}</b> · mín. ${esc(o.alturaMin)}</li>`).join('')}</ul></div>`;
  h += `<h2>📸 Fotos com personagens (grátis, se der tempo)</h2><div class="card">${B.personagens.map((p) => `<div class="kv"><span>${esc(p.nome)}</span><b>${p.horarios.join(' · ')}</b></div>`).join('')}</div>`;
  h += `<h2>🙅 Não vamos</h2><div class="card"><ul class="dots">${B.naoVamos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  return h;
};

/* ---------- Google Maps ---------- */
function lugaresMapa() { return Object.values(PL).map((x) => lugar(x.id)).filter((l) => hasCoord(l) && !l.semMapa); }
function descricao(l) {
  const ds = diasDoLugar(l.id).map((x) => ddmm(x.dia) + (x.papel === 'reserva' ? ' (reserva)' : '')).join('; ');
  const parts = [
    [l.cozinha, l.bairro, l.cidade].filter(Boolean).join(' · '),
    l.nota ? `Google ${String(l.nota).replace('.', ',')}${l.avaliacoes ? ` (${l.avaliacoes} avaliações)` : ''}` : '',
    l.prime && l.prime.tem ? `Prime: ${l.prime.regra} · ${l.prime.horario}` : 'Sem Prime',
    l.horario ? `Horário: ${l.horario}` : '',
    ds ? `Dias: ${ds}` : '',
    l.obs || ''
  ];
  return parts.filter(Boolean).join(' | ');
}
function diasCol(l) { return diasDoLugar(l.id).map((x) => ddmm(x.dia) + (x.papel === 'reserva' ? ' (reserva)' : '')).join('; '); }
function camadaDe(l) { return CAMADAS.find((c) => c.tipos.includes(l.tipo)); }
function xml(s) { return String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c])); }

function gerarKML() {
  const ls = lugaresMapa();
  const styles = CAMADAS.map((c, i) => `<Style id="s${i}"><IconStyle><color>${c.cor}</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>`).join('');
  const folders = CAMADAS.map((c, i) => {
    const pts = ls.filter((l) => c.tipos.includes(l.tipo));
    if (!pts.length) return '';
    return `<Folder><name>${xml(c.nome)}</name>${pts.map((l) => `<Placemark><name>${xml(l.nome)}</name><description>${xml(descricao(l) + ' | ' + urlMaps(l))}</description><styleUrl>#s${i}</styleUrl><ExtendedData><Data name="categoria"><value>${xml(c.nome)}</value></Data><Data name="dia"><value>${xml(diasCol(l))}</value></Data></ExtendedData><Point><coordinates>${l.lng},${l.lat},0</coordinates></Point></Placemark>`).join('')}</Folder>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(D.meta.listaGoogle)}</name>${styles}${folders}</Document></kml>`;
}
function csvCell(v) { return '"' + String(v ?? '').replace(/"/g, '""') + '"'; }
function gerarCSV(filtroTipos) {
  const rows = [['nome', 'descricao', 'categoria', 'dia', 'latitude', 'longitude']];
  for (const l of lugaresMapa()) {
    const c = camadaDe(l); if (!c) continue;
    if (filtroTipos && !filtroTipos.includes(l.tipo)) continue;
    rows.push([l.nome, descricao(l), c.nome, diasCol(l), l.lat, l.lng]);
  }
  return '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}
async function baixar(nome, texto, mime) {
  const blob = new Blob([texto], { type: mime });
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone && navigator.canShare) {
    try { const f = new File([blob], nome, { type: mime }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nome }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
async function compartilhar(nome, texto, mime) {
  try { const f = new File([texto], nome, { type: mime }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nome }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  toast('Compartilhar não disponível aqui: use Baixar');
}

views.google = () => {
  const lista = D.meta.listaGoogle;
  const ls = lugaresMapa().sort((a, b) => (diasDoLugar(a.id)[0]?.dia || '9').localeCompare(diasDoLugar(b.id)[0]?.dia || '9'));
  const salvos = ls.filter((l) => S.salvos[l.id]).length;
  const mostrar = ui.gsFaltam ? ls.filter((l) => !S.salvos[l.id]) : ls;
  let h = `<h1>${esc(lista)}</h1>
  <div class="alert info">ℹ️ O Google não permite que apps criem listas no Google Maps automaticamente. Por isso há dois caminhos: <b>exportar um mapa</b> para o Google My Maps (aparece em Salvos › Mapas) ou <b>salvar um por um</b> na lista.</div>
  <h2>1. Exportar mapa</h2>
  <div class="card">
    <div class="btn-row"><button class="btn primary" data-act="exportar">⬇️ Exportar mapa (KML + CSV)</button></div>
    <div class="btn-row"><button class="btn small" data-act="share-kml">📤 Compartilhar KML</button><button class="btn small" data-act="share-csv">📤 Compartilhar CSV</button></div>
    <details><summary>CSV separado por camada</summary><div class="btn-row">${CAMADAS.map((c, i) => `<button class="btn small" data-act="csv-camada" data-i="${i}">${esc(c.nome)}</button>`).join('')}</div></details>
    <p class="small muted">${lugaresMapa().length} lugares · camadas: ${CAMADAS.map((c) => c.nome).join(', ')}.</p>
    <h3>Como importar no Google My Maps</h3>
    <ol class="steps">
      <li>No navegador (de preferência no computador), abra <a href="https://www.google.com/mymaps" target="_blank" rel="noopener">google.com/mymaps</a> e entre com sua conta Google.</li>
      <li>Toque em <b>Criar mapa</b> (ou <b>+ Criar um novo mapa</b>).</li>
      <li>Clique em “Mapa sem título” e dê o nome <b>${esc(lista)}</b>.</li>
      <li>Na camada que já vem criada, clique em <b>Importar</b> e escolha <b>viagem-2026.kml</b>. As pastas do arquivo viram as camadas (restaurantes, cafés, atrações, praias e parques, compras).</li>
      <li>Se tudo cair numa camada só: apague essa camada, clique em <b>Adicionar camada</b> para cada tipo e importe o CSV daquela camada (acima). No CSV, escolha <b>latitude/longitude</b> como posição e <b>nome</b> como título.</li>
      <li>Em cada camada, use <b>Estilo individual › Agrupar por categoria</b> se quiser cores diferentes.</li>
      <li>Pronto: no app do Google Maps, o mapa aparece em <b>Salvos › Mapas</b> (pode levar alguns minutos).</li>
    </ol>
  </div>
  <h2>2. Salvar na lista</h2>
  <div class="card">
    <p>Toque num lugar: o Google Maps abre nele. Toque em <b>Salvar</b> › <b>${esc(lista)}</b> e volte para cá. O app marca como salvo.</p>
    <p class="small muted">Primeira vez: no Google Maps, em Salvos, crie a lista <b>${esc(lista)}</b> com o botão “+ Nova lista”.</p>
    <div class="big center">${salvos}/${ls.length} salvos</div>
    <div class="center muted">${ls.length - salvos ? `Faltam ${ls.length - salvos}` : 'Todos salvos 🎉'}</div>
    <div class="progress"><i style="width:${Math.round((salvos / ls.length) * 100)}%"></i></div>
    <label class="check"><input type="checkbox" class="cb" data-act="gsFaltam" ${ui.gsFaltam ? 'checked' : ''}><span>Mostrar só os que faltam</span></label>
    <ul class="clean gsave">${mostrar.map((l) => `<li class="${S.salvos[l.id] ? 'saved' : ''}">
      <input type="checkbox" class="cb" aria-label="Salvo" data-act="salvo" data-id="${l.id}" ${S.salvos[l.id] ? 'checked' : ''}>
      <div><div class="nm"><b>${esc(l.nome)}</b></div><div class="small muted"><span class="badge dot" style="--c:${TIPOS[l.tipo].cor}">${TIPOS[l.tipo].nome}</span> ${esc(diasCol(l))}</div></div>
      <a class="btn gm small" href="${urlMaps(l)}" target="_blank" rel="noopener" data-act="abrir-salvar" data-id="${l.id}">Abrir</a></li>`).join('')}</ul>
  </div>`;
  return h;
};

/* ---------- Custos ---------- */
views.custos = () => {
  const p = primeOn(); const tc = calcTotais(true); const ts = calcTotais(false); const t = p ? tc : ts;
  const be = breakEven(); const dups = duplicadosPrime();
  const litros = t.gas / D.meta.carro.precoGasolina;
  let h = '<h1>Custos</h1>';
  h += `<div class="card"><h3>Cenários</h3>
    <div class="small muted">Quarta 06/01</div>${segmented('dia06')}
    <div class="small muted">Quinta 07/01 – Pomerode</div>${segmented('pomerode')}${rateioField()}
    <div class="small muted">Prime Gourmet</div>${segmented('prime')}</div>`;
  h += `<div class="card hl center"><div class="muted">Total previsto (${p ? 'com Prime, já com a assinatura' : 'sem Prime'})</div><div class="huge">${brl(t.total)}</div></div>`;
  if (dups.length) h += dups.map((x) => `<div class="alert bad">⚠️ Voucher repetido: ${esc(x.nome)} em ${x.dias.map(ddmm).join(' e ')}. Só 1 uso por estabelecimento.</div>`).join('');
  h += `<h2>Com × sem Prime</h2><div class="card"><div class="tbl-wrap"><table class="costs"><thead><tr><th></th><th>Sem Prime</th><th>Com Prime</th></tr></thead><tbody>
    <tr><td>Comida</td><td>${brl(ts.comida)}</td><td>${brl(tc.comida)}</td></tr>
    <tr><td>Atrações</td><td>${brl(ts.atr)}</td><td>${brl(tc.atr)}</td></tr>
    <tr><td>Gasolina</td><td>${brl(ts.gas)}</td><td>${brl(tc.gas)}</td></tr>
    <tr><td>Pedágio / estac.</td><td>${brl(ts.ped)}</td><td>${brl(tc.ped)}</td></tr>
    <tr><td>Assinatura Prime</td><td>—</td><td>${brl(tc.assinatura)}</td></tr></tbody>
    <tfoot><tr><td>Total</td><td>${brl(ts.total)}</td><td>${brl(tc.total)}</td></tr></tfoot></table></div>
    <div class="kv"><span>Economia na comida</span><b class="neg">${brl(ts.comida - tc.comida)}</b></div>
    <div class="kv"><span>Economia nas atrações</span><b class="neg">${brl(ts.atr - tc.atr)}</b></div>
    <div class="kv"><span><b>Economia líquida</b> (já descontando ${brl(D.prime.assinatura)})</span><b class="${ts.total - tc.total >= 0 ? 'neg' : 'pos'}">${brl(ts.total - tc.total)}</b></div>
    ${be ? `<div class="alert ok">✅ A assinatura se paga no <b>${be.n}º uso</b> (${esc(be.uso.nome)}, ${ddmm(be.uso.dia)}): economia acumulada ${brl(be.acc)} ≥ ${brl(D.prime.assinatura)}.</div>` : '<div class="alert warn">A assinatura não se paga com os usos planejados.</div>'}
    <div class="small muted">${tc.usos.length} usos do Prime planejados · parcelado: ${D.prime.parcelas}x de ${brl(D.prime.valorParcela)}</div>
    <div class="small muted">⛽ Gasolina: ${litros.toFixed(1).replace('.', ',')} L ≈ ${n0(litros * D.meta.carro.kmPorLitro)} km (${D.meta.carro.modelo}, ${D.meta.carro.kmPorLitro} km/l, ${brl(D.meta.carro.precoGasolina)}/l)</div>
  </div>`;
  h += `<h2>Por dia (${p ? 'com' : 'sem'} Prime)</h2><div class="card"><div class="tbl-wrap"><table class="costs"><thead><tr><th>Dia</th><th>Comida</th><th>Atr.</th><th>Gas.</th><th>Ped.</th><th>Total</th></tr></thead><tbody>
    ${t.porDia.map(({ d, c }) => `<tr><td><a href="#/dia/${d.id}">${WD[d.wd]} ${ddmm(d.id)}</a></td><td>${n0(c.comida)}</td><td>${n0(c.atr)}</td><td>${n0(c.gas)}</td><td>${c.ped ? c.ped.toFixed(2).replace('.', ',') : '0'}</td><td><b>${n0(c.total)}</b></td></tr>`).join('')}
    </tbody><tfoot><tr><td>Total</td><td>${n0(t.comida)}</td><td>${n0(t.atr)}</td><td>${n0(t.gas)}</td><td>${t.ped.toFixed(2).replace('.', ',')}</td><td>${n0(t.total - t.assinatura)}</td></tr></tfoot></table></div>
    ${t.assinatura ? `<p class="small muted">+ ${brl(t.assinatura)} da assinatura = ${brl(t.total)}</p>` : ''}</div>`;

  let realTot = 0, prevComReal = 0;
  h += `<h2>Gasto real</h2><div class="card"><ul class="clean">`;
  for (const { d, c } of t.porDia) {
    const r = S.real[d.id];
    if (r != null && r !== '') { realTot += Number(r); prevComReal += c.total; }
    h += `<li style="display:grid;grid-template-columns:1fr 130px;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)">
      <div><b>${WD[d.wd]} ${ddmm(d.id)}</b><div class="small muted">Previsto ${brl(c.total)}${r != null && r !== '' ? ` · <span class="${r - c.total > 0 ? 'pos' : 'neg'}">${r - c.total > 0 ? '+' : ''}${brl(r - c.total)}</span>` : ''}</div></div>
      <div class="money-in"><span>R$</span><input inputmode="decimal" data-edit="real" data-dia="${d.id}" value="${r ?? ''}" placeholder="real"></div></li>`;
  }
  h += `</ul><div class="kv"><span>Real lançado</span><b>${brl(realTot)}</b></div><div class="kv"><span>Previsto desses dias</span><b>${brl(prevComReal)}</b></div><div class="kv"><span>Diferença</span><b class="${realTot - prevComReal > 0 ? 'pos' : 'neg'}">${brl(realTot - prevComReal)}</b></div></div>`;

  const max = Math.max(...t.porDia.map(({ d, c }) => Math.max(c.total, Number(S.real[d.id]) || 0)), 1);
  h += `<h2>Gráfico por dia</h2><div class="card"><div class="legend"><span><i style="background:var(--brand)"></i>Previsto</span><span><i style="background:#f4a100"></i>Real</span></div><div class="bars">
    ${t.porDia.map(({ d, c }) => { const r = Number(S.real[d.id]) || 0; return `<div class="bar-row"><span>${ddmm(d.id)}</span><div class="b"><i class="prev" style="width:${(c.total / max) * 100}%" title="${brl(c.total)}"></i>${r ? `<i class="real" style="width:${(r / max) * 100}%" title="${brl(r)}"></i>` : ''}</div></div>`; }).join('')}
  </div></div>`;

  const ed = (dia, f, label, val) => `<label>${label}<div class="money-in"><span>R$</span><input inputmode="decimal" data-edit="diaEdit" data-dia="${dia}" data-f="${f}" value="${val ?? ''}"></div></label>`;
  const pe = (id, f, label) => { const l = lugar(id); return `<label>${label}<div class="money-in"><span>R$</span><input inputmode="decimal" data-edit="preco" data-id="${id}" data-f="${f}" value="${l[f] ?? ''}"></div></label>`; };
  h += `<h2>Valores editáveis</h2><div class="card">
    ${pe('almoco-interpraias', 'preco', 'Almoço na Interpraias 02/01 (fora da soma)')}
    ${pe('almoco-beto', 'preco', 'Almoço no Beto Carrero 04/01')}
    ${ed('2027-01-04', 'estacionamento', 'Estacionamento do Beto Carrero', (S.diaEdit['2027-01-04'] || {}).estacionamento)}
    ${pe('almoco-floripa', 'preco', 'Comida em Florianópolis (cenário Floripa)')}
    ${pe('parque-raimundo', 'precoSemPrime', 'Entrada do Parque Raimundo Malta (casal)')}
    ${pe('alles-park', 'precoSemPrime', 'Alles Park sem Prime (casal, online)')}
    ${pe('alles-park', 'precoComPrime', 'Alles Park com Prime (casal, bilheteria)')}
    ${ed('2027-01-10', 'gasolina', 'Gasolina da volta 10/01', (S.diaEdit['2027-01-10'] || {}).gasolina)}
    <p class="small muted">Preços de restaurantes: edite em cada card na tela Comer.</p>
    <button class="btn small ghost" data-act="reset-precos">Restaurar preços do data.json</button>
  </div>`;
  return h;
};

/* ---------- Avisos e checklist ---------- */
views.avisos = () => {
  const dups = duplicadosPrime(); const pr = D.prime;
  const usados = Object.entries(S.voucher);
  const lista = S.check || D.checklistPadrao.map((t) => ({ t, ok: false }));
  let h = '<h1>Avisos e checklist</h1>';
  h += `<h2>⚠️ Avisos gerais</h2><div class="card"><ul class="dots">${D.avisosGerais.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>`;
  h += `<h2>★ Regras do ${esc(pr.nome)}</h2><div class="card"><ul class="dots">${pr.regras.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    ${dups.length ? dups.map((x) => `<div class="alert bad">Voucher repetido no plano: ${esc(x.nome)} (${x.dias.map(ddmm).join(', ')})</div>`).join('') : '<div class="alert ok">✅ Nenhum restaurante usa o Prime duas vezes no plano atual.</div>'}
    ${usados.length ? `<h3>Vouchers já usados</h3><ul class="dots">${usados.map(([id, d]) => `<li>${esc(lugar(id)?.nome || id)}: ${ddmm(d)}</li>`).join('')}</ul>` : ''}</div>`;
  h += `<h2>✅ Checklist</h2><div class="card"><ul class="clean check-list">${lista.map((it, i) => `<li class="${it.ok ? 'done' : ''}"><label class="check"><input type="checkbox" class="cb" data-act="ck" data-i="${i}" ${it.ok ? 'checked' : ''}><span>${esc(it.t)}</span></label><button class="del" data-act="ck-del" data-i="${i}" aria-label="Remover">✕</button></li>`).join('')}</ul>
    <div class="add-row"><input id="ck-new" placeholder="Novo item…" aria-label="Novo item"><button class="btn primary" data-act="ck-add">Adicionar</button></div>
    <p class="small muted">${lista.filter((x) => x.ok).length} de ${lista.length} feitos</p></div>`;
  return h;
};

views.mais = () => `<h1>Mais</h1><div class="grid-menu">
  <a href="#/atracoes"><span>🎟️</span>Atrações<small>Preços e regras do Prime</small></a>
  <a href="#/beto"><span>🎢</span>Beto Carrero<small>Linha do tempo 04/01</small></a>
  <a href="#/google"><span>📍</span>Google Maps<small>${esc(D.meta.listaGoogle)}</small></a>
  <a href="#/custos"><span>💰</span>Custos<small>Cenários e gasto real</small></a>
  <a href="#/avisos"><span>⚠️</span>Avisos<small>Prime e checklist</small></a>
  <a href="#/config"><span>⚙️</span>Ajustes<small>Hospedagem, tema, dados</small></a>
</div>`;

views.config = () => {
  const h = hosp();
  return `<h1>Ajustes</h1>
  <div class="card"><h3>🏠 Hospedagem</h3><p>${esc(h.nome || '—')}<br><span class="muted small">${esc(h.endereco || 'sem endereço')}${h.lat != null ? ` · ${h.lat}, ${h.lng}` : ''}</span></p>
    <p class="small muted">Rotas partem de: <b>${S.origem === 'hospedagem' ? 'hospedagem' : 'onde eu estiver'}</b></p>
    <button class="btn primary" data-act="hosp">Editar hospedagem</button>${linkBtns(hospLugar())}</div>
  <div class="card"><h3>◐ Tema</h3><div class="seg">${[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([v, t]) => `<button data-act="tema-set" data-v="${v}" class="${S.tema === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
  <div class="card"><h3>💾 Seus dados</h3><p class="small muted">Tudo o que você marca fica salvo só neste aparelho.</p>
    <div class="btn-row"><button class="btn" data-act="backup">Exportar backup</button><label class="btn" style="margin:0">Importar backup<input type="file" accept="application/json" data-act="restore" hidden></label></div>
    <div class="btn-row"><button class="btn ghost" data-act="reset-all" style="color:var(--bad)">Apagar tudo</button></div></div>
  <div class="card small muted"><p>Versão dos dados: ${esc(D.meta.titulo)} · ${D.lugares.length} lugares · ${D.dias.length} dias.</p><p>Mapa: © colaboradores do OpenStreetMap.</p><p>Teste de data: acrescente <code>?hoje=2027-01-04T14:00</code> ao endereço.</p></div>`;
};

/* ---------- Mapa ---------- */
function pinIcon(tipo) {
  const t = TIPOS[tipo];
  return L_.divIcon({ className: '', html: `<div class="pin" style="--c:${t.cor}"><b>${t.emoji}</b></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
}
let L_ = null;
function renderMapFilters() {
  const f = ui.mapa; if (!f.tipos) f.tipos = Object.keys(TIPOS);
  $('#map-filters').innerHTML = `<div class="row2">
    <select data-mfilter="dia" aria-label="Dia"><option value="">Todos os dias</option>${dias().map((d) => `<option value="${d.id}" ${f.dia === d.id ? 'selected' : ''}>${WD[d.wd]} ${ddmm(d.id)}</option>`).join('')}</select>
    <select data-mfilter="prime" aria-label="Prime"><option value="">Prime: todos</option><option value="sim" ${f.prime === 'sim' ? 'selected' : ''}>Prime: sim</option><option value="nao" ${f.prime === 'nao' ? 'selected' : ''}>Prime: não</option></select></div>
    <div class="chips">${Object.entries(TIPOS).map(([k, t]) => `<button class="chip ${f.tipos.includes(k) ? 'on' : ''}" style="--c:${t.cor}" data-act="mtipo" data-v="${k}"><i></i>${t.nome}</button>`).join('')}</div>`;
}
function popupHtml(l) {
  const pr = l.prime && l.prime.tem;
  return `<b style="font-size:17px">${esc(l.nome)}</b><br><span style="opacity:.75">${esc(TIPOS[l.tipo].nome)}${l.cidade ? ' · ' + esc(l.cidade) : ''}</span>
    ${l.nota ? `<br>${notaTxt(l)}` : ''}
    ${l.horario ? `<br>🕒 ${esc(l.horario)}` : ''}
    <br>${pr ? `<b style="color:var(--prime)">★ Prime:</b> ${esc(l.prime.regra)} · ${esc(l.prime.horario || '')}` : 'Sem Prime'}
    ${diasCol(l) ? `<br>📅 ${esc(diasCol(l))}` : ''}
    ${l.coordConferida === false ? `<br><small>📌 posição aproximada</small>` : ''}
    <div class="btn-row"><a class="btn gm" href="${urlMaps(l)}" target="_blank" rel="noopener">Maps</a><a class="btn gm" href="${urlRota(l)}" target="_blank" rel="noopener">Rota</a><a class="btn waze" href="${urlWaze(l)}" target="_blank" rel="noopener">Waze</a></div>`;
}
function refreshMap() {
  if (!map) return;
  const f = ui.mapa; mapLayer.clearLayers();
  let ls = lugaresMapa(); const h = hospLugar(); if (hasCoord(h)) ls.push(h);
  if (f.dia) { const ids = new Set(lugaresDoDia(diaById(f.dia))); ids.add('hospedagem'); ls = ls.filter((l) => ids.has(l.id)); }
  if (f.prime === 'sim') ls = ls.filter((l) => l.prime && l.prime.tem);
  if (f.prime === 'nao') ls = ls.filter((l) => !(l.prime && l.prime.tem));
  ls = ls.filter((l) => f.tipos.includes(l.tipo));
  const pts = [];
  for (const l of ls) { L_.marker([l.lat, l.lng], { icon: pinIcon(l.tipo), title: l.nome }).bindPopup(popupHtml(l), { maxWidth: 300 }).addTo(mapLayer); pts.push([l.lat, l.lng]); }
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
}
function showMap() {
  $('#map-wrap').hidden = false;
  renderMapFilters();
  if (!map) {
    L_ = window.L;
    map = L_.map('map', { zoomControl: true }).setView(D.meta.centroMapa, 11);
    L_.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    mapLayer = L_.layerGroup().addTo(map);
  }
  setTimeout(() => { map.invalidateSize(); refreshMap(); }, 30);
}

/* ---------- roteamento ---------- */
function route() {
  const hsh = location.hash.replace(/^#\/?/, '') || 'hoje';
  const [name, arg] = hsh.split('/');
  return { name, arg };
}
function render(keepScroll) {
  const { name, arg } = route();
  const tabOf = { hoje: 'hoje', roteiro: 'roteiro', dia: 'roteiro', mapa: 'mapa', comer: 'comer' }[name] || 'mais';
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tabOf));
  const app = $('#app');
  if (name === 'mapa') { app.hidden = true; showMap(); return; }
  $('#map-wrap').hidden = true; app.hidden = false;
  const y = window.scrollY;
  const fn = views[name] || views.hoje;
  app.innerHTML = fn(arg);
  tick();
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
}
function rerender() { render(true); }

/* ---------- contadores ---------- */
function tick() {
  const now = agora().getTime();
  document.querySelectorAll('[data-cd]').forEach((el) => {
    const alvo = new Date(el.dataset.cd).getTime(); let ms = alvo - now;
    if (ms <= 0) { el.textContent = el.dataset.cdFim ? (ms > -45 * 60000 ? 'Começou!' : 'Já foi') : 'Hoje!'; return; }
    const d = Math.floor(ms / 864e5); ms -= d * 864e5; const hh = Math.floor(ms / 36e5); ms -= hh * 36e5; const mm = Math.floor(ms / 6e4); const ss = Math.floor((ms - mm * 6e4) / 1e3);
    el.textContent = (d ? d + 'd ' : '') + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  });
}
let lastMinute = '';
setInterval(() => {
  tick();
  const m = hhmmNow(agora());
  if (m !== lastMinute) {
    lastMinute = m;
    const { name } = route();
    const ae = document.activeElement;
    if ((name === 'beto' || name === 'hoje') && !(ae && /INPUT|SELECT|TEXTAREA/.test(ae.tagName))) rerender();
  }
}, 1000);

/* ---------- eventos ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = S.tema;
  $('#tema-btn').textContent = S.tema === 'escuro' ? '🌙' : S.tema === 'claro' ? '☀️' : '🌓';
}
function updateHospPill() { const h = hosp(); $('#hosp-nome').textContent = h.endereco ? `${h.nome || 'Hospedagem'} · ${h.endereco}` : 'Definir hospedagem'; }

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  switch (a) {
    case 'cen': S.cen[t.dataset.k] = t.dataset.v; save(); rerender(); toast('Cenário: ' + D.cenarios[t.dataset.k].opcoes[t.dataset.v]); break;
    case 'feito': S.feito[t.dataset.k] = t.checked; if (!t.checked) delete S.feito[t.dataset.k]; save(); t.closest('li').classList.toggle('done', t.checked); break;
    case 'betoFeito': S.betoFeito[t.dataset.id] = t.checked; if (!t.checked) delete S.betoFeito[t.dataset.id]; save(); rerender(); break;
    case 'voucher': {
      const id = t.dataset.id, dia = t.dataset.dia;
      if (t.checked) {
        if (S.voucher[id] && S.voucher[id] !== dia) { t.checked = false; alert(`O voucher do ${lugar(id).nome} já foi usado em ${ddmm(S.voucher[id])}. O Prime só permite 1 uso por estabelecimento no ano.`); return; }
        S.voucher[id] = dia; toast('Voucher marcado como usado');
      } else delete S.voucher[id];
      save(); rerender(); break;
    }
    case 'editHoras': ui.editHoras = !ui.editHoras; rerender(); break;
    case 'resetHoras': if (confirm('Voltar todos os horários do Beto Carrero para os do data.json?')) { S.betoHora = {}; save(); rerender(); } break;
    case 'tema': S.tema = S.tema === 'auto' ? 'escuro' : S.tema === 'escuro' ? 'claro' : 'auto'; save(); applyTheme(); toast('Tema: ' + { auto: 'automático', escuro: 'escuro', claro: 'claro' }[S.tema]); if (route().name === 'config') rerender(); break;
    case 'tema-set': S.tema = t.dataset.v; save(); applyTheme(); rerender(); break;
    case 'hosp': openHosp(); break;
    case 'geo': e.preventDefault(); getGeo(); break;
    case 'hosp-salvar': e.preventDefault(); saveHosp(); break;
    case 'mtipo': { const f = ui.mapa; const v = t.dataset.v; f.tipos = f.tipos.includes(v) ? f.tipos.filter((x) => x !== v) : [...f.tipos, v]; renderMapFilters(); refreshMap(); break; }
    case 'exportar': await baixar('viagem-2026.kml', gerarKML(), 'application/vnd.google-earth.kml+xml'); setTimeout(() => baixar('viagem-2026.csv', gerarCSV(), 'text/csv;charset=utf-8'), 700); toast('Arquivos gerados'); break;
    case 'share-kml': compartilhar('viagem-2026.kml', gerarKML(), 'application/vnd.google-earth.kml+xml'); break;
    case 'share-csv': compartilhar('viagem-2026.csv', gerarCSV(), 'text/csv'); break;
    case 'csv-camada': { const c = CAMADAS[+t.dataset.i]; baixar(`viagem-2026-${c.nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ +/g, '-')}.csv`, gerarCSV(c.tipos), 'text/csv;charset=utf-8'); break; }
    case 'salvo': S.salvos[t.dataset.id] = t.checked; if (!t.checked) delete S.salvos[t.dataset.id]; save(); setTimeout(rerender, 50); break;
    case 'abrir-salvar': S.salvos[t.dataset.id] = true; save(); setTimeout(rerender, 400); break;
    case 'gsFaltam': ui.gsFaltam = t.checked; rerender(); break;
    case 'ck': { const l = getCheck(); l[+t.dataset.i].ok = t.checked; S.check = l; save(); rerender(); break; }
    case 'ck-del': { const l = getCheck(); if (!confirm(`Remover “${l[+t.dataset.i].t}”?`)) return; l.splice(+t.dataset.i, 1); S.check = l; save(); rerender(); break; }
    case 'ck-add': { const v = $('#ck-new').value.trim(); if (!v) return; const l = getCheck(); l.push({ t: v, ok: false }); S.check = l; save(); rerender(); break; }
    case 'reset-precos': if (confirm('Voltar todos os preços para os valores do data.json?')) { S.preco = {}; S.diaEdit = {}; save(); rerender(); } break;
    case 'reset-all': if (confirm('Apagar tudo o que foi marcado neste aparelho (feitos, gastos, vouchers, checklist, lista do Google)?')) { localStorage.removeItem(LS_KEY); loadState(); applyTheme(); updateHospPill(); rerender(); toast('Dados apagados'); } break;
    case 'backup': baixar('bc2627-backup.json', JSON.stringify(S, null, 1), 'application/json'); break;
  }
});
function getCheck() { return S.check ? S.check.map((x) => ({ ...x })) : D.checklistPadrao.map((t) => ({ t, ok: false })); }

document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'ck-new') { e.preventDefault(); $('[data-act="ck-add"]').click(); } });

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.filter) { const f = ui.comer; f[t.dataset.filter] = t.type === 'checkbox' ? t.checked : t.value; rerender(); return; }
  if (t.dataset.mfilter) { ui.mapa[t.dataset.mfilter] = t.value; refreshMap(); return; }
  if (t.dataset.act === 'restore' && t.files[0]) {
    t.files[0].text().then((txt) => { try { S = JSON.parse(txt); save(); loadState(); applyTheme(); updateHospPill(); rerender(); toast('Backup restaurado'); } catch { toast('Arquivo inválido'); } });
    return;
  }
  const ed = t.dataset.edit; if (!ed) return;
  const v = numIn(t.value);
  if (ed === 'real') { if (v == null) delete S.real[t.dataset.dia]; else S.real[t.dataset.dia] = v; }
  else if (ed === 'rateio') S.rateio = v || 0;
  else if (ed === 'preco') { const o = S.preco[t.dataset.id] || {}; if (v == null) delete o[t.dataset.f]; else o[t.dataset.f] = v; S.preco[t.dataset.id] = o; }
  else if (ed === 'diaEdit') { const o = S.diaEdit[t.dataset.dia] || {}; if (v == null) delete o[t.dataset.f]; else o[t.dataset.f] = v; S.diaEdit[t.dataset.dia] = o; }
  else if (ed === 'betoHora') { if (t.value) S.betoHora[t.dataset.id] = t.value; }
  save(); rerender(); toast('Salvo');
});

/* Hospedagem */
function openHosp() {
  const dlg = $('#hosp-dlg'); const f = dlg.querySelector('form'); const h = hosp();
  f.nome.value = h.nome || ''; f.endereco.value = h.endereco || ''; f.lat.value = h.lat ?? ''; f.lng.value = h.lng ?? '';
  f.querySelectorAll('[name=origem]').forEach((r) => (r.checked = r.value === S.origem));
  dlg.showModal();
}
function saveHosp() {
  const dlg = $('#hosp-dlg'); const f = dlg.querySelector('form');
  const lat = numIn(f.lat.value), lng = numIn(f.lng.value);
  S.hosp = { nome: f.nome.value.trim() || 'Hospedagem', endereco: f.endereco.value.trim(), lat, lng };
  S.origem = (f.querySelector('[name=origem]:checked') || {}).value || 'hospedagem';
  save(); dlg.close(); updateHospPill(); if (map) refreshMap(); rerender(); toast('Hospedagem salva');
}
function getGeo() {
  if (!navigator.geolocation) { toast('GPS indisponível'); return; }
  toast('Buscando localização…');
  navigator.geolocation.getCurrentPosition((p) => {
    const f = $('#hosp-dlg form'); f.lat.value = p.coords.latitude.toFixed(6); f.lng.value = p.coords.longitude.toFixed(6); toast('Localização preenchida');
  }, () => toast('Não foi possível obter a localização'), { enableHighAccuracy: true, timeout: 15000 });
}

/* ---------- início ---------- */
async function init() {
  loadState(); applyTheme();
  try {
    const r = await fetch('data.json', { cache: 'no-cache' });
    D = await r.json();
  } catch (e) {
    $('#app').innerHTML = '<div class="card"><h2>Sem dados</h2><p>Abra o app uma vez com internet para baixar o roteiro.</p></div>';
    return;
  }
  PL = Object.fromEntries(D.lugares.map((l) => [l.id, l]));
  updateHospPill();
  window.addEventListener('hashchange', () => render(false));
  render(false);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.__bc = { calcTotais, breakEven, duplicadosPrime, cen: (k, v) => { S.cen[k] = v; save(); }, state: () => S };
init();
