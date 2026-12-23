const path = require('node:path');
const express = require('express');
const { validateSubmission } = require('../public/validation');
const { createStore } = require('./store');

function createApp({ dataFile = path.join(__dirname, '..', 'data', 'submissions.json') } = {}) {
  const store = createStore(dataFile);
  const app = express();

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/submissions', (req, res) => {
    res.json(store.readAll());
  });

  app.post('/api/submissions', (req, res) => {
    const { valid, errors, data } = validateSubmission(req.body);
    if (!valid) {
      return res.status(400).json({ message: 'Validation failed', errors });
    }
    const saved = store.add(data);
    res.status(201).json({ message: 'Submission saved', submission: saved });
  });

  return app;
}

module.exports = { createApp };
