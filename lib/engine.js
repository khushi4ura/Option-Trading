/**
 * Market Data & Options Signal Engine
 * Zero dependencies - compatible with Node.js 18+ and Vercel Serverless Functions
 */

const https = require('https');
const { getTopMovers } = require('./indianStockApi');

const YAHOO_MAP = {
  NIFTY50:   '^NSEI',
  NIFTY:     '^NSEI',
  SENSEX:    '^BSESN',
  BANKNIFTY: '^NSEBANK',
  FINNIFTY:  'NIFTY_FIN_SERVICE.NS',
  INDIAVIX:  '^INDIAVIX',
};

const CACHE = { vix: null, spots: {}, chains: {} };
const SPOT_TTL = 15_000;   // 15 seconds
const CHAIN_TTL = 30_000;  // 30 seconds

function normalCDF(x) {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741,
        a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + p * absX);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
}

function bsPrice(spot, strike, T, r, sigma, type) {
  if (T <= 0) {
    return type === 'call' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
  }
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  if (type === 'call') {
    return spot * normalCDF(d1) - strike * Math.exp(-r * T) * normalCDF(d2);
  } else {
    return strike * Math.exp(-r * T) * normalCDF(-d2) - spot * normalCDF(-d1);
  }
}

function bsDelta(spot, strike, T, r, sigma, type) {
  if (T <= 0) return type === 'call' ? (spot > strike ? 1 : 0) : (spot < strike ? -1 : 0);
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  return type === 'call' ? normalCDF(d1) : normalCDF(d1) - 1;
}

function bsTheta(spot, strike, T, r, sigma, type) {
  if (T <= 0) return 0;
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const phi = Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
  if (type === 'call') {
    return (-spot * phi * sigma / (2 * Math.sqrt(T)) - r * strike * Math.exp(-r * T) * normalCDF(d2)) / 365;
  } else {
    return (-spot * phi * sigma / (2 * Math.sqrt(T)) + r * strike * Math.exp(-r * T) * normalCDF(-d2)) / 365;
  }
}

function bsVega(spot, strike, T, r, sigma) {
  if (T <= 0) return 0;
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  return spot * Math.sqrt(T) * Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
}

function buildOptionChain(symbol, spot, vix, expiries) {
  const sigma = (vix || 15) / 100;
  const r = 0.065; // RBI repo rate
  const sym = symbol.toUpperCase();
  const lotMap = { NIFTY: 75, SENSEX: 10, BANKNIFTY: 15, FINNIFTY: 25 };
  const stepMap = { NIFTY: 50, SENSEX: 100, BANKNIFTY: 100, FINNIFTY: 50 };
  const lotSize = lotMap[sym] || 50;
  const step = stepMap[sym] || 50;

  const ATM = Math.round(spot / step) * step;
  const strikes = [];
  for (let i = -10; i <= 10; i++) strikes.push(ATM + i * step);

  const now = new Date();
  const days = expiries || [7, 14, 28];

  const result = days.map(dte => {
    const T = dte / 365;
    const chain = strikes.map(K => {
      const skew = ((ATM - K) / step) * 0.005;
      const sigmaK_c = Math.max(sigma + skew, 0.08);
      const sigmaK_p = Math.max(sigma - skew, 0.08);

      const ceLTP = bsPrice(spot, K, T, r, sigmaK_c, 'call');
      const peLTP = bsPrice(spot, K, T, r, sigmaK_p, 'put');
      const ceDelta = bsDelta(spot, K, T, r, sigmaK_c, 'call');
      const peDelta = bsDelta(spot, K, T, r, sigmaK_p, 'put');
      const vega = bsVega(spot, K, T, r, sigma);
      const ceTheta = bsTheta(spot, K, T, r, sigmaK_c, 'call');
      const peTheta = bsTheta(spot, K, T, r, sigmaK_p, 'put');

      const dist = Math.abs(K - ATM) / step;
      const oiMult = Math.pow(0.65, dist);
      const baseOI = Math.round(120000 * oiMult / lotSize) * lotSize;
      const ceOI = Math.round(baseOI * 0.85);
      const peOI = Math.round(baseOI * 1.15);

      return {
        strike: K,
        isATM: K === ATM,
        ce: {
          ltp: +ceLTP.toFixed(2),
          oi: ceOI,
          iv: +(sigmaK_c * 100).toFixed(1),
          delta: +ceDelta.toFixed(3),
          vega: +vega.toFixed(2),
          theta: +ceTheta.toFixed(2)
        },
        pe: {
          ltp: +peLTP.toFixed(2),
          oi: peOI,
          iv: +(sigmaK_p * 100).toFixed(1),
          delta: +peDelta.toFixed(3),
          vega: +vega.toFixed(2),
          theta: +peTheta.toFixed(2)
        }
      };
    });

    const totalCeOI = chain.reduce((s, r) => s + r.ce.oi, 0);
    const totalPeOI = chain.reduce((s, r) => s + r.pe.oi, 0);
    const pcr = +(totalPeOI / totalCeOI).toFixed(2);

    const expDate = new Date(now.getTime() + dte * 86400_000);
    const expiryLabel = expDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

    return { dte, expiry: expiryLabel, atm: ATM, pcr, lotSize, strikes: chain };
  });

  return {
    symbol: sym,
    spot,
    vix: +(vix || 15).toFixed(2),
    expiries: result,
    source: 'BlackScholes+RealSpot+RealVIX',
    ts: new Date().toISOString()
  };
}

