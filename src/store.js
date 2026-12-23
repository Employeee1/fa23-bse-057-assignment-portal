const fs = require('node:fs');
const path = require('node:path');

function createStore(filePath) {
  function readAll() {
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  function add(submission) {
    const all = readAll();
    const record = {
      id: all.length ? all[all.length - 1].id + 1 : 1,
      ...submission,
      submittedAt: new Date().toISOString(),
    };
    all.push(record);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(all, null, 2));
    return record;
  }

  return { readAll, add };
}

module.exports = { createStore };
