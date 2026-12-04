export const reservationEfficiencyPreset = 40;

export function spectreSpiritCost(baseSpirit: number, reservationEfficiency = 0) {
  return Math.round(baseSpirit * 100 / (100 + reservationEfficiency));
}