function yahooFetch(ticker) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'query1.finance.yahoo.com',
      path: `/v8/finance/chart/${encodeURIComponent(ticker)}?interval=5m&range=1d`,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Referer': 'https://finance.yahoo.com/',
      },
      timeout: 9000,
    };
    const req = https.request(opts, res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          const meta = json?.chart?.result?.[0]?.meta;
          if (!meta) return reject(new Error(`No meta found for ${ticker}`));
          const prev = meta.previousClose || meta.chartPreviousClose || meta.regularMarketPrice;
          const curr = meta.regularMarketPrice;
          const change = +(curr - prev).toFixed(2);
          const changePct = +((change / prev) * 100).toFixed(2);
          const nowSec = Math.floor(Date.now() / 1000);
          const reg = meta.currentTradingPeriod?.regular;
          const isTrading = Boolean(reg && nowSec >= reg.start && nowSec <= reg.end);
          const marketDateStr = meta.regularMarketTime 
            ? new Date(meta.regularMarketTime * 1000).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) 
            : '';
          const marketTimeStr = meta.regularMarketTime 
            ? new Date(meta.regularMarketTime * 1000).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' }) 
            : '';

          // Extract real 5m OHLC Candlestick bars
          const tsArr = json?.chart?.result?.[0]?.timestamp || [];
          const quoteObj = json?.chart?.result?.[0]?.indicators?.quote?.[0] || {};
          const candles = [];
          for (let i = 0; i < tsArr.length; i++) {
            if (quoteObj.open?.[i] != null && quoteObj.close?.[i] != null) {
              candles.push({
                time: tsArr[i],
                open: +quoteObj.open[i].toFixed(2),
                high: +(quoteObj.high?.[i] || quoteObj.open[i]).toFixed(2),
                low: +(quoteObj.low?.[i] || quoteObj.close[i]).toFixed(2),
                close: +quoteObj.close[i].toFixed(2),
                volume: quoteObj.volume?.[i] || 0
              });
            }
          }

          resolve({
            ticker,
            price: curr,
            prevClose: prev,
            change,
            changePct,
            high: meta.regularMarketDayHigh || curr,
            low: meta.regularMarketDayLow || curr,
            volume: meta.regularMarketVolume || 0,
            timestamp: new Date().toISOString(),
            marketTime: marketTimeStr,
            marketDate: marketDateStr,
            rawMarketTime: meta.regularMarketTime,
            isTrading,
            exchange: meta.exchangeName || '',
            candles,
          });
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Yahoo Finance timeout')); });
    req.end();
  });
}

