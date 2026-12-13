export function logTestDiagnostic(...values: unknown[]): void {
    if (process.env.RIBOCODE_TEST_DIAGNOSTICS !== '1') return;
    if (values.length === 1 && typeof values[0] === 'string') process.stdout.write(values[0]);
    else console.log(...values);
}
