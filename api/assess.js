// Retired v1 endpoint (single-prompt assessment, replaced by /api/assess/extract and
// /api/assess/analyze in v2). It used to call the model directly with only a per-instance rate limit,
// outside the owner switch, visitor allowances and global cap, so it now fails closed and never
// calls a model. The v1 source is preserved on the backup/v1-original branch.
export default function handler(_req, res) {
  res.statusCode = 410;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify({ error: { code: 'gone', message: 'This endpoint was retired. Use the app at https://eu-ai-checker.vercel.app.' } }));
}