async function getSpot(symbol) {
  const ticker = YAHOO_MAP[symbol.toUpperCase()];
  if (!ticker) throw new Error(`Unknown symbol: ${symbol}`);
  const now = Date.now();
  if (CACHE.spots[symbol] && (now - CACHE.spots[symbol]._ts < SPOT_TTL)) {
    return CACHE.spots[symbol];
  }
  const data = await yahooFetch(ticker);
  data._ts = now;
  CACHE.spots[symbol] = data;
  return data;
}

async function getVIX() {
  const now = Date.now();
  if (CACHE.vix && (now - CACHE.vix._ts < SPOT_TTL)) {
    return CACHE.vix;
  }
  const data = await yahooFetch('^INDIAVIX');
  data._ts = now;
  CACHE.vix = data;
  return data;
}

async function getChain(symbol) {
  const now = Date.now();
  if (CACHE.chains[symbol] && (now - CACHE.chains[symbol]._ts < CHAIN_TTL)) {
    return CACHE.chains[symbol];
  }
  const sym = symbol.toUpperCase();
  const spotSym = sym === 'SENSEX' ? 'SENSEX' : sym === 'BANKNIFTY' ? 'BANKNIFTY' : 'NIFTY50';
  const [spotData, vixData] = await Promise.all([
    getSpot(spotSym),
    getVIX().catch(() => ({ price: 16.5 }))
  ]);
  const chain = buildOptionChain(sym, spotData.price, vixData.price, [7, 14, 28]);
  chain._ts = now;
  CACHE.chains[symbol] = chain;
  return chain;
}

