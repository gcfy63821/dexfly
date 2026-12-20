(async () => {
  const code = document.querySelector('#bibtex');
  const button = document.querySelector('#copy-bibtex');
  const download = document.querySelector('#download-bibtex');
  const toggle = document.querySelector('#show-bibtex');
  const source = document.querySelector('#bib-source');
  function showSource(show) {
    source.hidden = !show;
    toggle.setAttribute('aria-expanded', String(show));
    toggle.textContent = show ? 'Hide BibTeX' : 'View BibTeX';
    if (show) source.scrollIntoView({block: 'nearest'});
  }
  toggle.addEventListener('click', () => showSource(source.hidden));
  let bib;
  try {
    const response = await fetch(download.href);
    if (!response.ok) throw new Error(response.status);
    bib = await response.text();
    if (!bib.startsWith('@techreport{')) throw new Error('Invalid citation');
  } catch {
    code.textContent = 'Unable to load citation. Please use Download .bib.';
    return;
  }
  code.textContent = '';
  for (const part of bib.split(/(@techreport|chen2026dexfly|\b\w+(?= +=))/g)) {
    if (/^@?\w+$/.test(part)) {
      const token = document.createElement('span');
      token.textContent = part;
      code.append(token);
    } else code.append(part);
  }
  button.disabled = false;
  let timer;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(bib);
      button.textContent = 'Copied';
    } catch {
      showSource(true);
      const range = document.createRange();
      range.selectNodeContents(code);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      button.textContent = document.execCommand('copy') ? 'Copied' : 'Select & copy';
    }
    timer = setTimeout(() => { button.textContent = 'Copy BibTeX'; }, 2000);
  });
})();
