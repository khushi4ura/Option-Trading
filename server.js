/**
 * India Options Trading Terminal - Local HTTP Proxy & Static Server
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { getAllMarketData, getSpot, getVIX, getChain } = require('./lib/engine');

const PORT = 3030;
const WEB_DIR = __dirname;

const MIME = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-cache');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const json = (data, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=UTF-8' });
    res.end(JSON.stringify(data, null, 2));
  };
  const error = (msg, code = 500) => json({ error: msg }, code);

  try {
    if (pathname === '/api/all') {
      const data = await getAllMarketData();
      return json(data);
    }
    if (pathname === '/api/spot') {
      const sym = parsed.query.symbol || 'NIFTY50';
      const data = await getSpot(sym);
      return json(data);
    }
    if (pathname === '/api/vix') {
      const data = await getVIX();
      return json(data);
    }
    if (pathname === '/api/chain') {
      const sym = parsed.query.symbol || 'NIFTY';
      const data = await getChain(sym);
      return json(data);
    }
    if (pathname === '/api/stock') {
      const stockHandler = require('./api/stock');
      req.query = parsed.query;
      await stockHandler(req, {
        setHeader: (k, v) => res.setHeader(k, v),
        status: (code) => ({
          json: (data) => json(data, code),
          end: () => res.end(),
        })
      });
      return;
    }
    if (pathname === '/api/ml') {
      const mlHandler = require('./api/ml');
      if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', async () => {
          req.body = body;
          await mlHandler(req, {
            setHeader: (k, v) => res.setHeader(k, v),
            status: (code) => ({
              json: (data) => json(data, code),
              end: () => res.end(),
            })
          });
        });
        return;
      } else {
        await mlHandler(req, {
          setHeader: (k, v) => res.setHeader(k, v),
          status: (code) => ({
            json: (data) => json(data, code),
            end: () => res.end(),
          })
        });
        return;
      }
    }

    // Static file serving
    let filePath = pathname === '/' ? '/index.html' : pathname;
    filePath = path.join(WEB_DIR, filePath.replace(/\.\./g, ''));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Fallback to index.html for SPA
    const indexPath = path.join(WEB_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8' });
      fs.createReadStream(indexPath).pipe(res);
      return;
    }

    return error('Not found', 404);
  } catch (e) {
    console.error('[server error]', e.message);
    return error(e.message);
  }
});

server.listen(PORT);