function computeSignal(spot, change, changePct, vix, pcr, chain, topMovers = []) {
  let score = 0;
  const reasons = [];

  // 1. Price Momentum & Range Location (Max 25 pts)
  let trendScore = 0;
  if (changePct <= -1.2) {
    score -= 3;
    trendScore = 25;
    reasons.push(`Strong Bearish Trend (${changePct}% drop)`);
  } else if (changePct <= -0.4) {
    score -= 1;
    trendScore = 15;
    reasons.push(`Moderate Downside (${changePct}%)`);
  } else if (changePct >= 1.2) {
    score += 3;
    trendScore = 25;
    reasons.push(`Strong Bullish Momentum (+${changePct}%)`);
  } else if (changePct >= 0.4) {
    score += 1;
    trendScore = 15;
    reasons.push(`Moderate Upside (+${changePct}%)`);
  } else {
    trendScore = 5;
  }

  // 2. India VIX Fear / Regime (Max 20 pts)
  let vixScore = 0;
  if (vix >= 18) {
    score -= 2;
    vixScore = 20;
    reasons.push(`Elevated Fear / Volatility Index (${vix.toFixed(1)})`);
  } else if (vix >= 16) {
    score -= 1;
    vixScore = 14;
    reasons.push(`Moderately Elevated VIX (${vix.toFixed(1)})`);
  } else if (vix <= 13) {
    score += 1;
    vixScore = 15;
    reasons.push(`Low Volatility Regime (${vix.toFixed(1)})`);
  } else {
    vixScore = 10;
  }

  // 3. Put-Call Ratio (PCR) Skew (Max 20 pts)
  let pcrScore = 0;
  if (pcr >= 1.35) {
    score += 2;
    pcrScore = 20;
    reasons.push(`High Put Support PCR (${pcr})`);
  } else if (pcr >= 1.15) {
    pcrScore = 14;
  } else if (pcr <= 0.75) {
    score -= 2;
    pcrScore = 20;
    reasons.push(`Heavy Call Writing / Low PCR (${pcr})`);
  } else {
    pcrScore = 10;
  }

  // 4. Option Chain Skew (Max 15 pts)
  let chainScore = 0;
  if (chain?.expiries?.[0]) {
    const atm = chain.expiries[0].strikes.find(s => s.isATM);
    if (atm) {
      const ratio = atm.ce.ltp / (atm.pe.ltp || 1);
      if (ratio < 0.85) {
        score -= 1;
        chainScore = 15;
        reasons.push('PE Premium Domination (Put skew)');
      } else if (ratio > 1.20) {
        score += 1;
        chainScore = 15;
        reasons.push('CE Premium Domination (Call skew)');
      } else {
        chainScore = 8;
      }
    }
  }

  // 5. Heavyweight Breadth Bias (Max 20 pts)
  let moverScore = 0;
  if (Array.isArray(topMovers) && topMovers.length > 0) {
    const downCount = topMovers.filter(m => (m.change || 0) < 0).length;
    const upCount = topMovers.filter(m => (m.change || 0) > 0).length;
    if (downCount >= 6) {
      moverScore = 20;
      score -= 1;
      reasons.push(`Institutional Breadth Weakness (${downCount}/8 NIFTY Heavyweights in Red)`);
    } else if (upCount >= 6) {
      moverScore = 20;
      score += 1;
      reasons.push(`Institutional Breadth Strength (${upCount}/8 NIFTY Heavyweights in Green)`);
    } else if (downCount >= 5) {
      moverScore = 14;
    } else if (upCount >= 5) {
      moverScore = 14;
    } else {
      moverScore = 8;
    }
  } else {
    moverScore = 12;
  }

  const confluence = Math.min(100, Math.round(trendScore + vixScore + pcrScore + chainScore + moverScore));

  let action = 'WAIT', direction = 'NEUTRAL', confidence = 'LOW', setupStatus = 'WAITING';
  if (score >= 3) {
    action = 'BUY CE';
    direction = 'BULLISH';
    confidence = 'HIGH';
    setupStatus = confluence >= 65 ? 'TRIGGERED' : 'FORMING';
  } else if (score >= 1) {
    action = 'BUY CE';
    direction = 'BULLISH';
    confidence = 'MODERATE';
    setupStatus = confluence >= 60 ? 'TRIGGERED' : 'FORMING';
  } else if (score <= -3) {
    action = 'BUY PE';
    direction = 'BEARISH';
    confidence = 'HIGH';
    setupStatus = confluence >= 65 ? 'TRIGGERED' : 'FORMING';
  } else if (score <= -1) {
    action = 'BUY PE';
    direction = 'BEARISH';
    confidence = 'MODERATE';
    setupStatus = confluence >= 60 ? 'TRIGGERED' : 'FORMING';
  } else {
    setupStatus = 'WAITING';
  }

  // Exit ladder details (inspired by trader-exit)
  const exitLadder = {
    target1: { gainPct: 30, action: 'Book 50% & Move SL to Breakeven' },
    target2: { gainPct: 60, action: 'Book remaining 50% or Trail' },
    stopLoss: { lossPct: 30, action: 'Strict Stop Loss Hit' },
    timeExit: '15:15 IST Auto-Square Off',
    rewardRisk: 1.5
  };

  return {
    action,
    direction,
    confidence,
    score,
    confluence,
    setupStatus,
    exitLadder,
    reasons
  };
}

