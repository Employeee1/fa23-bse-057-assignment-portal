(function () {
  const { validateSubmission } = window.SubmissionValidation;
  const form = document.getElementById('submission-form');
  const message = document.getElementById('message');
  const tbody = document.getElementById('submissions');
  const empty = document.getElementById('empty');
  const banner = document.getElementById('mode-banner');
  const STORAGE_KEY = 'submissions';

  // Backend API when served by the Node server; browser storage when hosted statically (GitHub Pages).
  const api = {
    async list() {
      const res = await fetch('api/submissions');
      if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) throw new Error('no api');
      return res.json();
    },
    async add(data) {
      const res = await fetch('api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      return { ok: res.ok, body };
    },
  };

  const local = {
    async list() {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    },
    async add(data) {
      const { valid, errors, data: clean } = validateSubmission(data);
      if (!valid) return { ok: false, body: { message: 'Validation failed', errors } };
      const all = await local.list();
      const record = { id: all.length ? all[all.length - 1].id + 1 : 1, ...clean, submittedAt: new Date().toISOString() };
      all.push(record);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      return { ok: true, body: { message: 'Submission saved', submission: record } };
    },
  };

  let backend = api;

  function showMessage(text, errors, kind) {
    message.className = kind;
    message.textContent = text;
    if (errors && errors.length) {
      const ul = document.createElement('ul');
      errors.forEach((e) => {
        const li = document.createElement('li');
        li.textContent = e;
        ul.appendChild(li);
      });
      message.appendChild(ul);
    }
  }

  function render(rows) {
    tbody.replaceChildren();
    empty.hidden = rows.length > 0;
    rows.forEach((s) => {
      const tr = document.createElement('tr');
      const cells = [s.id, s.name, s.regNo, s.title];
      cells.forEach((value) => {
        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      });
      const linkTd = document.createElement('td');
      const a = document.createElement('a');
      a.href = s.url;
      a.textContent = 'Open';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linkTd.appendChild(a);
      tr.appendChild(linkTd);
      const dateTd = document.createElement('td');
      dateTd.textContent = new Date(s.submittedAt).toLocaleString();
      tr.appendChild(dateTd);
      tbody.appendChild(tr);
    });
  }

  async function refresh() {
    try {
      render(await backend.list());
    } catch (e) {
      backend = local;
      banner.hidden = false;
      render(await backend.list());
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const check = validateSubmission(data);
    if (!check.valid) {
      showMessage('Submission rejected:', check.errors, 'error');
      return;
    }
    const { ok, body } = await backend.add(data);
    if (ok) {
      showMessage(body.message + '.', null, 'success');
      form.reset();
      refresh();
    } else {
      showMessage('Submission rejected:', body.errors, 'error');
    }
  });

  refresh();
})();
