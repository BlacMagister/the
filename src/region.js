// All coordinates in metres. North points along -Z.
export const centerZ = -510
export const radius = 2200
export const coastSize = 1536
export const cell = 3
export const span = coastSize * cell
export const regions = [
  ['Laguna Aruna',0,-142],
  ['Karang Utara',-110,-1240],
  ['Selat Timur',610,-625],
  ['Teluk Mutiara',-235,935],
  ['Gunung Bara',-1170,185],
  ['Gerbang Barat',-1300,-710],
  ['Atol Zamrud',1450,-490],
  ['Pulau Kabut',-410,-2050],
]

// Shared mapping from world coordinates to the centres of the Rust coastal texels.
export const coastTransform=[1/span,.5+.5/coastSize,.5+.5/coastSize-centerZ/span]
