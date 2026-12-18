import express from 'express';

const app = express();
const port = Number(process.env.PORT || 4100);
const prefix = process.env.PREFIX || '/2up';
const docs = process.env.DOCS_DIR || 'docs';

app.use(prefix, express.static(docs));
app.get('/healthz', (_req, res) => res.json({ ok: true, service: '2up-static-preview' }));
app.listen(port, () => console.log(`static docs: http://127.0.0.1:${port}${prefix}/`));
