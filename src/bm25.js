export const K1 = 1.2, B = 0.75, PR_WEIGHT = 0.05;

export const idf = (N, df) => Math.log(1 + (N - df + 0.5) / (df + 0.5));

export const termScore = (idfValue, tf, dl, avgdl) =>
  (idfValue * (tf * (K1 + 1))) / (tf + K1 * (1 - B + (B * dl) / avgdl));

export const prBoost = (score, pr, N) => score * (1 + PR_WEIGHT * Math.log1p(pr * N));