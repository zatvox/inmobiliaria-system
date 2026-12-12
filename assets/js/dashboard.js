import { initShell } from './main.js';
import { getDashboardKpis } from './supabase-data.js';
import { showToast, ESTADO_LABELS, formatCurrency } from './utils.js';

async function main() {
  const profile = await initShell('dashboard');
  if (!profile) return;

  try {
    const kpis = await getDashboardKpis();
    const cards = document.querySelectorAll('#kpi-grid .kpi-card');
    const values = [kpis.totalPropiedades, kpis.totalSecciones, kpis.totalPersonas, kpis.contratosVigentes, formatCurrency(kpis.montoPendiente)];
    cards.forEach((card, i) => {
      if (i === 4) { card.querySelector('.kpi-value').classList.remove('skeleton'); card.querySelector('.kpi-value').style.height = ''; return; }
      const valueEl = card.querySelector('.kpi-value');
      valueEl.classList.remove('skeleton');
      valueEl.style.height = '';
      valueEl.textContent = values[i] ?? 0;
    });
    if (kpis.contratosPorVencer > 0) {
      cards[3].classList.add('accent-warning');
      const sub = document.createElement('div');
      sub.className = 'kpi-sub';
      sub.textContent = `${kpis.contratosPorVencer} por vencer`;
      cards[3].append(sub);
    }
    montarFiltroMes(kpis.cuotasPendientes ?? [], cards[4]);

    const breakdown = document.getElementById('estado-breakdown');
    breakdown.innerHTML = '';
    const entries = Object.entries(kpis.seccionesPorEstado);
    if (!entries.length) {
      breakdown.innerHTML = '<span style="color:var(--gray-500);">Aún no hay secciones registradas.</span>';
    } else {
      entries.forEach(([estado, count]) => {
        const chip = document.createElement('span');
        chip.className = `badge badge-${estado}`;
        chip.textContent = `${ESTADO_LABELS[estado] ?? estado}: ${count}`;
        breakdown.append(chip);
      });
    }
  } catch (err) {
    console.error(err);
    showToast('No se pudo cargar el dashboard. Revisa la conexión con Supabase (config.js).', 'error');
  }
}

/**
 * Filtro de meses para la tarjeta de Cobranzas pendientes.
 *
 * Solo aparecen los meses que realmente tienen cuotas pendientes — una lista
 * fija de 12 meses estaría casi toda vacía. Arranca con el mes actual marcado;
 * si este mes no tiene nada pendiente, arranca en "Todos" para no mostrar S/ 0
 * y hacer creer que no se debe nada.
 */
function montarFiltroMes(cuotas, card) {
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const cont = document.getElementById('mes-chips');
  const valor = document.querySelector('#kpi-grid .kpi-card:nth-child(5) .kpi-value');
  if (!cont || !valor) return;

  const clave = (c) => String(c.fecha_vencimiento ?? '').slice(0, 7);          // AAAA-MM
  const hoy = new Date();
  const mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
  const mas = (n) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const tope = mas(2);

  // Las cuotas futuras de los contratos vigentes llegan hasta 2028: ponerlas
  // todas como chips sería ilegible y además no son "cobranzas pendientes"
  // todavía. Se muestran los meses ya vencidos y hasta 2 meses adelante
  // (máx. 12 chips); el resto sigue accesible con "Todos".
  const todos = [...new Set(cuotas.map(clave).filter(Boolean))].sort();
  const meses = todos.filter((m) => m <= tope).slice(-12);
  const ocultos = todos.length - meses.length;

  const sel = new Set(meses.includes(mesActual) ? [mesActual] : []);
  const etiqueta = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

  const pintar = () => {
    const usar = sel.size ? cuotas.filter((c) => sel.has(clave(c))) : cuotas;
    const total = usar.reduce((s, c) => s + Number(c.monto) + Number(c.mora_aplicada), 0);
    const vencidas = usar.filter((c) => c.estado === 'vencida').length;

    valor.textContent = formatCurrency(total);
    card.classList.toggle('accent-danger', vencidas > 0);
    card.querySelector('.kpi-sub')?.remove();
    const sub = document.createElement('div');
    sub.className = 'kpi-sub';
    sub.textContent = `${usar.length} cuota(s)${vencidas ? ` · ${vencidas} vencida(s)` : ''}${sel.size ? '' : ' · todos los meses'}`;
    card.append(sub);

    cont.querySelectorAll('[data-m]').forEach((b) => {
      const on = b.dataset.m === '' ? sel.size === 0 : sel.has(b.dataset.m);
      b.style.cssText = chipCss(on);
    });
  };

  const chipCss = (on) => `padding:6px 12px; border-radius:999px; font:inherit; font-size:12px; font-weight:600; cursor:pointer;`
    + (on ? ' background:var(--color-primary); color:#fff; border:1px solid var(--color-primary);'
          : ' background:#fff; color:var(--gray-700); border:1px solid var(--gray-300);');

  cont.innerHTML = '';
  if (!meses.length) { cont.innerHTML = '<span style="font-size:12px; color:var(--gray-500);">No hay cuotas pendientes.</span>'; pintar(); return; }

  const chip = (m, txt) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.m = m; b.textContent = txt;
    b.onclick = () => {
      if (m === '') sel.clear();
      else if (sel.has(m)) sel.delete(m);
      else sel.add(m);
      pintar();
    };
    cont.append(b);
  };
  chip('', 'Todos');
  meses.forEach((m) => chip(m, etiqueta(m)));
  if (ocultos > 0) {
    const n = document.createElement('span');
    n.style.cssText = 'font-size:12px; color:var(--gray-500); align-self:center;';
    n.textContent = `· ${ocultos} mes(es) más adelante, incluidos en “Todos”`;
    cont.append(n);
  }
  pintar();
}

main();
