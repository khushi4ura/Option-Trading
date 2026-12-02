const { getDbStatus, saveTrainingRun, listTrainingRuns } = require('../lib/db');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    try {
      let body = req.body;
      if (typeof body === 'string') {
        body = JSON.parse(body);
      }
      const result = await saveTrainingRun(body);
      return res.status(200).json(result);
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to save run' });
    }
  }

  // GET request: status and list
  try {
    const status = await getDbStatus();
    const runsResult = status.connected ? await listTrainingRuns(10) : { runs: [] };
    return res.status(200).json({
      db: status,
      recentRuns: runsResult.runs || []
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
};
