const { getStockDetail } = require('../lib/indianStockApi');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const symbol = req.query?.symbol || 'RELIANCE';

  try {
    const detail = await getStockDetail(symbol);
    if (!detail) {
      return res.status(404).json({ error: `Stock symbol '${symbol}' not found on NSE/BSE` });
    }
    return res.status(200).json(detail);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to fetch stock detail' });
  }
};
