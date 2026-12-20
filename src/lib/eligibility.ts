export const titleTrackMinimum = 20;
export const datedMinimum = (total: number) => Math.max(5, Math.ceil(total * 0.6));
export const artistMinimum = (total: number) => Math.ceil(total * 0.8);
export const albumMinimum = (frontSize: number, albumCount: number) =>
  albumCount >= 10 ? 1 : Math.max(10, Math.ceil(frontSize * 0.8));
