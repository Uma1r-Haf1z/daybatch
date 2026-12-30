import { createServer } from 'node:http';
import { createServer as createVite } from 'vite';
import { apiFromEnvironment, host, port } from './setup.ts';

const api = apiFromEnvironment();
const server = createServer(async (req, res) => {
  if (!await api(req, res)) vite.middlewares(req, res);
});
const vite = await createVite({ server: { middlewareMode: true, hmr: { server } } });
server.listen(port, host, () => console.log(`Daybatch (development) is open at http://${host}:${port}`));
