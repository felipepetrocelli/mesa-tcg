/** Foto da carta. Só a Classic Collection de Celebrações tem "_" no número de lá (cel25c-2_A), que no app é reservado. */
export const photoUrl = (id: string) => `https://static.dotgg.gg/pokemon/card/${id.replace(/^(cel25c-\d+)([A-Z]\d?)$/, '$1_$2')}.webp`
