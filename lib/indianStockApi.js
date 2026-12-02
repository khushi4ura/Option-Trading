/**
 * Indian Stock Market Real-Time API Engine
 * Adapted from 0xramm/Indian-Stock-Market-API (MIT License)
 * Zero external dependencies - pure Node.js fetch / https
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

let crumbCache = { crumb: null, cookie: null, expiresAt: 0 };

async function getCrumb(forceRefresh = false) {
  if (!forceRefresh && crumbCache.crumb && Date.now() < crumbCache.expiresAt) {
    return crumbCache;
  }
  try {
    const cookieRes = await fetch('https://fc.yahoo.com', { headers: { 'User-Agent': UA } });
    const setCookie = cookieRes.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0] || '';
    const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: { 'User-Agent': UA, Cookie: cookie },
    });
    const crumb = (await crumbRes.text()).trim();
    crumbCache = { crumb, cookie, expiresAt: Date.now() + 50 * 60 * 1000 };
    return crumbCache;
  } catch (err) {
    return { crumb: '', cookie: '', expiresAt: 0 };
  }
}

async function yahooFetchAuthed(buildUrl) {
  let { crumb, cookie } = await getCrumb();
  let res = await fetch(buildUrl(crumb), { headers: { 'User-Agent': UA, Cookie: cookie } });
  if (res.status === 401) {
    ({ crumb, cookie } = await getCrumb(true));
    res = await fetch(buildUrl(crumb), { headers: { 'User-Agent': UA, Cookie: cookie } });
  }
  return res;
}

const raw = (field) => (field && typeof field === 'object' ? field.raw ?? null : field ?? null);

async function getStockDetail(tickerSymbol) {
  const sym = tickerSymbol.toUpperCase().includes('.') ? tickerSymbol.toUpperCase() : `${tickerSymbol.toUpperCase()}.NS`;
  const modules = 'price,summaryDetail,defaultKeyStatistics,assetProfile';
  try {
    const res = await yahooFetchAuthed(
      (crumb) =>
        `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=${modules}&crumb=${encodeURIComponent(crumb)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const result = data?.quoteSummary?.result?.[0];
    if (!result) return null;

    const { price = {}, summaryDetail = {}, defaultKeyStatistics = {}, assetProfile = {} } = result;
    if (raw(price.regularMarketPrice) === null) return null;

    // Fetch 5m Candlestick Bars for Stock
    let candles = [];
    try {
      const cRes = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=5m&range=1d`, {
        headers: { 'User-Agent': UA }
      });
      if (cRes.ok) {
        const cJson = await cRes.json();
        const tsArr = cJson?.chart?.result?.[0]?.timestamp || [];
        const qObj = cJson?.chart?.result?.[0]?.indicators?.quote?.[0] || {};
        for (let i = 0; i < tsArr.length; i++) {
          if (qObj.open?.[i] != null && qObj.close?.[i] != null) {
            candles.push({
              time: tsArr[i],
              open: +qObj.open[i].toFixed(2),
              high: +(qObj.high?.[i] || qObj.open[i]).toFixed(2),
              low: +(qObj.low?.[i] || qObj.close[i]).toFixed(2),
              close: +qObj.close[i].toFixed(2),
              volume: qObj.volume?.[i] || 0
            });
          }
        }
      }
    } catch(e) {}

    return {
      symbol: sym.replace(/\.(NS|BO)$/, ''),
      exchange: sym.endsWith('.BO') ? 'BSE' : 'NSE',
      companyName: price.longName || price.shortName || sym,
      currency: price.currency || 'INR',
      lastPrice: raw(price.regularMarketPrice),
      change: raw(price.regularMarketChange),
      percentChange: raw(price.regularMarketChangePercent) !== null ? Math.round(raw(price.regularMarketChangePercent) * 10000) / 100 : null,
      previousClose: raw(price.regularMarketPreviousClose),
      open: raw(price.regularMarketOpen) ?? raw(summaryDetail.open),
      dayHigh: raw(price.regularMarketDayHigh),
      dayLow: raw(price.regularMarketDayLow),
      yearHigh: raw(summaryDetail.fiftyTwoWeekHigh),
      yearLow: raw(summaryDetail.fiftyTwoWeekLow),
      volume: raw(price.regularMarketVolume),
      marketCap: raw(price.marketCap) ?? raw(summaryDetail.marketCap),
      peRatio: raw(summaryDetail.trailingPE) ? Math.round(raw(summaryDetail.trailingPE) * 100) / 100 : null,
      sector: assetProfile.sector || 'N/A',
      industry: assetProfile.industry || 'N/A',
      lastUpdateEpoch: raw(price.regularMarketTime),
      candles,
    };
  } catch (err) {
    return null;
  }
}

async function getQuoteBatch(tickerSymbols) {
  try {
    const res = await yahooFetchAuthed(
      (crumb) =>
        `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(tickerSymbols.join(','))}&crumb=${encodeURIComponent(crumb)}`
    );
    if (!res.ok) return {};
    const data = await res.json();
    const byTicker = {};
    for (const q of data?.quoteResponse?.result || []) {
      const cleanSym = q.symbol.replace(/\.(NS|BO)$/, '');
      byTicker[cleanSym] = {
        symbol: cleanSym,
        companyName: q.longName || q.shortName || cleanSym,
        lastPrice: q.regularMarketPrice ?? null,
        change: q.regularMarketChange ? Math.round(q.regularMarketChange * 100) / 100 : 0,
        percentChange: q.regularMarketChangePercent ? Math.round(q.regularMarketChangePercent * 100) / 100 : 0,
        volume: q.regularMarketVolume ?? null,
        dayHigh: q.regularMarketDayHigh ?? null,
        dayLow: q.regularMarketDayLow ?? null,
        peRatio: q.trailingPE ? Math.round(q.trailingPE * 100) / 100 : null,
      };
    }
    return byTicker;
  } catch (err) {
    return {};
  }
}

// Top 8 heavyweights driving 60%+ of NIFTY and Bank Nifty
const NIFTY_HEAVYWEIGHTS = [
  'HDFCBANK.NS',
  'RELIANCE.NS',
  'ICICIBANK.NS',
  'TCS.NS',
  'INFY.NS',
  'SBIN.NS',
  'BHARTIARTL.NS',
  'LT.NS'
];

async function getTopMovers() {
  const quotes = await getQuoteBatch(NIFTY_HEAVYWEIGHTS);
  return Object.values(quotes);
}

module.exports = {
  getStockDetail,
  getQuoteBatch,
  getTopMovers
};
