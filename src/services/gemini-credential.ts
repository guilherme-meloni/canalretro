/** Keeps formatting checks separate from provider authentication. */
export function normalizeGeminiCredential(value: unknown): string {
    if (typeof value !== 'string') throw new Error('invalid');
    // Reject control characters before trimming so tabs/newlines are not silently accepted.
    if (/[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw new Error('invalid');
    const normalized = value.trim();
    if (!normalized) throw new Error('invalid');
    return normalized;
}
