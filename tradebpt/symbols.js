/* Labels and public-API symbols. Prices are never stored here. */
var TRADERFLO_COINS = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin", kraken: "XXBTZUSD", coinbase: "BTC-USD", tv: "BITSTAMP:BTCUSD" },
  { id: "ethereum", symbol: "ETH", name: "Ethereum", kraken: "XETHZUSD", coinbase: "ETH-USD", tv: "BITSTAMP:ETHUSD" },
  { id: "solana", symbol: "SOL", name: "Solana", kraken: "SOLUSD", coinbase: "SOL-USD", tv: "BINANCE:SOLUSDT" },
  { id: "ripple", symbol: "XRP", name: "XRP", kraken: "XXRPZUSD", coinbase: "XRP-USD", tv: "BINANCE:XRPUSDT" },
  { id: "cardano", symbol: "ADA", name: "Cardano", kraken: "ADAUSD", coinbase: "ADA-USD", tv: "BINANCE:ADAUSDT" },
  { id: "dogecoin", symbol: "DOGE", name: "Dogecoin", kraken: "XDGUSD", coinbase: "DOGE-USD", tv: "BINANCE:DOGEUSDT" },
  { id: "chainlink", symbol: "LINK", name: "Chainlink", kraken: "LINKUSD", coinbase: "LINK-USD", tv: "BINANCE:LINKUSDT" },
  { id: "avalanche-2", symbol: "AVAX", name: "Avalanche", kraken: "AVAXUSD", coinbase: "AVAX-USD", tv: "BINANCE:AVAXUSDT" },
  { id: "litecoin", symbol: "LTC", name: "Litecoin", kraken: "XLTCZUSD", coinbase: "LTC-USD", tv: "BINANCE:LTCUSDT" },
  { id: "polkadot", symbol: "DOT", name: "Polkadot", kraken: "DOTUSD", coinbase: "DOT-USD", tv: "BINANCE:DOTUSDT" }
];

var TRADERFLO_TV_PRESETS = [
  { symbol: "BITSTAMP:BTCUSD", label: "Bitcoin (BTCUSD)" },
  { symbol: "BITSTAMP:ETHUSD", label: "Ethereum (ETHUSD)" },
  { symbol: "BINANCE:SOLUSDT", label: "Solana (SOLUSDT)" },
  { symbol: "NASDAQ:AAPL", label: "Apple (AAPL)" },
  { symbol: "NASDAQ:NVDA", label: "NVIDIA (NVDA)" },
  { symbol: "NASDAQ:MSFT", label: "Microsoft (MSFT)" },
  { symbol: "AMEX:SPY", label: "S&P 500 ETF (SPY)" },
  { symbol: "FOREXCOM:SPXUSD", label: "S&P 500 index" },
  { symbol: "FX:EURUSD", label: "EUR/USD" },
  { symbol: "FX:GBPUSD", label: "GBP/USD" },
  { symbol: "FX:USDJPY", label: "USD/JPY" },
  { symbol: "TVC:GOLD", label: "Gold" }
];
