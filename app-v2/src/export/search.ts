/** Static reader code. User content is read and inserted only as text, never executable HTML. */
export const searchScript = `
(() => {
  const input = document.getElementById('manual-search');
  const list = document.getElementById('search-results');
  const status = document.getElementById('search-status');
  if (!input || !list || !status) return;
  input.addEventListener('input', () => {
    list.replaceChildren();
    const term = input.value.trim().toLocaleLowerCase('es');
    if (!term) { status.textContent = ''; return; }
    let count = 0;
    document.querySelectorAll('main .block').forEach(block => {
      if (count >= 30) return;
      const value = block.textContent || '';
      const index = value.toLocaleLowerCase('es').indexOf(term);
      if (index < 0) return;
      count += 1;
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#' + block.id;
      link.textContent = value.slice(Math.max(0, index - 40), index + term.length + 90);
      item.append(link);
      list.append(item);
    });
    status.textContent = count ? count + ' resultados (máximo 30)' : 'Sin resultados';
  });
})();`;