async function getAllMarketData() {
  const [niftySpot, sensexSpot, bankNiftySpot, finNiftySpot, vixData, niftyChain, sensexChain, bankNiftyChain, moversData] = await Promise.allSettled([
    getSpot('NIFTY50'),
    getSpot('SENSEX'),
    getSpot('BANKNIFTY'),
    getSpot('FINNIFTY'),
    getVIX(),
    getChain('NIFTY'),
    getChain('SENSEX'),
    getChain('BANKNIFTY'),
    getTopMovers(),
  ]);

  const val = (r, fallback = {}) => r.status === 'fulfilled' ? r.value : { error: r.reason?.message || 'Unavailable', ...fallback };
  const nifty = val(niftySpot);
  const sensex = val(sensexSpot);
  const banknifty = val(bankNiftySpot);
  const finnifty = val(finNiftySpot);
  const vix = val(vixData, { price: 16.5 });
  const nChain = val(niftyChain);
  const sChain = val(sensexChain);
  const bChain = val(bankNiftyChain);
  const topMovers = val(moversData, []);

  const nPCR = nChain?.expiries?.[0]?.pcr || 1.1;
  const sPCR = sChain?.expiries?.[0]?.pcr || 1.1;
  const bPCR = bChain?.expiries?.[0]?.pcr || 1.1;

  const niftySignal = nifty.price ? computeSignal(nifty.price, nifty.change, nifty.changePct, vix.price || 16.5, nPCR, nChain, topMovers) : null;
  const sensexSignal = sensex.price ? computeSignal(sensex.price, sensex.change, sensex.changePct, vix.price || 16.5, sPCR, sChain, topMovers) : null;
  const bankNiftySignal = banknifty.price ? computeSignal(banknifty.price, banknifty.change, banknifty.changePct, vix.price || 16.5, bPCR, bChain, topMovers) : null;
  const finNiftySignal = finnifty.price ? computeSignal(finnifty.price, finnifty.change, finnifty.changePct, vix.price || 16.5, 1.15, null, topMovers) : null;

  // Determine genuine exchange trading status
  const isMarketOpen = Boolean(nifty.isTrading || sensex.isTrading || banknifty.isTrading);

  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const hrs = ist.getHours(), mins = ist.getMinutes(), day = ist.getDay();
  const isWeekday = day >= 1 && day <= 5;
  const isTradingHours = (hrs > 9 || (hrs === 9 && mins >= 15)) && (hrs < 15 || (hrs === 15 && mins <= 30));

  const monthDay = `${ist.getMonth() + 1}-${ist.getDate()}`;
  const NSE_HOLIDAYS_2026 = {
    '1-26': 'Republic Day',
    '2-18': 'Mahashivratri',
    '3-3': 'Holi',
    '3-21': 'Id-Ul-Fitr',
    '4-3': 'Good Friday',
    '4-14': 'Dr. Ambedkar Jayanti',
    '5-1': 'Maharashtra Day',
    '8-15': 'Independence Day',
    '9-7': 'Ganesh Chaturthi',
    '10-2': 'Mahatma Gandhi Jayanti',
    '10-20': 'Dussehra',
    '11-8': 'Diwali Laxmi Pujan',
    '11-10': 'Diwali Balipratipada',
    '11-24': 'Guru Nanak Jayanti',
    '12-25': 'Christmas'
  };

  let marketStatusText = 'Market Closed';
  let marketHoliday = NSE_HOLIDAYS_2026[monthDay] || null;

  if (isMarketOpen) {
    marketStatusText = 'NSE/BSE LIVE';
  } else if (marketHoliday) {
    marketStatusText = `Closed (${marketHoliday})`;
  } else if (isWeekday && isTradingHours) {
    marketHoliday = 'Exchange Trading Holiday';
    marketStatusText = 'Closed (Trading Holiday)';
  } else if (day === 0 || day === 6) {
    marketStatusText = 'Closed (Weekend)';
  } else {
    marketStatusText = 'Closed (After-Hours EOD)';
  }

  return {
    nifty,
    sensex,
    banknifty,
    finnifty,
    vix,
    niftyChain: nChain,
    sensexChain: sChain,
    bankniftyChain: bChain,
    topMovers,
    isMarketOpen,
    marketStatusText,
    marketHoliday,
    lastSessionDate: nifty.marketDate || '23 Nov 2026',
    lastSessionTime: nifty.marketTime || '3:31:19 PM',
    signals: {
      nifty: niftySignal,
      sensex: sensexSignal,
      banknifty: bankNiftySignal,
      finnifty: finNiftySignal,
    },
    ts: new Date().toISOString(),
  };
}

module.exports = {
  getSpot,
  getVIX,
  getChain,
  getAllMarketData,
  computeSignal,
};
