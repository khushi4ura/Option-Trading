const { getChain } = require('../lib/engine');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=40');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const sym = req.query.symbol || 'NIFTY';
    const data = await getChain(sym);
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
