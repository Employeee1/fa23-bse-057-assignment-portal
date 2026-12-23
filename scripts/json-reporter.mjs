// Custom node:test reporter: emits the top-level test results as a JSON array.
export default async function* jsonReporter(source) {
  const tests = [];
  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { data } = event;
    if (data.nesting !== 0 || data.details?.type === 'suite') continue;

    const error = data.details?.error;
    const cause = error?.cause ?? error;
    const failed = event.type === 'test:fail';
    tests.push({
      name: data.name,
      file: data.file,
      result: failed ? 'failed' : data.skip || data.todo ? 'skipped' : 'passed',
      durationMs: Math.round(data.details?.duration_ms ?? 0),
      failureMessage: failed ? String(cause?.message ?? error ?? 'Test failed') : null,
    });
  }
  yield JSON.stringify(tests, null, 2);
}
