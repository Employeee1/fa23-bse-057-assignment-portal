// Shared validation used by both the server (Node) and the browser frontend.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SubmissionValidation = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const FIELDS = {
    name: 'Student name',
    regNo: 'Registration number',
    title: 'Assignment title',
    url: 'Submission URL',
  };

  function isValidUrl(value) {
    let parsed;
    try {
      parsed = new URL(value);
    } catch (e) {
      return false;
    }
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
  }

  function normalize(input) {
    const data = {};
    for (const key of Object.keys(FIELDS)) {
      const value = input && input[key];
      data[key] = typeof value === 'string' ? value.trim() : '';
    }
    return data;
  }

  function validateSubmission(input) {
    const data = normalize(input);
    const errors = [];
    for (const [key, label] of Object.entries(FIELDS)) {
      if (!data[key] && key !== 'regNo') errors.push(label + ' is required.');
    }
    if (data.url && !isValidUrl(data.url)) {
      errors.push('Submission URL must be a valid http(s) URL.');
    }
    return { valid: errors.length === 0, errors, data };
  }

  return { FIELDS, isValidUrl, validateSubmission };
});
