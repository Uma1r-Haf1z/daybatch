import { createServer } from 'node:http';
import { serveStatic } from './static.ts';
import { apiFromEnvironment, host, port } from './setup.ts';

const api = apiFromEnvironment();
const pages = serveStatic('dist');
createServer(async (req, res) => {
  if (!await api(req, res)) pages(req, res);
}).listen(port, host, () => console.log(`Daybatch is open at http://${host}:${port}`));
