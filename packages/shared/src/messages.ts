export type Quote = {
  symbol: string;
  price: number;
  change: number;
  volume: number;
  ts: number;
};

export type SnapshotMessage = {
  type: "snapshot";
  seq: number;
  quotes: Quote[];
};
